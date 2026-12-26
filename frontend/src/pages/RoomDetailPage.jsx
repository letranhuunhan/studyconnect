import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  FlaskConical,
  Globe,
  Hourglass,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Timer,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import RoomDocumentsTab from '../components/RoomDocumentsTab'
import { revokeMemberDocumentAccess } from '../services/documentApi'
import {
  MAX_JOINED_GROUPS,
  MAX_WAITLIST_SIZE,
  ROOM_PRIVACY,
  ROOM_STATUS,
  WAITLIST_STATUS,
  cancelJoinRequest,
  confirmWaitlistSlot,
  declineWaitlistSlot,
  getRoomById,
  joinRoom,
  joinWaitlist,
  leaveRoom,
  leaveWaitlist,
  resetMockRoomState,
  setMockGroupLimitReached,
  simulateFillWaitlist,
  simulateMemberLeave,
} from '../services/roomApi'

function formatDateTime(isoString) {
  if (!isoString) return '—'
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(isoString))
  } catch {
    return '—'
  }
}

function formatCountdown(remainingMs) {
  const safeSeconds = Math.max(0, Math.floor(remainingMs / 1000))
  const hours = Math.floor(safeSeconds / 3600)
  const minutes = Math.floor((safeSeconds % 3600) / 60)
  const seconds = safeSeconds % 60
  return [hours, minutes, seconds]
    .map((unit) => String(unit).padStart(2, '0'))
    .join(':')
}

function getInitials(fullName) {
  const parts = (fullName || 'SV').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return true
  }
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  const ok = document.execCommand('copy')
  document.body.removeChild(textarea)
  return ok
}

export default function RoomDetailPage() {
  const { roomId } = useParams()

  const [detail, setDetail] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [notFoundError, setNotFoundError] = useState('')
  const [busyAction, setBusyAction] = useState('')

  // Trạng thái thao tác phòng Riêng tư (Join Code / Gửi yêu cầu duyệt)
  const [privateJoinTab, setPrivateJoinTab] = useState('code')
  const [joinCodeInput, setJoinCodeInput] = useState('')
  const [joinNoteInput, setJoinNoteInput] = useState('')
  const [actionError, setActionError] = useState('')

  // Modal xác nhận rời phòng theo mẫu thiết kế Figma (UI-only)
  const [showLeaveModal, setShowLeaveModal] = useState(false)

  // Chuyển đổi tab giữa Tổng quan/Thành viên (T-16) và Tài liệu phòng học (T-26)
  const [activeTab, setActiveTab] = useState('overview')
  const [documentsCount, setDocumentsCount] = useState(null)

  // Thông báo Toast & trạng thái copy link
  const [toast, setToast] = useState(null)
  const [copiedLink, setCopiedLink] = useState(false)
  const toastTimerRef = useRef(null)

  // Đồng hồ thời gian thực phục vụ đếm ngược 24:00:00 (OPEN-03)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const showToast = useCallback((type, message) => {
    setToast({ type, message })
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null)
    }, 4500)
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (!showLeaveModal) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && busyAction !== 'leave-room') {
        setShowLeaveModal(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [showLeaveModal, busyAction])

  const loadRoomDetail = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setIsLoading(true)
      }
      setNotFoundError('')
      try {
        const response = await getRoomById(roomId)
        if (response?.success && response?.data) {
          setDetail(response.data)
          const roomObj = response.data.room
          if (roomObj.privacy === ROOM_PRIVACY.PRIVATE) {
            setPrivateJoinTab(roomObj.hasJoinCode ? 'code' : 'request')
          }
        } else {
          setDetail(null)
          setNotFoundError(
            response?.message || 'Không tìm thấy phòng học theo đường dẫn này.',
          )
        }
      } catch {
        setDetail(null)
        setNotFoundError('Không thể tải chi tiết phòng học. Vui lòng thử lại.')
      } finally {
        if (!silent) {
          setIsLoading(false)
        }
      }
    },
    [roomId],
  )

  useEffect(() => {
    let isCancelled = false

    const fetchInitial = async () => {
      setIsLoading(true)
      setNotFoundError('')
      setActionError('')
      setActiveTab('overview')
      setDocumentsCount(null)
      try {
        const response = await getRoomById(roomId)
        if (isCancelled) return
        if (response?.success && response?.data) {
          setDetail(response.data)
          const roomObj = response.data.room
          if (roomObj.privacy === ROOM_PRIVACY.PRIVATE) {
            setPrivateJoinTab(roomObj.hasJoinCode ? 'code' : 'request')
          }
        } else {
          setDetail(null)
          setNotFoundError(
            response?.message || 'Không tìm thấy phòng học theo đường dẫn này.',
          )
        }
      } catch {
        if (!isCancelled) {
          setDetail(null)
          setNotFoundError('Không thể tải chi tiết phòng học. Vui lòng thử lại.')
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false)
        }
      }
    }

    fetchInitial()
    return () => {
      isCancelled = true
    }
  }, [roomId])

  const hasAnyHoldingSlot = useMemo(() => {
    const entries = detail?.waitlistInfo?.entries || []
    return entries.some((entry) => entry.status === WAITLIST_STATUS.HOLDING)
  }, [detail])

  useEffect(() => {
    if (!hasAnyHoldingSlot) return undefined

    const intervalId = window.setInterval(() => {
      const current = Date.now()
      setNowMs(current)

      const entries = detail?.waitlistInfo?.entries || []
      const hasExpired = entries.some(
        (entry) =>
          entry.status === WAITLIST_STATUS.HOLDING &&
          entry.holdExpiresAt &&
          new Date(entry.holdExpiresAt).getTime() <= current,
      )
      if (hasExpired) {
        loadRoomDetail({ silent: true })
      }
    }, 1000)

    return () => window.clearInterval(intervalId)
  }, [hasAnyHoldingSlot, detail, loadRoomDetail])

  const directRoomUrl = useMemo(() => {
    if (typeof window === 'undefined') return `/rooms/${roomId}`
    return `${window.location.origin}/rooms/${roomId}`
  }, [roomId])

  const handleCopyDirectLink = async () => {
    try {
      await copyTextToClipboard(directRoomUrl)
      setCopiedLink(true)
      showToast('success', 'Đã sao chép link trực tiếp phòng học vào bộ nhớ tạm.')
      window.setTimeout(() => setCopiedLink(false), 2200)
    } catch {
      showToast('error', 'Không thể sao chép link. Vui lòng chép thủ công từ thanh địa chỉ.')
    }
  }

  const runAction = async (actionKey, fn) => {
    setBusyAction(actionKey)
    setActionError('')
    try {
      const response = await fn()
      if (response?.success && response?.data) {
        setDetail(response.data)
        setNowMs(Date.now())
        if (response.message) {
          showToast('success', response.message)
        }
        return response
      }
      const message = response?.message || 'Thao tác chưa thể hoàn tất.'
      setActionError(message)
      showToast('error', message)
      return response
    } catch {
      const fallback = 'Đã có lỗi xảy ra. Vui lòng thử lại.'
      setActionError(fallback)
      showToast('error', fallback)
      return null
    } finally {
      setBusyAction('')
    }
  }

  const handleJoinRoom = async (event) => {
    if (event) event.preventDefault()
    const room = detail?.room
    if (!room) return

    const options =
      room.privacy === ROOM_PRIVACY.PRIVATE
        ? {
            mode: privateJoinTab,
            joinCode: joinCodeInput,
            note: joinNoteInput,
          }
        : {}

    const result = await runAction('join-room', () => joinRoom(roomId, options))
    if (result?.success) {
      setJoinCodeInput('')
      setJoinNoteInput('')
    }
  }

  const handleLeaveRoom = async () => {
    const leavingUserId = detail?.currentUser?.id
    const result = await runAction('leave-room', () => leaveRoom(roomId))
    if (result?.success) {
      // [OPEN-05 / FR-FILE-07] Thu hồi ngay quyền tải tài liệu trong phòng khi thành viên rời nhóm
      revokeMemberDocumentAccess(roomId, leavingUserId)
      setShowLeaveModal(false)
    }
  }

  const handleCancelJoinRequest = () =>
    runAction('cancel-request', () => cancelJoinRequest(roomId))

  const handleJoinWaitlist = () =>
    runAction('join-waitlist', () => joinWaitlist(roomId))

  const handleLeaveWaitlist = () =>
    runAction('leave-waitlist', () => leaveWaitlist(roomId))

  const handleConfirmWaitlistSlot = () =>
    runAction('confirm-slot', () => confirmWaitlistSlot(roomId))

  const handleDeclineWaitlistSlot = () =>
    runAction('decline-slot', () => declineWaitlistSlot(roomId))

  const handleSimulateMemberLeave = (promoteCurrentUser = false) =>
    runAction(
      promoteCurrentUser ? 'simulate-user-turn' : 'simulate-leave',
      () => simulateMemberLeave(roomId, { promoteCurrentUser }),
    )

  const handleToggleGroupLimit = async () => {
    const nextReached = !detail?.groupLimit?.simulateGroupLimitReached
    setBusyAction('toggle-limit')
    setActionError('')
    try {
      const response = await setMockGroupLimitReached(roomId, nextReached)
      if (response?.success && response?.data) {
        setDetail(response.data)
        showToast(
          nextReached ? 'warning' : 'success',
          nextReached
            ? 'Đã bật chế độ mô phỏng đạt giới hạn 10/10 nhóm (OPEN-04).'
            : 'Đã tắt mô phỏng giới hạn nhóm — trở về số nhóm thực tế.',
        )
      }
    } finally {
      setBusyAction('')
    }
  }

  const handleSimulateFillWaitlist = () =>
    runAction('fill-waitlist', () => simulateFillWaitlist(roomId))

  const handleResetDemo = () =>
    runAction('reset-demo', () => resetMockRoomState(roomId))

  // Nút viền mảnh theo hệ thiết kế Figma (T-16)
  const outlineDangerBtnClass =
    'inline-flex items-center justify-center gap-1.5 rounded-ulc-sm border border-ulc-danger/75 bg-ulc-surface px-3.5 py-2 text-xs font-semibold leading-4 text-ulc-danger transition-colors hover:bg-ulc-danger-bg focus:outline-none focus:ring-2 focus:ring-ulc-danger/25 disabled:cursor-not-allowed disabled:opacity-60 dark:border-ulc-dark-danger/60 dark:bg-transparent dark:text-ulc-dark-danger dark:hover:bg-ulc-dark-danger-bg/55 dark:focus:ring-ulc-dark-danger/25'

  const outlineSuccessBtnClass =
    'inline-flex items-center justify-center gap-1.5 rounded-ulc-sm border border-ulc-success/55 bg-ulc-success-bg px-3.5 py-2 text-xs font-semibold leading-4 text-ulc-success transition-colors hover:bg-[#D5EFE2] focus:outline-none focus:ring-2 focus:ring-ulc-success/25 disabled:cursor-not-allowed disabled:opacity-60 dark:border-ulc-dark-success/45 dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success dark:hover:bg-[#1D483C] dark:focus:ring-ulc-dark-success/25'

  const outlineNeutralBtnClass =
    'inline-flex items-center justify-center gap-1.5 rounded-ulc-sm border border-ulc-border bg-ulc-surface px-3.5 py-2 text-xs font-semibold leading-4 text-ulc-text transition-colors hover:bg-ulc-muted focus:outline-none focus:ring-2 focus:ring-ulc-primary/20 disabled:cursor-not-allowed disabled:opacity-60 dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-text dark:hover:bg-ulc-dark-muted dark:focus:ring-ulc-dark-accent/20'

  // Trạng thái đang tải
  if (isLoading) {
    return (
      <div className="ulc-card flex min-h-[320px] flex-col items-center justify-center gap-3 p-10 text-ulc-secondary dark:text-ulc-dark-secondary">
        <Loader2 className="h-7 w-7 animate-spin text-ulc-primary dark:text-ulc-dark-accent" />
        <p className="text-sm font-medium">Đang tải thông tin chi tiết phòng học...</p>
      </div>
    )
  }

  // Trạng thái không tìm thấy phòng
  if (notFoundError || !detail) {
    return (
      <div className="flex w-full flex-col gap-5">
        <section className="ulc-card flex flex-col items-start gap-4 p-8">
          <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-danger-bg px-3 py-1 text-xs font-semibold text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger">
            <AlertCircle className="h-3.5 w-3.5" />
            <span>Không tìm thấy phòng học</span>
          </span>
          <h1 className="text-2xl font-bold leading-8 text-ulc-text dark:text-ulc-dark-text">
            Đường dẫn phòng học không tồn tại
          </h1>
          <p className="max-w-xl text-sm leading-[21px] text-ulc-secondary dark:text-ulc-dark-secondary">
            {notFoundError ||
              'Phòng học có thể đã bị xóa hoặc mã phòng trong đường dẫn không hợp lệ.'}
          </p>
          <Link to="/rooms" className="ulc-btn-primary py-2.5 text-xs">
            <ArrowLeft className="h-4 w-4" />
            <span>Quay lại danh sách phòng</span>
          </Link>
        </section>
      </div>
    )
  }

  const { room, currentUser, membership, waitlistInfo, groupLimit } = detail
  const isPrivate = room.privacy === ROOM_PRIVACY.PRIVATE
  const isPendingApproval = room.status === ROOM_STATUS.PENDING_APPROVAL
  const isFullState = !isPendingApproval && room.isEffectivelyFull
  const capacityPercent = Math.min(
    100,
    Math.round((room.currentMembers / Math.max(1, room.maxMembers)) * 100),
  )

  const userHoldRemainingMs = waitlistInfo.holdExpiresAt
    ? Math.max(0, new Date(waitlistInfo.holdExpiresAt).getTime() - nowMs)
    : 0

  const showWaitlistSection =
    !isPendingApproval &&
    (isFullState || waitlistInfo.count > 0 || waitlistInfo.isUserInWaitlist)

  const isWaitlistJoinDisabled =
    Boolean(busyAction) ||
    waitlistInfo.isFull ||
    groupLimit.isAtLimit ||
    membership.isMember ||
    waitlistInfo.isUserInWaitlist ||
    !isFullState

  const waitlistDisableReason = membership.isMember
    ? 'Bạn đã là thành viên của phòng này.'
    : waitlistInfo.isFull
      ? `Danh sách chờ đã đủ tối đa ${MAX_WAITLIST_SIZE}/${MAX_WAITLIST_SIZE} người.`
      : groupLimit.isAtLimit
        ? `Bạn đã tham gia ${groupLimit.joinedCount}/${MAX_JOINED_GROUPS} nhóm (vượt giới hạn < 10 nhóm — OPEN-04).`
        : ''

  return (
    <div className="flex w-full flex-col gap-5">
      {/* Toast thông báo nổi */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={[
            'fixed bottom-5 right-5 z-50 flex max-w-md items-start gap-3 rounded-ulc-card border px-4 py-3 shadow-lg transition-all',
            toast.type === 'success'
              ? 'border-ulc-success/35 bg-ulc-success-bg text-ulc-success dark:border-ulc-dark-success/35 dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success'
              : toast.type === 'warning'
                ? 'border-ulc-warning/35 bg-ulc-warning-bg text-ulc-warning dark:border-ulc-dark-warning/35 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning'
                : 'border-ulc-danger/35 bg-ulc-danger-bg text-ulc-danger dark:border-ulc-dark-danger/35 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger',
          ].join(' ')}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : toast.type === 'warning' ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <p className="flex-1 text-[13px] font-medium leading-[19px]">
            {toast.message}
          </p>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Đóng thông báo"
            className="rounded-ulc-sm p-0.5 opacity-80 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Modal xác nhận Rời phòng học (Figma T-16) */}
      {showLeaveModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-room-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(17,29,53,0.45)] p-4 backdrop-blur-[1px] dark:bg-[rgba(5,9,18,0.72)]"
          onClick={() => {
            if (busyAction !== 'leave-room') setShowLeaveModal(false)
          }}
        >
          <div
            className="w-full max-w-[440px] rounded-ulc-lg border border-ulc-border bg-ulc-surface p-6 shadow-2xl dark:border-ulc-dark-border dark:bg-ulc-dark-surface"
            onClick={(event) => event.stopPropagation()}
          >
            <h2
              id="leave-room-modal-title"
              className="text-lg font-bold leading-6 text-ulc-text dark:text-ulc-dark-text"
            >
              Rời phòng học
            </h2>
            <p className="mt-2 text-sm leading-[21px] text-ulc-secondary dark:text-ulc-dark-secondary">
              Bạn có chắc chắn muốn rời khỏi phòng{' '}
              <strong className="font-semibold text-ulc-text dark:text-ulc-dark-text">
                {room.name}
              </strong>
              ?{' '}
              {waitlistInfo.count > 0
                ? 'Suất trống sẽ được tự động giữ chỗ 24 giờ cho sinh viên vị trí #1 trong danh sách chờ (OPEN-03).'
                : 'Bạn có thể tham gia lại phòng bất kỳ lúc nào khi phòng còn chỗ trống.'}
            </p>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowLeaveModal(false)}
                disabled={busyAction === 'leave-room'}
                className={outlineNeutralBtnClass}
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleLeaveRoom}
                disabled={Boolean(busyAction)}
                className={outlineDangerBtnClass}
              >
                {busyAction === 'leave-room' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <LogOut className="h-3.5 w-3.5" />
                )}
                <span>Xác nhận rời phòng</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header trang Chi tiết phòng theo hệ typography Figma (T-16) */}
      <section className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase leading-4 tracking-[0.06em] text-ulc-secondary dark:text-ulc-dark-secondary">
              PHÒNG HỌC / CHI TIẾT PHÒNG
            </span>
            <span className="text-xs text-ulc-secondary/80 dark:text-ulc-dark-secondary/80">
              · Mã phòng:{' '}
              <code className="font-mono font-semibold text-ulc-text dark:text-ulc-dark-text">
                {room.id}
              </code>
            </span>
          </div>

          <h1 className="text-2xl font-bold leading-tight tracking-tight text-ulc-text dark:text-ulc-dark-text sm:text-[32px] sm:leading-[40px]">
            {room.name}
          </h1>

          <p className="text-sm leading-5 text-ulc-secondary dark:text-ulc-dark-secondary">
            <span className="font-semibold text-ulc-text dark:text-ulc-dark-text">
              {room.subject}
            </span>{' '}
            · {room.faculty} — {room.major}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {room.requireApproval && (
            <span className="inline-flex items-center gap-1.5 rounded-ulc-sm px-2.5 py-2 text-xs font-semibold text-ulc-text dark:text-ulc-dark-text">
              <span className="flex h-4 w-4 items-center justify-center rounded-[4px] bg-ulc-primary text-white dark:bg-ulc-dark-accent dark:text-ulc-dark-bg">
                <Check className="h-3 w-3 stroke-[3]" />
              </span>
              <span>Bật duyệt thành viên (BR-09)</span>
            </span>
          )}

          <Link to="/rooms" className={outlineNeutralBtnClass}>
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Quay lại</span>
          </Link>

          <button
            type="button"
            onClick={handleCopyDirectLink}
            className="inline-flex items-center justify-center gap-1.5 rounded-ulc-sm bg-ulc-primary px-3.5 py-2 text-xs font-semibold leading-4 text-white transition-colors hover:bg-ulc-primary-hover focus:outline-none focus:ring-2 focus:ring-ulc-primary/35 dark:focus:ring-ulc-dark-accent/35"
          >
            {copiedLink ? (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>Đã sao chép link</span>
              </>
            ) : (
              <>
                <Link2 className="h-3.5 w-3.5" />
                <span>Sao chép link trực tiếp</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Thanh chuyển tab nội bộ phòng học: Tổng quan/Thành viên (T-16) & Tài liệu (T-26) */}
      <nav
        role="tablist"
        aria-label="Phân khu chi tiết phòng học"
        className="flex flex-wrap items-center gap-1.5 border-b border-ulc-border pb-3 dark:border-ulc-dark-border"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'overview'}
          aria-controls="room-tabpanel-overview"
          id="room-tab-overview"
          onClick={() => setActiveTab('overview')}
          className={[
            'inline-flex items-center gap-2 rounded-ulc-control px-4 py-2 text-xs font-semibold transition-colors',
            activeTab === 'overview'
              ? 'bg-ulc-primary text-white shadow-sm dark:bg-ulc-dark-accent dark:text-ulc-dark-bg'
              : 'border border-ulc-border bg-ulc-surface text-ulc-secondary hover:bg-ulc-muted hover:text-ulc-text dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted dark:hover:text-ulc-dark-text',
          ].join(' ')}
        >
          <Users className="h-3.5 w-3.5" />
          <span>Tổng quan &amp; Thành viên</span>
          <span
            className={[
              'rounded-ulc-badge px-2 py-0.5 text-[10px] font-bold',
              activeTab === 'overview'
                ? 'bg-white/20 text-white dark:bg-black/15 dark:text-ulc-dark-bg'
                : 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
            ].join(' ')}
          >
            {room.currentMembers}/{room.maxMembers}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'documents'}
          aria-controls="room-tabpanel-documents"
          id="room-tab-documents"
          onClick={() => setActiveTab('documents')}
          className={[
            'inline-flex items-center gap-2 rounded-ulc-control px-4 py-2 text-xs font-semibold transition-colors',
            activeTab === 'documents'
              ? 'bg-ulc-primary text-white shadow-sm dark:bg-ulc-dark-accent dark:text-ulc-dark-bg'
              : 'border border-ulc-border bg-ulc-surface text-ulc-secondary hover:bg-ulc-muted hover:text-ulc-text dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted dark:hover:text-ulc-dark-text',
          ].join(' ')}
        >
          <FileText className="h-3.5 w-3.5" />
          <span>Tài liệu</span>
          {typeof documentsCount === 'number' && (
            <span
              className={[
                'rounded-ulc-badge px-2 py-0.5 text-[10px] font-bold',
                activeTab === 'documents'
                  ? 'bg-white/20 text-white dark:bg-black/15 dark:text-ulc-dark-bg'
                  : 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
              ].join(' ')}
            >
              {documentsCount}
            </span>
          )}
        </button>
      </nav>

      {/* Banner nổi bật: Giữ chỗ 24 giờ (OPEN-03) khi tới lượt người dùng */}
      {waitlistInfo.isUserHoldingSlot && (
        <section
          aria-label="Thông báo suất giữ chỗ 24 giờ"
          className="rounded-ulc-card border border-ulc-primary/30 bg-ulc-primary p-5 text-white dark:border-ulc-dark-accent/30 dark:bg-ulc-primary-dark"
        >
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-warning-bg px-2.5 py-1 text-[11px] font-bold text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                  <BellRing className="h-3.5 w-3.5" />
                  <span>Đang giữ chỗ 24h (OPEN-03)</span>
                </span>
                <span className="text-xs font-medium text-ulc-on-primary-soft dark:text-ulc-dark-on-primary-soft">
                  Ưu tiên vị trí #1 trong hàng chờ
                </span>
              </div>

              <h2 className="text-lg font-bold leading-6 text-white sm:text-xl">
                Phòng đã có 1 suất trống dành riêng cho bạn!
              </h2>
              <p className="max-w-2xl text-[13px] leading-[19px] text-ulc-on-primary-soft dark:text-ulc-dark-on-primary-soft">
                Hệ thống đang giữ chỗ cho bạn trong vòng 24 giờ. Hãy bấm{' '}
                <strong className="text-white">Xác nhận vào phòng</strong> trước khi đồng hồ đếm về{' '}
                <code className="font-mono">00:00:00</code>, hoặc chọn{' '}
                <strong className="text-white">Từ chối suất giữ chỗ</strong> để nhường ngay cho sinh viên tiếp theo.
              </p>
            </div>

            <div className="flex shrink-0 flex-col gap-3 rounded-ulc-md border border-white/20 bg-white/10 p-4 sm:min-w-[280px]">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ulc-on-primary-soft dark:text-ulc-dark-on-primary-soft">
                  <Timer className="h-3.5 w-3.5" />
                  <span>Thời gian còn lại</span>
                </span>
              </div>

              <div
                aria-live="off"
                className="font-mono text-3xl font-bold tabular-nums tracking-wider text-white"
              >
                {formatCountdown(userHoldRemainingMs)}
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={handleConfirmWaitlistSlot}
                  disabled={Boolean(busyAction) || groupLimit.isAtLimit}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-ulc-sm bg-white px-3.5 py-2 text-xs font-bold text-ulc-primary transition-colors hover:bg-ulc-accent-soft disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {busyAction === 'confirm-slot' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <UserCheck className="h-3.5 w-3.5" />
                  )}
                  <span>Xác nhận vào phòng</span>
                </button>

                <button
                  type="button"
                  onClick={handleDeclineWaitlistSlot}
                  disabled={Boolean(busyAction)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-ulc-sm border border-white/35 bg-transparent px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {busyAction === 'decline-slot' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5" />
                  )}
                  <span>Từ chối</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Banner Phòng đang chờ Admin duyệt */}
      {isPendingApproval && (
        <section
          role="status"
          className="flex items-start gap-3 rounded-ulc-card border border-ulc-warning/30 bg-ulc-warning-bg p-4 text-ulc-warning dark:border-ulc-dark-warning/30 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning"
        >
          <Clock className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="flex flex-col gap-0.5">
            <h2 className="text-sm font-bold leading-5">
              Phòng học đang ở trạng thái Pending Approval (Chờ Admin duyệt)
            </h2>
            <p className="text-xs leading-[18px] opacity-90">
              Phòng sẽ xuất hiện trong kết quả tìm kiếm và cho phép sinh viên tham gia sau khi nhà trường phê duyệt.
            </p>
          </div>
        </section>
      )}

      {/* Banner Phòng đã đủ sĩ số (Full mở qua link trực tiếp — OPEN-02) */}
      {isFullState && !membership.isMember && !waitlistInfo.isUserHoldingSlot && (
        <section
          role="status"
          className="flex flex-col justify-between gap-3 rounded-ulc-card border border-ulc-warning/30 bg-ulc-warning-bg px-5 py-4 text-ulc-warning dark:border-ulc-dark-warning/30 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <Hourglass className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="flex flex-col gap-0.5">
              <h2 className="text-sm font-bold leading-5">
                Phòng đã đủ sĩ số — bạn có thể đăng ký vào Danh sách chờ (Waitlist)
              </h2>
              <p className="text-xs leading-[18px] opacity-90">
                Theo quy định OPEN-02 &amp; OPEN-03, phòng đầy được ẩn khỏi trang tìm kiếm chung nhưng vẫn mở được qua link trực tiếp. Hàng chờ nhận tối đa {MAX_WAITLIST_SIZE} người và giữ chỗ 24 giờ cho vị trí #1 khi có thành viên rời phòng.
              </p>
            </div>
          </div>

          <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-ulc-badge bg-white/75 px-3 py-1 text-xs font-semibold text-ulc-warning dark:bg-black/25 dark:text-ulc-dark-warning sm:self-center">
            <Users className="h-3.5 w-3.5" />
            <span>
              Waitlist: {waitlistInfo.count}/{waitlistInfo.maxSize}
            </span>
          </span>
        </section>
      )}

      {/* Banner Cảnh báo giới hạn < 10 nhóm (OPEN-04) */}
      {groupLimit.isAtLimit && !membership.isMember && (
        <section
          role="alert"
          className="flex items-start gap-3 rounded-ulc-card border border-ulc-danger/50 bg-ulc-danger-bg px-5 py-4 text-ulc-danger dark:border-ulc-dark-danger/45 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="flex flex-col gap-0.5">
            <h2 className="text-sm font-bold leading-5">
              Đã đạt giới hạn tham gia nhóm học ({groupLimit.joinedCount}/{groupLimit.maxGroups} nhóm — OPEN-04)
            </h2>
            <p className="text-xs leading-[18px] opacity-90">
              Mỗi sinh viên chỉ được tham gia tối đa dưới 10 nhóm học cùng lúc. Nút tham gia phòng và đăng ký Danh sách chờ đang được tạm khóa cho đến khi bạn rời ít nhất 1 nhóm.
            </p>
          </div>
        </section>
      )}

      {/* Lỗi thao tác gần nhất */}
      {actionError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-ulc-card border border-ulc-danger/50 bg-ulc-danger-bg px-4 py-3 text-[13px] text-ulc-danger dark:border-ulc-dark-danger/45 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError('')}
            aria-label="Đóng lỗi"
            className="rounded-ulc-sm p-0.5 opacity-80 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Nội dung Tab Tài liệu học tập (T-26: AC-08, OPEN-01, OPEN-05) */}
      {activeTab === 'documents' ? (
        <div
          id="room-tabpanel-documents"
          role="tabpanel"
          aria-labelledby="room-tab-documents"
        >
          <RoomDocumentsTab
            key={room.id}
            room={room}
            currentUser={currentUser}
            isMember={membership.isMember}
            isPendingApproval={isPendingApproval}
            onNotify={showToast}
            onNavigateOverview={() => setActiveTab('overview')}
            onDocumentCountChange={setDocumentsCount}
          />
        </div>
      ) : (
      /* Bố cục chính 2 cột theo Figma T-16 (Desktop: 8/12 trái - 4/12 phải) */
      <div
        id="room-tabpanel-overview"
        role="tabpanel"
        aria-labelledby="room-tab-overview"
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
      >
        {/* Cột trái: Thông tin phòng & Danh sách thành viên */}
        <div className="flex flex-col gap-5 lg:col-span-8">
          {/* 1. Card Thông tin chi tiết & Mô tả mục tiêu học tập */}
          <section className="ulc-card overflow-hidden">
            {/* Header card + badges */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-ulc-border px-5 py-3.5 dark:border-ulc-dark-border">
              <h2 className="text-[15px] font-bold leading-5 text-ulc-text dark:text-ulc-dark-text">
                Thông tin phòng học
              </h2>

              <div className="flex flex-wrap items-center gap-1.5">
                {isPendingApproval ? (
                  <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-warning-bg px-2.5 py-1 text-xs font-semibold leading-4 text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                    <Clock className="h-3 w-3" />
                    <span>Pending Approval</span>
                  </span>
                ) : isFullState ? (
                  <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-danger-bg px-2.5 py-1 text-xs font-semibold leading-4 text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger">
                    <Users className="h-3 w-3" />
                    <span>Đã đầy (Full)</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-success-bg px-2.5 py-1 text-xs font-semibold leading-4 text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success">
                    <CheckCircle2 className="h-3 w-3" />
                    <span>Đang hoạt động · Còn {room.openUnreservedSlots} chỗ</span>
                  </span>
                )}

                <span
                  className={
                    isPrivate
                      ? 'inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-warning-bg px-2.5 py-1 text-xs font-semibold leading-4 text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning'
                      : 'inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-accent-soft px-2.5 py-1 text-xs font-semibold leading-4 text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
                  }
                >
                  {isPrivate ? (
                    <>
                      <Lock className="h-3 w-3" />
                      <span>Riêng tư</span>
                    </>
                  ) : (
                    <>
                      <Globe className="h-3 w-3" />
                      <span>Công khai</span>
                    </>
                  )}
                </span>

                {room.requireApproval && (
                  <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-muted px-2.5 py-1 text-xs font-semibold leading-4 text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
                    <ShieldCheck className="h-3 w-3 text-ulc-primary dark:text-ulc-dark-accent" />
                    <span>Cần duyệt</span>
                  </span>
                )}

                {room.hasJoinCode && (
                  <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-muted px-2.5 py-1 text-xs font-semibold leading-4 text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
                    <KeyRound className="h-3 w-3 text-ulc-primary dark:text-ulc-dark-accent" />
                    <span>Có Join Code</span>
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-4 p-5">
              {/* Mô tả & Mục tiêu học tập */}
              <div className="flex flex-col gap-1.5 rounded-ulc-md bg-ulc-muted/70 px-4 py-3.5 dark:bg-ulc-dark-muted/70">
                <span className="text-[11px] font-bold uppercase tracking-wider text-ulc-secondary dark:text-ulc-dark-secondary">
                  Mục tiêu học tập
                </span>
                <p className="text-sm leading-[21px] text-ulc-text dark:text-ulc-dark-text">
                  {room.description}
                </p>
              </div>

              {/* Thông số phòng gọn gàng 4 cột trên desktop */}
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-ulc-sm border border-ulc-border/80 bg-ulc-surface px-3 py-2.5 dark:border-ulc-dark-border dark:bg-ulc-dark-bg/40">
                  <dt className="text-[11px] font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                    Môn học
                  </dt>
                  <dd className="mt-0.5 text-[13px] font-semibold leading-[18px] text-ulc-text dark:text-ulc-dark-text">
                    {room.subject}
                  </dd>
                </div>

                <div className="rounded-ulc-sm border border-ulc-border/80 bg-ulc-surface px-3 py-2.5 dark:border-ulc-dark-border dark:bg-ulc-dark-bg/40">
                  <dt className="text-[11px] font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                    Khoa / Ngành
                  </dt>
                  <dd className="mt-0.5 text-[13px] font-semibold leading-[18px] text-ulc-text dark:text-ulc-dark-text">
                    {room.faculty} · {room.major}
                  </dd>
                </div>

                <div className="rounded-ulc-sm border border-ulc-border/80 bg-ulc-surface px-3 py-2.5 dark:border-ulc-dark-border dark:bg-ulc-dark-bg/40">
                  <dt className="text-[11px] font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                    Trưởng nhóm
                  </dt>
                  <dd className="mt-0.5 text-[13px] font-semibold leading-[18px] text-ulc-text dark:text-ulc-dark-text">
                    {room.leaderName}
                  </dd>
                </div>

                <div className="rounded-ulc-sm border border-ulc-border/80 bg-ulc-surface px-3 py-2.5 dark:border-ulc-dark-border dark:bg-ulc-dark-bg/40">
                  <dt className="text-[11px] font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                    Ngày thành lập
                  </dt>
                  <dd className="mt-0.5 text-[13px] font-semibold leading-[18px] text-ulc-text dark:text-ulc-dark-text">
                    {formatDateTime(room.createdAt)}
                  </dd>
                </div>
              </dl>

              {/* Thanh tiến độ sĩ số */}
              <div className="flex flex-col gap-2 border-t border-ulc-border pt-3.5 dark:border-ulc-dark-border">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-ulc-secondary dark:text-ulc-dark-secondary">
                    Sĩ số phòng học
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-ulc-text dark:text-ulc-dark-text">
                      {room.currentMembers} / {room.maxMembers} thành viên
                    </span>
                    {room.holdingSlotsCount > 0 && (
                      <span className="rounded-ulc-badge bg-ulc-warning-bg px-2 py-0.5 text-[11px] font-semibold text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                        +{room.holdingSlotsCount} giữ chỗ 24h
                      </span>
                    )}
                  </div>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-ulc-muted dark:bg-ulc-dark-muted">
                  <div
                    className={[
                      'h-full rounded-full transition-all duration-300',
                      isFullState
                        ? 'bg-ulc-danger dark:bg-ulc-dark-danger'
                        : 'bg-ulc-primary dark:bg-ulc-dark-accent',
                    ].join(' ')}
                    style={{ width: `${capacityPercent}%` }}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* 2. Danh sách thành viên hiện tại — Chuẩn bố cục & style Figma (node 65-1163) */}
          <section
            aria-label="Danh sách thành viên hiện tại"
            className="ulc-card overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 border-b border-ulc-border px-5 py-3.5 dark:border-ulc-dark-border">
              <h2 className="text-[15px] font-bold leading-5 text-ulc-text dark:text-ulc-dark-text">
                Danh sách thành viên ({room.currentMembers}/{room.maxMembers})
              </h2>
              <span className="text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
                Đang hoạt động trong phòng
              </span>
            </div>

            <ul className="divide-y divide-ulc-border dark:divide-ulc-dark-border">
              {(room.members || []).map((member) => {
                const isMe = member.id === currentUser.id
                const isLeader = member.role.includes('Trưởng nhóm')
                return (
                  <li
                    key={member.id}
                    className={[
                      'flex items-center justify-between gap-3 px-5 py-3.5 transition-colors',
                      isMe
                        ? 'bg-ulc-accent-soft/35 dark:bg-ulc-dark-accent-soft/25'
                        : 'hover:bg-ulc-muted/50 dark:hover:bg-ulc-dark-muted/35',
                    ].join(' ')}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {/* Avatar tròn mềm đồng bộ Figma */}
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ulc-accent-soft text-xs font-bold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                        {getInitials(member.fullName)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-bold leading-[19px] text-ulc-text dark:text-ulc-dark-text">
                            {member.fullName}
                          </span>
                          {isMe && (
                            <span className="rounded-ulc-badge bg-ulc-primary px-2 py-0.5 text-[10px] font-bold leading-3 text-white dark:bg-ulc-dark-accent dark:text-ulc-dark-bg">
                              Bạn
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs leading-4 text-ulc-secondary dark:text-ulc-dark-secondary">
                          {member.studentId}
                        </p>
                      </div>
                    </div>

                    {/* Role Pill Badge chuẩn Figma */}
                    <span
                      className={[
                        'shrink-0 rounded-ulc-badge px-3 py-1 text-xs font-semibold leading-4',
                        isLeader
                          ? 'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
                          : 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
                      ].join(' ')}
                    >
                      {member.role}
                    </span>
                  </li>
                )
              })}
            </ul>

            {/* Footer chứa nút Rời phòng viền mảnh theo đúng vị trí trong Figma */}
            {!isPendingApproval && membership.isMember && (
              <div className="flex items-center justify-between gap-3 border-t border-ulc-border px-5 py-3.5 dark:border-ulc-dark-border">
                <button
                  type="button"
                  onClick={() => setShowLeaveModal(true)}
                  disabled={Boolean(busyAction)}
                  className={outlineDangerBtnClass}
                >
                  <span>Rời phòng</span>
                </button>
                <span className="text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
                  Bạn đang là thành viên của phòng này
                </span>
              </div>
            )}
          </section>
        </div>

        {/* Cột phải (Figma T-16): Tham gia phòng học, Danh sách chờ (Waitlist), Bảng mô phỏng */}
        <aside className="flex flex-col gap-5 lg:col-span-4">
          {/* 1. Card Tham gia phòng học */}
          <section className="ulc-card overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-ulc-border px-5 py-3.5 dark:border-ulc-dark-border">
              <h2 className="text-[15px] font-bold leading-5 text-ulc-text dark:text-ulc-dark-text">
                Tham gia phòng học
              </h2>
              <span
                className={[
                  'rounded-ulc-badge px-2.5 py-0.5 text-[11px] font-semibold leading-4',
                  groupLimit.isAtLimit
                    ? 'bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger'
                    : 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
                ].join(' ')}
              >
                {groupLimit.joinedCount}/{groupLimit.maxGroups} nhóm
              </span>
            </div>

            <div className="flex flex-col gap-4 p-5">
              {/* Trường hợp 1: Phòng đang chờ Admin duyệt */}
              {isPendingApproval && (
                <div className="flex flex-col gap-1.5 rounded-ulc-md bg-ulc-muted p-3.5 text-xs leading-[18px] text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
                  <p className="font-semibold text-ulc-text dark:text-ulc-dark-text">
                    Chưa mở đăng ký tham gia
                  </p>
                  <p>
                    Phòng này đang chờ Admin duyệt. Bạn có thể sao chép link để theo dõi trạng thái phê duyệt.
                  </p>
                </div>
              )}

              {/* Trường hợp 2: Người dùng đã là thành viên */}
              {!isPendingApproval && membership.isMember && (
                <div className="flex flex-col gap-3">
                  <div className="flex items-start gap-2.5 rounded-ulc-md border border-ulc-success/30 bg-ulc-success-bg p-3.5 text-ulc-success dark:border-ulc-dark-success/30 dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[13px] font-bold leading-[18px]">
                        Bạn đang là thành viên phòng này
                      </span>
                      <span className="text-xs leading-[17px] opacity-90">
                        Nếu rời phòng khi có người chờ, suất trống sẽ tự động giữ chỗ 24h cho vị trí #1.
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowLeaveModal(true)}
                    disabled={Boolean(busyAction)}
                    className={`${outlineDangerBtnClass} w-full py-2.5`}
                  >
                    {busyAction === 'leave-room' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <LogOut className="h-3.5 w-3.5" />
                    )}
                    <span>Rời phòng</span>
                  </button>
                </div>
              )}

              {/* Trường hợp 3: Đã gửi yêu cầu duyệt phòng Riêng tư */}
              {!isPendingApproval &&
                !membership.isMember &&
                membership.hasPendingRequest && (
                  <div className="flex flex-col gap-3">
                    <div className="flex items-start gap-2.5 rounded-ulc-md border border-ulc-warning/30 bg-ulc-warning-bg p-3.5 text-ulc-warning dark:border-ulc-dark-warning/30 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                      <Clock className="mt-0.5 h-4 w-4 shrink-0" />
                      <div className="flex flex-col gap-0.5">
                        <span className="text-[13px] font-bold leading-[18px]">
                          Đang chờ Trưởng nhóm duyệt
                        </span>
                        <span className="text-xs leading-[17px] opacity-90">
                          Gửi lúc {formatDateTime(membership.pendingRequest?.requestedAt)}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleCancelJoinRequest}
                      disabled={Boolean(busyAction)}
                      className={`${outlineDangerBtnClass} w-full py-2.5`}
                    >
                      {busyAction === 'cancel-request' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" />
                      )}
                      <span>Hủy yêu cầu tham gia</span>
                    </button>
                  </div>
                )}

              {/* Trường hợp 4: Phòng còn chỗ (Active) */}
              {!isPendingApproval &&
                !membership.isMember &&
                !membership.hasPendingRequest &&
                !isFullState && (
                  <form onSubmit={handleJoinRoom} className="flex flex-col gap-3.5">
                    <div className="rounded-ulc-md bg-ulc-muted/80 p-3.5 text-xs leading-[18px] text-ulc-secondary dark:bg-ulc-dark-muted/80 dark:text-ulc-dark-secondary">
                      Phòng hiện còn{' '}
                      <strong className="text-ulc-text dark:text-ulc-dark-text">
                        {room.openUnreservedSlots} chỗ trống
                      </strong>
                      .{' '}
                      {isPrivate
                        ? 'Đây là phòng Riêng tư, bạn cần nhập mã tham gia hoặc gửi yêu cầu để Trưởng nhóm duyệt.'
                        : 'Đây là phòng Công khai, bạn có thể tham gia ngay lập tức.'}
                    </div>

                    {/* Cơ chế phòng Riêng tư */}
                    {isPrivate && (
                      <div className="flex flex-col gap-3">
                        {room.hasJoinCode && room.requireApproval && (
                          <div className="grid grid-cols-2 gap-1 rounded-ulc-sm border border-ulc-border bg-ulc-muted p-1 dark:border-ulc-dark-border dark:bg-ulc-dark-muted">
                            <button
                              type="button"
                              onClick={() => setPrivateJoinTab('code')}
                              className={[
                                'rounded-[6px] px-2.5 py-1.5 text-xs font-semibold transition-colors',
                                privateJoinTab === 'code'
                                  ? 'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
                                  : 'text-ulc-secondary hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:text-ulc-dark-text',
                              ].join(' ')}
                            >
                              Nhập Join Code
                            </button>
                            <button
                              type="button"
                              onClick={() => setPrivateJoinTab('request')}
                              className={[
                                'rounded-[6px] px-2.5 py-1.5 text-xs font-semibold transition-colors',
                                privateJoinTab === 'request'
                                  ? 'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
                                  : 'text-ulc-secondary hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:text-ulc-dark-text',
                              ].join(' ')}
                            >
                              Gửi yêu cầu duyệt
                            </button>
                          </div>
                        )}

                        {privateJoinTab === 'code' && room.hasJoinCode ? (
                          <div className="flex flex-col gap-1.5">
                            <label
                              htmlFor="detail-join-code"
                              className="text-xs font-semibold text-ulc-text dark:text-ulc-dark-text"
                            >
                              Mã tham gia (Join Code)
                            </label>
                            <div className="relative">
                              <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ulc-secondary dark:text-ulc-dark-secondary" />
                              <input
                                id="detail-join-code"
                                type="text"
                                value={joinCodeInput}
                                onChange={(event) =>
                                  setJoinCodeInput(event.target.value)
                                }
                                placeholder="Nhập mã mời (VD: CNPM2026)"
                                disabled={Boolean(busyAction) || groupLimit.isAtLimit}
                                className="ulc-input py-2.5 pl-9 text-xs uppercase"
                              />
                            </div>
                            {room.joinCode && (
                              <p className="text-[11px] text-ulc-secondary dark:text-ulc-dark-secondary">
                                Gợi ý test mock: mã phòng này là{' '}
                                <code className="rounded bg-ulc-muted px-1.5 py-0.5 font-mono font-bold text-ulc-primary dark:bg-ulc-dark-muted dark:text-ulc-dark-accent">
                                  {room.joinCode}
                                </code>
                              </p>
                            )}
                          </div>
                        ) : (
                          <div className="flex flex-col gap-1.5">
                            <label
                              htmlFor="detail-join-note"
                              className="text-xs font-semibold text-ulc-text dark:text-ulc-dark-text"
                            >
                              Lời nhắn gửi Trưởng nhóm (không bắt buộc)
                            </label>
                            <textarea
                              id="detail-join-note"
                              rows={2}
                              value={joinNoteInput}
                              onChange={(event) =>
                                setJoinNoteInput(event.target.value)
                              }
                              placeholder="Giới thiệu ngắn về mục tiêu học tập của bạn..."
                              disabled={Boolean(busyAction) || groupLimit.isAtLimit}
                              className="ulc-input resize-none py-2.5 text-xs"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={Boolean(busyAction) || groupLimit.isAtLimit}
                      className="ulc-btn-primary w-full py-2.5 text-xs"
                    >
                      {busyAction === 'join-room' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : isPrivate && privateJoinTab === 'request' ? (
                        <Send className="h-3.5 w-3.5" />
                      ) : (
                        <LogIn className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {isPrivate && privateJoinTab === 'request'
                          ? 'Gửi yêu cầu tham gia'
                          : 'Tham gia phòng'}
                      </span>
                    </button>
                  </form>
                )}

              {/* Trường hợp 5: Phòng đã đầy (Full) — tóm tắt hành động Waitlist */}
              {!isPendingApproval && !membership.isMember && isFullState && (
                <div className="flex flex-col gap-3">
                  <div className="rounded-ulc-md bg-ulc-muted/80 p-3.5 text-xs leading-[18px] text-ulc-secondary dark:bg-ulc-dark-muted/80 dark:text-ulc-dark-secondary">
                    Phòng đã đạt{' '}
                    <strong className="text-ulc-text dark:text-ulc-dark-text">
                      {room.currentMembers}/{room.maxMembers} thành viên
                    </strong>
                    {room.holdingSlotsCount > 0
                      ? ` (đang giữ chỗ 24h cho ${room.holdingSlotsCount} suất hàng chờ).`
                      : '.'}{' '}
                    Hàng chờ hiện có{' '}
                    <strong className="text-ulc-text dark:text-ulc-dark-text">
                      {waitlistInfo.count}/{waitlistInfo.maxSize} người
                    </strong>
                    .
                  </div>

                  {waitlistInfo.isUserHoldingSlot ? (
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between rounded-ulc-sm border border-ulc-warning/35 bg-ulc-warning-bg px-3 py-2 dark:border-ulc-dark-warning/35 dark:bg-ulc-dark-warning-bg">
                        <span className="text-xs font-semibold text-ulc-warning dark:text-ulc-dark-warning">
                          Giữ chỗ 24h còn lại
                        </span>
                        <span className="font-mono text-xs font-bold tabular-nums text-ulc-warning dark:text-ulc-dark-warning">
                          {formatCountdown(userHoldRemainingMs)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleConfirmWaitlistSlot}
                          disabled={Boolean(busyAction) || groupLimit.isAtLimit}
                          className={`${outlineSuccessBtnClass} flex-1`}
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          <span>Xác nhận</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleDeclineWaitlistSlot}
                          disabled={Boolean(busyAction)}
                          className={`${outlineDangerBtnClass} flex-1`}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Từ chối</span>
                        </button>
                      </div>
                    </div>
                  ) : waitlistInfo.isUserInWaitlist ? (
                    <div className="flex flex-col gap-2.5">
                      <div className="rounded-ulc-sm border border-ulc-primary/25 bg-ulc-accent-soft px-3 py-2.5 text-xs font-semibold text-ulc-primary dark:border-ulc-dark-accent/30 dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                        Bạn đang ở vị trí #{waitlistInfo.userPosition}/{waitlistInfo.count} trong hàng chờ.
                      </div>
                      <button
                        type="button"
                        onClick={handleLeaveWaitlist}
                        disabled={Boolean(busyAction)}
                        className={`${outlineDangerBtnClass} w-full`}
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Hủy chờ</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleJoinWaitlist}
                      disabled={isWaitlistJoinDisabled}
                      className="ulc-btn-primary w-full py-2.5 text-xs"
                    >
                      {busyAction === 'join-waitlist' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <UserPlus className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {waitlistInfo.isFull
                          ? 'Danh sách chờ đã đủ (5/5)'
                          : 'Đăng ký vào danh sách chờ'}
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* Box chia sẻ link trực tiếp */}
              <div className="flex flex-col gap-1.5 border-t border-ulc-border pt-3.5 dark:border-ulc-dark-border">
                <span className="text-[11px] font-semibold text-ulc-secondary dark:text-ulc-dark-secondary">
                  Link trực tiếp vào phòng (OPEN-02)
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={directRoomUrl}
                    aria-label="Link trực tiếp phòng học"
                    className="ulc-input py-2 font-mono text-xs text-ulc-secondary dark:text-ulc-dark-secondary"
                    onFocus={(event) => event.target.select()}
                  />
                  <button
                    type="button"
                    onClick={handleCopyDirectLink}
                    aria-label="Sao chép link trực tiếp"
                    className={`${outlineNeutralBtnClass} shrink-0 px-2.5 py-2`}
                  >
                    {copiedLink ? (
                      <Check className="h-4 w-4 text-ulc-success dark:text-ulc-dark-success" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* 2. Card Danh sách chờ (Waitlist) — Đúng vị trí & style cột phải theo Figma (node 65-1163) */}
          {showWaitlistSection && (
            <section
              aria-label="Danh sách chờ phòng học"
              className="ulc-card overflow-hidden"
            >
              <div className="flex items-center justify-between gap-2 border-b border-ulc-border px-5 py-3.5 dark:border-ulc-dark-border">
                <h2 className="text-[15px] font-bold leading-5 text-ulc-text dark:text-ulc-dark-text">
                  Danh sách chờ ({waitlistInfo.count}/{waitlistInfo.maxSize})
                </h2>

                {waitlistInfo.isUserInWaitlist ? (
                  <span className="rounded-ulc-badge bg-ulc-accent-soft px-2.5 py-0.5 text-[11px] font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                    {waitlistInfo.isUserHoldingSlot
                      ? 'Vị trí #1'
                      : `Bạn: #${waitlistInfo.userPosition}`}
                  </span>
                ) : waitlistInfo.isFull ? (
                  <span className="rounded-ulc-badge bg-ulc-danger-bg px-2.5 py-0.5 text-[11px] font-semibold text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger">
                    Đã đủ 5/5
                  </span>
                ) : null}
              </div>

              {/* Danh sách thứ tự người đang chờ */}
              {waitlistInfo.entries.length === 0 ? (
                <div className="px-5 py-6 text-center">
                  <p className="text-[13px] font-semibold text-ulc-text dark:text-ulc-dark-text">
                    Chưa có sinh viên chờ (0/{MAX_WAITLIST_SIZE})
                  </p>
                  <p className="mt-1 text-xs leading-[17px] text-ulc-secondary dark:text-ulc-dark-secondary">
                    Đăng ký ngay để nhận suất giữ chỗ 24h khi có thành viên rời phòng.
                  </p>
                </div>
              ) : (
                <ol className="divide-y divide-ulc-border dark:divide-ulc-dark-border">
                  {waitlistInfo.entries.map((entry, index) => {
                    const position = index + 1
                    const isMe = entry.userId === currentUser.id
                    const isHolding = entry.status === WAITLIST_STATUS.HOLDING
                    const entryRemainingMs = entry.holdExpiresAt
                      ? Math.max(
                          0,
                          new Date(entry.holdExpiresAt).getTime() - nowMs,
                        )
                      : 0

                    return (
                      <li
                        key={entry.id}
                        className={[
                          'flex items-start justify-between gap-3 px-5 py-3.5 transition-colors',
                          isMe
                            ? 'bg-ulc-accent-soft/35 dark:bg-ulc-dark-accent-soft/25'
                            : '',
                        ].join(' ')}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[13px] font-bold leading-[18px] text-ulc-text dark:text-ulc-dark-text">
                              #{position} {entry.fullName}
                            </span>
                            {isMe && (
                              <span className="rounded-ulc-badge bg-ulc-primary px-1.5 py-0.5 text-[10px] font-bold leading-3 text-white dark:bg-ulc-dark-accent dark:text-ulc-dark-bg">
                                Bạn
                              </span>
                            )}
                          </div>

                          {isHolding ? (
                            <p className="mt-0.5 font-mono text-xs font-medium tabular-nums text-ulc-warning dark:text-ulc-dark-warning">
                              Giữ chỗ 24h · {formatCountdown(entryRemainingMs)}
                            </p>
                          ) : (
                            <p
                              title={`Đăng ký lúc ${formatDateTime(entry.joinedAt)}`}
                              className="mt-0.5 text-xs leading-4 text-ulc-secondary dark:text-ulc-dark-secondary"
                            >
                              Thứ tự tiếp theo · {entry.studentId}
                            </p>
                          )}
                        </div>

                        {/* Pill badge trạng thái chuẩn Figma: Đang giữ chỗ (vàng) / Chờ slot (xám) */}
                        <div className="shrink-0 pt-0.5">
                          {isHolding ? (
                            <span className="inline-flex items-center rounded-ulc-badge bg-ulc-warning-bg px-2.5 py-1 text-[11px] font-semibold leading-4 text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                              Đang giữ chỗ
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-ulc-badge bg-ulc-muted px-2.5 py-1 text-[11px] font-semibold leading-4 text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
                              Chờ slot
                            </span>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ol>
              )}

              {/* Thanh nút hành động của Danh sách chờ */}
              <div className="flex flex-col gap-2.5 border-t border-ulc-border bg-ulc-muted/40 px-5 py-3.5 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/35">
                {!membership.isMember && !waitlistInfo.isUserInWaitlist && (
                  <button
                    type="button"
                    onClick={handleJoinWaitlist}
                    disabled={isWaitlistJoinDisabled}
                    className="ulc-btn-primary w-full py-2 text-xs"
                  >
                    {busyAction === 'join-waitlist' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <UserPlus className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {waitlistInfo.isFull
                        ? 'Danh sách chờ đã đủ (5/5)'
                        : 'Đăng ký vào danh sách chờ'}
                    </span>
                  </button>
                )}

                {waitlistInfo.isUserInWaitlist &&
                  !waitlistInfo.isUserHoldingSlot && (
                    <button
                      type="button"
                      onClick={handleLeaveWaitlist}
                      disabled={Boolean(busyAction)}
                      className={`${outlineDangerBtnClass} w-full`}
                    >
                      {busyAction === 'leave-waitlist' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" />
                      )}
                      <span>Hủy chờ</span>
                    </button>
                  )}

                {waitlistInfo.isUserHoldingSlot && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleConfirmWaitlistSlot}
                      disabled={Boolean(busyAction) || groupLimit.isAtLimit}
                      className={`${outlineSuccessBtnClass} flex-1`}
                    >
                      {busyAction === 'confirm-slot' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <UserCheck className="h-3.5 w-3.5" />
                      )}
                      <span>Xác nhận vào phòng</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDeclineWaitlistSlot}
                      disabled={Boolean(busyAction)}
                      className={outlineDangerBtnClass}
                    >
                      {busyAction === 'decline-slot' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" />
                      )}
                      <span>Từ chối</span>
                    </button>
                  </div>
                )}

                {waitlistDisableReason && !waitlistInfo.isUserInWaitlist && (
                  <p className="text-[11px] font-medium leading-4 text-ulc-danger dark:text-ulc-dark-danger">
                    {waitlistDisableReason}
                  </p>
                )}

                <p className="text-[11px] leading-4 text-ulc-secondary dark:text-ulc-dark-secondary">
                  Tối đa {MAX_WAITLIST_SIZE} người · Tự động giữ chỗ 24h cho vị trí #1 (OPEN-03).
                </p>
              </div>
            </section>
          )}

          {/* 3. Card Công cụ mô phỏng kiểm thử Mock (OPEN-03 & OPEN-04) cho Reviewer */}
          {!isPendingApproval && (
            <section
              aria-label="Công cụ mô phỏng kiểm thử"
              className="flex flex-col gap-3 rounded-ulc-card border border-dashed border-ulc-border bg-ulc-muted/70 p-4 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/70"
            >
              <div className="flex items-center gap-2">
                <FlaskConical className="h-4 w-4 text-ulc-primary dark:text-ulc-dark-accent" />
                <h3 className="text-[13px] font-bold text-ulc-text dark:text-ulc-dark-text">
                  Bảng mô phỏng kiểm thử (Chế độ Mock)
                </h3>
              </div>
              <p className="text-[11px] leading-[17px] text-ulc-secondary dark:text-ulc-dark-secondary">
                Hỗ trợ Reviewer kiểm tra nhanh các luồng OPEN-03 (giữ chỗ 24h), Waitlist đầy 5/5 và giới hạn nhóm OPEN-04 trước khi ghép API thật của TV-05.
              </p>

              {/* Công tắc OPEN-04: Giả lập đạt giới hạn 10/10 nhóm */}
              <div className="flex items-center justify-between gap-3 rounded-ulc-sm border border-ulc-border bg-ulc-surface p-3 dark:border-ulc-dark-border dark:bg-ulc-dark-surface">
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-ulc-text dark:text-ulc-dark-text">
                    Giả lập đạt giới hạn 10/10 nhóm
                  </span>
                  <span className="text-[11px] text-ulc-secondary dark:text-ulc-dark-secondary">
                    Test cảnh báo &amp; khóa nút (OPEN-04)
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={groupLimit.simulateGroupLimitReached}
                  onClick={handleToggleGroupLimit}
                  disabled={Boolean(busyAction)}
                  className={[
                    'relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-ulc-primary/35',
                    groupLimit.simulateGroupLimitReached
                      ? 'bg-ulc-danger dark:bg-ulc-dark-danger'
                      : 'bg-ulc-border dark:bg-ulc-dark-border',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200',
                      groupLimit.simulateGroupLimitReached
                        ? 'translate-x-4'
                        : 'translate-x-0',
                    ].join(' ')}
                  />
                </button>
              </div>

              {/* Nút mô phỏng thành viên rời phòng & tới lượt giữ chỗ 24h */}
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => handleSimulateMemberLeave(false)}
                  disabled={Boolean(busyAction)}
                  className="ulc-btn-secondary w-full rounded-ulc-sm py-2 text-xs"
                >
                  {busyAction === 'simulate-leave' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <UserMinus className="h-3.5 w-3.5" />
                  )}
                  <span>Mô phỏng 1 thành viên rời phòng (Cấp 24h cho #1)</span>
                </button>

                {waitlistInfo.isUserInWaitlist &&
                  !waitlistInfo.isUserHoldingSlot && (
                    <button
                      type="button"
                      onClick={() => handleSimulateMemberLeave(true)}
                      disabled={Boolean(busyAction)}
                      className="ulc-btn-primary w-full rounded-ulc-sm py-2 text-xs"
                    >
                      {busyAction === 'simulate-user-turn' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <BellRing className="h-3.5 w-3.5" />
                      )}
                      <span>Mô phỏng tới lượt bạn (Bật giữ chỗ 24h ngay)</span>
                    </button>
                  )}

                {isFullState && !waitlistInfo.isFull && (
                  <button
                    type="button"
                    onClick={handleSimulateFillWaitlist}
                    disabled={Boolean(busyAction)}
                    className="ulc-btn-secondary w-full rounded-ulc-sm py-2 text-xs"
                  >
                    {busyAction === 'fill-waitlist' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Users className="h-3.5 w-3.5" />
                    )}
                    <span>Mô phỏng đầy Waitlist (5/5)</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleResetDemo}
                  disabled={Boolean(busyAction)}
                  className={`${outlineNeutralBtnClass} w-full`}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Đặt lại dữ liệu mẫu phòng này</span>
                </button>
              </div>
            </section>
          )}
        </aside>
      </div>
      )}
    </div>
  )
}
