import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  Copy,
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

  const handleLeaveRoom = () =>
    runAction('leave-room', () => leaveRoom(roomId))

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

  // Trạng thái đang tải
  if (isLoading) {
    return (
      <div className="ulc-card flex min-h-[320px] flex-col items-center justify-center gap-3 p-10 text-ulc-secondary dark:text-ulc-dark-secondary">
        <Loader2 className="h-8 w-8 animate-spin text-ulc-primary dark:text-ulc-dark-accent" />
        <p className="text-sm font-medium">Đang tải thông tin chi tiết phòng học...</p>
      </div>
    )
  }

  // Trạng thái không tìm thấy phòng
  if (notFoundError || !detail) {
    return (
      <div className="flex w-full flex-col gap-6">
        <section className="ulc-card flex flex-col items-start gap-4 p-8">
          <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-danger-bg px-3 py-1 text-xs font-semibold text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger">
            <AlertCircle className="h-3.5 w-3.5" />
            <span>Không tìm thấy phòng học</span>
          </span>
          <h1 className="text-2xl font-bold leading-[33px] text-ulc-text dark:text-ulc-dark-text">
            Đường dẫn phòng học không tồn tại
          </h1>
          <p className="max-w-xl text-sm leading-[21px] text-ulc-secondary dark:text-ulc-dark-secondary">
            {notFoundError ||
              'Phòng học có thể đã bị xóa hoặc mã phòng trong đường dẫn không hợp lệ.'}
          </p>
          <Link to="/rooms" className="ulc-btn-primary">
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
    <div className="flex w-full flex-col gap-6">
      {/* Toast thông báo nổi */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={[
            'fixed bottom-5 right-5 z-50 flex max-w-md items-start gap-3 rounded-ulc-card border px-4 py-3.5 shadow-lg transition-all',
            toast.type === 'success'
              ? 'border-ulc-success/30 bg-ulc-success-bg text-ulc-success dark:border-ulc-dark-success/30 dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success'
              : toast.type === 'warning'
                ? 'border-ulc-warning/30 bg-ulc-warning-bg text-ulc-warning dark:border-ulc-dark-warning/30 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning'
                : 'border-ulc-danger/30 bg-ulc-danger-bg text-ulc-danger dark:border-ulc-dark-danger/30 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger',
          ].join(' ')}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
          ) : toast.type === 'warning' ? (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          ) : (
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          )}
          <p className="flex-1 text-sm font-medium leading-[20px]">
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

      {/* Header trang Chi tiết phòng + nút Quay lại & Sao chép link trực tiếp */}
      <section className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase leading-[17px] tracking-wide text-ulc-primary dark:text-ulc-dark-accent">
              PHÒNG HỌC / CHI TIẾT PHÒNG
            </span>
            <span className="text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
              · Mã phòng: <code className="font-mono font-semibold">{room.id}</code>
            </span>
          </div>

          <h1 className="text-2xl font-bold leading-tight tracking-tight text-ulc-text dark:text-ulc-dark-text sm:text-[34px] sm:leading-[44px]">
            {room.name}
          </h1>

          <p className="text-[15px] leading-[21px] text-ulc-secondary dark:text-ulc-dark-secondary">
            <span className="font-semibold text-ulc-text dark:text-ulc-dark-text">
              {room.subject}
            </span>{' '}
            · {room.faculty} — {room.major}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <Link to="/rooms" className="ulc-btn-secondary">
            <ArrowLeft className="h-4 w-4" />
            <span>Quay lại danh sách</span>
          </Link>

          <button
            type="button"
            onClick={handleCopyDirectLink}
            className="ulc-btn-primary"
          >
            {copiedLink ? (
              <>
                <Check className="h-4 w-4" />
                <span>Đã sao chép link</span>
              </>
            ) : (
              <>
                <Link2 className="h-4 w-4" />
                <span>Sao chép link trực tiếp</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Banner nổi bật: Giữ chỗ 24 giờ (OPEN-03) khi tới lượt người dùng */}
      {waitlistInfo.isUserHoldingSlot && (
        <section
          aria-label="Thông báo suất giữ chỗ 24 giờ"
          className="rounded-ulc-card border-2 border-ulc-primary bg-ulc-primary p-5 text-white shadow-sm dark:border-ulc-dark-accent dark:bg-ulc-primary-dark"
        >
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-white/15 px-3 py-1 text-xs font-bold uppercase tracking-wide text-white">
                  <BellRing className="h-3.5 w-3.5" />
                  <span>Đến lượt bạn — Giữ chỗ 24 giờ (OPEN-03)</span>
                </span>
                <span className="text-xs font-medium text-ulc-on-primary-soft">
                  Ưu tiên vị trí #1 trong hàng chờ
                </span>
              </div>

              <h2 className="text-xl font-bold leading-[28px] text-white sm:text-2xl">
                Phòng đã có 1 suất trống dành riêng cho bạn!
              </h2>
              <p className="max-w-2xl text-sm leading-[20px] text-ulc-on-primary-soft">
                Hệ thống đang giữ chỗ cho bạn trong vòng 24 giờ. Hãy bấm{' '}
                <strong className="text-white">Xác nhận vào phòng</strong> trước khi đồng hồ đếm về{' '}
                <code className="font-mono">00:00:00</code>, hoặc chọn{' '}
                <strong className="text-white">Từ chối suất giữ chỗ</strong> để nhường ngay cho sinh viên tiếp theo.
              </p>
            </div>

            <div className="flex shrink-0 flex-col gap-3 rounded-ulc-md border border-white/20 bg-white/10 p-4 backdrop-blur-sm sm:min-w-[290px]">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ulc-on-primary-soft">
                  <Timer className="h-4 w-4" />
                  <span>Thời gian giữ chỗ còn lại</span>
                </span>
              </div>

              <div
                aria-live="off"
                className="font-mono text-3xl font-bold tabular-nums tracking-wider text-white sm:text-[34px]"
              >
                {formatCountdown(userHoldRemainingMs)}
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={handleConfirmWaitlistSlot}
                  disabled={Boolean(busyAction) || groupLimit.isAtLimit}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-ulc-control bg-white px-4 py-2.5 text-sm font-bold text-ulc-primary transition-colors hover:bg-ulc-accent-soft disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {busyAction === 'confirm-slot' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <UserCheck className="h-4 w-4" />
                  )}
                  <span>Xác nhận vào phòng</span>
                </button>

                <button
                  type="button"
                  onClick={handleDeclineWaitlistSlot}
                  disabled={Boolean(busyAction)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-ulc-control border border-white/35 bg-transparent px-3.5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {busyAction === 'decline-slot' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <XCircle className="h-4 w-4" />
                  )}
                  <span>Từ chối suất giữ chỗ</span>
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
          <Clock className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="flex flex-col gap-1">
            <h2 className="text-sm font-bold leading-[20px]">
              Phòng học đang ở trạng thái Pending Approval (Chờ Admin duyệt)
            </h2>
            <p className="text-[13px] leading-[19px]">
              Phòng sẽ xuất hiện trong kết quả tìm kiếm và cho phép sinh viên tham gia sau khi nhà trường phê duyệt.
            </p>
          </div>
        </section>
      )}

      {/* Banner Phòng đã đủ sĩ số (Full mở qua link trực tiếp — OPEN-02) */}
      {isFullState && !membership.isMember && !waitlistInfo.isUserHoldingSlot && (
        <section
          role="status"
          className="flex flex-col justify-between gap-3 rounded-ulc-card border border-ulc-warning/35 bg-ulc-warning-bg p-5 text-ulc-warning dark:border-ulc-dark-warning/35 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <Hourglass className="mt-0.5 h-5 w-5 shrink-0" />
            <div className="flex flex-col gap-1">
              <h2 className="text-base font-bold leading-[22px]">
                Phòng đã đủ sĩ số — bạn có thể đăng ký vào Danh sách chờ (Waitlist)
              </h2>
              <p className="text-[13px] leading-[19px] opacity-90">
                Theo quy định OPEN-02 &amp; OPEN-03, phòng đầy được ẩn khỏi trang tìm kiếm chung nhưng vẫn mở được qua link trực tiếp. Hàng chờ nhận tối đa {MAX_WAITLIST_SIZE} người và giữ chỗ 24 giờ cho vị trí #1 khi có thành viên rời phòng.
              </p>
            </div>
          </div>

          <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-ulc-badge bg-white/75 px-3 py-1.5 text-xs font-bold text-ulc-warning dark:bg-black/25 dark:text-ulc-dark-warning sm:self-center">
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
          className="flex items-start gap-3 rounded-ulc-card border border-ulc-danger bg-ulc-danger-bg p-4 text-ulc-danger dark:border-ulc-dark-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="flex flex-col gap-1">
            <h2 className="text-sm font-bold leading-[20px]">
              Đã đạt giới hạn tham gia nhóm học ({groupLimit.joinedCount}/{groupLimit.maxGroups} nhóm — OPEN-04)
            </h2>
            <p className="text-[13px] leading-[19px]">
              Mỗi sinh viên chỉ được tham gia tối đa dưới 10 nhóm học cùng lúc. Nút tham gia phòng và đăng ký Danh sách chờ đang được tạm khóa cho đến khi bạn rời ít nhất 1 nhóm.
            </p>
          </div>
        </section>
      )}

      {/* Lỗi thao tác gần nhất */}
      {actionError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-ulc-control border border-ulc-danger bg-ulc-danger-bg px-4 py-3 text-sm text-ulc-danger dark:border-ulc-dark-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError('')}
            aria-label="Đóng lỗi"
            className="rounded-ulc-sm p-0.5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Bố cục chính 2 cột (Desktop: 8/12 trái - 4/12 phải) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Cột trái: Thông tin phòng, Danh sách thành viên, Danh sách chờ Waitlist */}
        <div className="flex flex-col gap-6 lg:col-span-8">
          {/* 1. Card Thông tin chi tiết & Mô tả mục tiêu học tập */}
          <section className="ulc-card flex flex-col gap-5 p-6">
            {/* Hàng badges */}
            <div className="flex flex-wrap items-center gap-2">
              {isPendingApproval ? (
                <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-warning-bg px-3 py-1.5 text-xs font-semibold text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                  <Clock className="h-3.5 w-3.5" />
                  <span>Pending Approval</span>
                </span>
              ) : isFullState ? (
                <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-danger-bg px-3 py-1.5 text-xs font-semibold text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger">
                  <Users className="h-3.5 w-3.5" />
                  <span>Đã đầy (Full)</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-success-bg px-3 py-1.5 text-xs font-semibold text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Đang hoạt động · Còn {room.openUnreservedSlots} chỗ</span>
                </span>
              )}

              <span
                className={
                  isPrivate
                    ? 'inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-warning-bg px-3 py-1.5 text-xs font-semibold text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning'
                    : 'inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-accent-soft px-3 py-1.5 text-xs font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
                }
              >
                {isPrivate ? (
                  <>
                    <Lock className="h-3.5 w-3.5" />
                    <span>Phòng riêng tư</span>
                  </>
                ) : (
                  <>
                    <Globe className="h-3.5 w-3.5" />
                    <span>Phòng công khai</span>
                  </>
                )}
              </span>

              {room.requireApproval && (
                <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-muted px-3 py-1.5 text-xs font-semibold text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
                  <ShieldCheck className="h-3.5 w-3.5 text-ulc-primary dark:text-ulc-dark-accent" />
                  <span>Cần duyệt thành viên</span>
                </span>
              )}

              {room.hasJoinCode && (
                <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-muted px-3 py-1.5 text-xs font-semibold text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
                  <KeyRound className="h-3.5 w-3.5 text-ulc-primary dark:text-ulc-dark-accent" />
                  <span>Hỗ trợ mã tham gia</span>
                </span>
              )}
            </div>

            {/* Mô tả & Mục tiêu học tập */}
            <div className="flex flex-col gap-2 rounded-ulc-md border border-ulc-border bg-ulc-accent-soft/60 p-4 dark:border-ulc-dark-border dark:bg-ulc-dark-accent-soft/55">
              <h2 className="text-sm font-bold uppercase tracking-wide text-ulc-primary dark:text-ulc-dark-accent">
                Mô tả &amp; Mục tiêu học tập
              </h2>
              <p className="text-sm leading-[22px] text-ulc-text dark:text-ulc-dark-text">
                {room.description}
              </p>
            </div>

            {/* Bảng thông số phòng */}
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-ulc-md border border-ulc-border bg-ulc-muted/60 p-3.5 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/70">
                <dt className="text-xs font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                  Môn học
                </dt>
                <dd className="mt-1 text-sm font-semibold text-ulc-text dark:text-ulc-dark-text">
                  {room.subject}
                </dd>
              </div>

              <div className="rounded-ulc-md border border-ulc-border bg-ulc-muted/60 p-3.5 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/70">
                <dt className="text-xs font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                  Khoa / Ngành
                </dt>
                <dd className="mt-1 text-sm font-semibold text-ulc-text dark:text-ulc-dark-text">
                  {room.faculty} · {room.major}
                </dd>
              </div>

              <div className="rounded-ulc-md border border-ulc-border bg-ulc-muted/60 p-3.5 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/70">
                <dt className="text-xs font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                  Trưởng nhóm
                </dt>
                <dd className="mt-1 text-sm font-semibold text-ulc-text dark:text-ulc-dark-text">
                  {room.leaderName}
                </dd>
              </div>

              <div className="rounded-ulc-md border border-ulc-border bg-ulc-muted/60 p-3.5 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/70">
                <dt className="text-xs font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                  Ngày thành lập
                </dt>
                <dd className="mt-1 text-sm font-semibold text-ulc-text dark:text-ulc-dark-text">
                  {formatDateTime(room.createdAt)}
                </dd>
              </div>
            </dl>

            {/* Thanh tiến độ sĩ số */}
            <div className="flex flex-col gap-2 border-t border-ulc-border pt-4 dark:border-ulc-dark-border">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-semibold text-ulc-text dark:text-ulc-dark-text">
                  Sĩ số phòng học
                </span>
                <span className="font-bold text-ulc-text dark:text-ulc-dark-text">
                  {room.currentMembers} / {room.maxMembers} thành viên
                  {room.holdingSlotsCount > 0 && (
                    <span className="ml-2 text-xs font-semibold text-ulc-primary dark:text-ulc-dark-accent">
                      (+{room.holdingSlotsCount} suất đang giữ 24h)
                    </span>
                  )}
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-ulc-muted dark:bg-ulc-dark-muted">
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
          </section>

          {/* 2. Khu vực Danh sách chờ (Waitlist — OPEN-02 & OPEN-03) */}
          {showWaitlistSection && (
            <section
              aria-label="Danh sách chờ phòng học"
              className="ulc-card flex flex-col gap-5 p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-xl font-bold leading-[28px] text-ulc-text dark:text-ulc-dark-text">
                      Danh sách chờ (Waitlist)
                    </h2>
                    <span
                      className={[
                        'inline-flex items-center rounded-ulc-badge px-3 py-1 text-xs font-bold',
                        waitlistInfo.isFull
                          ? 'bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger'
                          : 'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent',
                      ].join(' ')}
                    >
                      {waitlistInfo.count} / {waitlistInfo.maxSize} người chờ
                    </span>
                  </div>
                  <p className="text-[13px] leading-[19px] text-ulc-secondary dark:text-ulc-dark-secondary">
                    Xếp hàng theo thứ tự ưu tiên (tối đa {MAX_WAITLIST_SIZE} người). Khi có thành viên rời phòng, vị trí #1 được giữ chỗ độc quyền trong 24 giờ.
                  </p>
                </div>

                {waitlistInfo.isUserInWaitlist && (
                  <div className="inline-flex items-center gap-2 rounded-ulc-control border border-ulc-primary/30 bg-ulc-accent-soft px-3.5 py-2 text-xs font-bold text-ulc-primary dark:border-ulc-dark-accent/35 dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                    <Clock className="h-4 w-4" />
                    <span>
                      {waitlistInfo.isUserHoldingSlot
                        ? 'Vị trí của bạn: #1 (Đang giữ chỗ 24h)'
                        : `Vị trí của bạn: #${waitlistInfo.userPosition} / ${waitlistInfo.count}`}
                    </span>
                  </div>
                )}
              </div>

              {/* Danh sách thứ tự người đang chờ */}
              {waitlistInfo.entries.length === 0 ? (
                <div className="rounded-ulc-md border border-dashed border-ulc-border bg-ulc-muted/60 p-5 text-center dark:border-ulc-dark-border dark:bg-ulc-dark-muted/60">
                  <p className="text-sm font-medium text-ulc-text dark:text-ulc-dark-text">
                    Chưa có sinh viên nào trong danh sách chờ (0/{MAX_WAITLIST_SIZE}).
                  </p>
                  <p className="mt-1 text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
                    Đăng ký ngay để trở thành vị trí #1 nhận suất giữ chỗ 24 giờ khi phòng có người rời đi.
                  </p>
                </div>
              ) : (
                <ol className="flex flex-col gap-2.5">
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
                          'flex flex-col justify-between gap-3 rounded-ulc-md border p-3.5 transition-colors sm:flex-row sm:items-center',
                          isHolding
                            ? 'border-ulc-primary bg-ulc-accent-soft/80 dark:border-ulc-dark-accent dark:bg-ulc-dark-accent-soft/75'
                            : isMe
                              ? 'border-ulc-primary/40 bg-ulc-muted dark:border-ulc-dark-accent/40 dark:bg-ulc-dark-muted'
                              : 'border-ulc-border bg-ulc-surface dark:border-ulc-dark-border dark:bg-ulc-dark-surface',
                        ].join(' ')}
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={[
                              'flex h-8 w-8 shrink-0 items-center justify-center rounded-ulc-sm text-xs font-bold',
                              position === 1
                                ? 'bg-ulc-primary text-white dark:bg-ulc-dark-accent dark:text-ulc-dark-bg'
                                : 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
                            ].join(' ')}
                          >
                            #{position}
                          </span>

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-sm font-semibold text-ulc-text dark:text-ulc-dark-text">
                                {entry.fullName}
                              </span>
                              {isMe && (
                                <span className="rounded-ulc-badge bg-ulc-primary px-2 py-0.5 text-[11px] font-bold text-white dark:bg-ulc-dark-accent dark:text-ulc-dark-bg">
                                  Bạn
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
                              MSSV: {entry.studentId} · Đăng ký lúc{' '}
                              {formatDateTime(entry.joinedAt)}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          {isHolding ? (
                            <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-primary px-3 py-1 text-xs font-bold tabular-nums text-white dark:bg-ulc-dark-accent dark:text-ulc-dark-bg">
                              <Timer className="h-3.5 w-3.5" />
                              <span>
                                Giữ chỗ 24h · {formatCountdown(entryRemainingMs)}
                              </span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-muted px-3 py-1 text-xs font-semibold text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
                              <Clock className="h-3.5 w-3.5" />
                              <span>Đang chờ lượt</span>
                            </span>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ol>
              )}

              {/* Thanh nút hành động của Danh sách chờ */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ulc-border pt-4 dark:border-ulc-dark-border">
                <div className="flex flex-wrap items-center gap-2.5">
                  {!membership.isMember && !waitlistInfo.isUserInWaitlist && (
                    <button
                      type="button"
                      onClick={handleJoinWaitlist}
                      disabled={isWaitlistJoinDisabled}
                      className="ulc-btn-primary"
                    >
                      {busyAction === 'join-waitlist' ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <UserPlus className="h-4 w-4" />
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
                        className="inline-flex items-center justify-center gap-2 rounded-ulc-control border border-ulc-danger bg-ulc-danger-bg px-4 py-2.5 text-sm font-semibold text-ulc-danger transition-colors hover:bg-[#F9D9DF] disabled:cursor-not-allowed disabled:opacity-60 dark:border-ulc-dark-danger/60 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger dark:hover:bg-[#522B3A]"
                      >
                        {busyAction === 'leave-waitlist' ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <XCircle className="h-4 w-4" />
                        )}
                        <span>Hủy chờ</span>
                      </button>
                    )}

                  {waitlistInfo.isUserHoldingSlot && (
                    <>
                      <button
                        type="button"
                        onClick={handleConfirmWaitlistSlot}
                        disabled={Boolean(busyAction) || groupLimit.isAtLimit}
                        className="ulc-btn-primary"
                      >
                        {busyAction === 'confirm-slot' ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <UserCheck className="h-4 w-4" />
                        )}
                        <span>Xác nhận vào phòng</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDeclineWaitlistSlot}
                        disabled={Boolean(busyAction)}
                        className="inline-flex items-center justify-center gap-2 rounded-ulc-control border border-ulc-danger bg-ulc-danger-bg px-4 py-2.5 text-sm font-semibold text-ulc-danger transition-colors hover:bg-[#F9D9DF] disabled:cursor-not-allowed disabled:opacity-60 dark:border-ulc-dark-danger/60 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger dark:hover:bg-[#522B3A]"
                      >
                        {busyAction === 'decline-slot' ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <XCircle className="h-4 w-4" />
                        )}
                        <span>Từ chối suất giữ chỗ</span>
                      </button>
                    </>
                  )}
                </div>

                {waitlistDisableReason && !waitlistInfo.isUserInWaitlist && (
                  <p className="text-xs font-medium text-ulc-danger dark:text-ulc-dark-danger">
                    {waitlistDisableReason}
                  </p>
                )}
              </div>
            </section>
          )}

          {/* 3. Danh sách thành viên hiện tại */}
          <section
            aria-label="Danh sách thành viên hiện tại"
            className="ulc-card flex flex-col gap-4 p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h2 className="text-xl font-bold leading-[28px] text-ulc-text dark:text-ulc-dark-text">
                  Thành viên hiện tại
                </h2>
                <span className="rounded-ulc-badge bg-ulc-muted px-2.5 py-1 text-xs font-bold text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
                  {room.currentMembers} / {room.maxMembers}
                </span>
              </div>
              <span className="text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
                Danh sách sinh viên đang hoạt động trong phòng
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(room.members || []).map((member) => {
                const isMe = member.id === currentUser.id
                const isLeader = member.role.includes('Trưởng nhóm')
                return (
                  <div
                    key={member.id}
                    className={[
                      'flex items-center justify-between gap-3 rounded-ulc-md border p-3.5',
                      isMe
                        ? 'border-ulc-primary/45 bg-ulc-accent-soft/60 dark:border-ulc-dark-accent/45 dark:bg-ulc-dark-accent-soft/50'
                        : 'border-ulc-border bg-ulc-surface dark:border-ulc-dark-border dark:bg-ulc-dark-surface',
                    ].join(' ')}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={[
                          'flex h-10 w-10 shrink-0 items-center justify-center rounded-ulc-logo text-xs font-bold',
                          isLeader
                            ? 'bg-ulc-primary text-white'
                            : 'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent',
                        ].join(' ')}
                      >
                        {getInitials(member.fullName)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-ulc-text dark:text-ulc-dark-text">
                            {member.fullName}
                          </span>
                          {isMe && (
                            <span className="rounded-ulc-badge bg-ulc-primary px-2 py-0.5 text-[10px] font-bold text-white dark:bg-ulc-dark-accent dark:text-ulc-dark-bg">
                              Bạn
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
                          MSSV: {member.studentId}
                        </p>
                      </div>
                    </div>

                    <span
                      className={[
                        'shrink-0 rounded-ulc-badge px-2.5 py-1 text-[11px] font-semibold',
                        isLeader
                          ? 'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
                          : 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
                      ].join(' ')}
                    >
                      {member.role}
                    </span>
                  </div>
                )
              })}
            </div>
          </section>
        </div>

        {/* Cột phải: Thao tác Tham gia / Rời phòng / Link trực tiếp & Khu vực mô phỏng kiểm thử */}
        <aside className="flex flex-col gap-5 lg:col-span-4">
          {/* Card Thao tác phòng học */}
          <section className="ulc-card flex flex-col gap-4 p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold leading-[24px] text-ulc-text dark:text-ulc-dark-text">
                Tham gia phòng học
              </h2>
              <span
                className={[
                  'rounded-ulc-badge px-2.5 py-1 text-xs font-bold',
                  groupLimit.isAtLimit
                    ? 'bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger'
                    : 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
                ].join(' ')}
              >
                Nhóm của bạn: {groupLimit.joinedCount}/{groupLimit.maxGroups}
              </span>
            </div>

            <div className="h-px w-full bg-ulc-border dark:bg-ulc-dark-border" />

            {/* Trường hợp 1: Phòng đang chờ Admin duyệt */}
            {isPendingApproval && (
              <div className="flex flex-col gap-2 rounded-ulc-md bg-ulc-muted p-4 text-sm text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
                <p className="font-semibold text-ulc-text dark:text-ulc-dark-text">
                  Chưa mở đăng ký tham gia
                </p>
                <p className="text-xs leading-[18px]">
                  Phòng này đang chờ Admin duyệt. Bạn có thể sao chép link để theo dõi trạng thái phê duyệt.
                </p>
              </div>
            )}

            {/* Trường hợp 2: Người dùng đã là thành viên */}
            {!isPendingApproval && membership.isMember && (
              <div className="flex flex-col gap-3">
                <div className="flex items-start gap-2.5 rounded-ulc-md border border-ulc-success/30 bg-ulc-success-bg p-3.5 text-ulc-success dark:border-ulc-dark-success/30 dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-bold">
                      Bạn đang là thành viên phòng này
                    </span>
                    <span className="text-xs opacity-90">
                      Nếu rời phòng khi có người trong hàng chờ, suất trống sẽ tự động giữ chỗ 24h cho vị trí #1.
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleLeaveRoom}
                  disabled={Boolean(busyAction)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-ulc-control border border-ulc-danger bg-ulc-danger-bg px-4 py-3 text-sm font-semibold text-ulc-danger transition-colors hover:bg-[#F9D9DF] disabled:cursor-not-allowed disabled:opacity-60 dark:border-ulc-dark-danger/60 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger dark:hover:bg-[#522B3A]"
                >
                  {busyAction === 'leave-room' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <LogOut className="h-4 w-4" />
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
                  <div className="flex items-start gap-2.5 rounded-ulc-md border border-ulc-warning/35 bg-ulc-warning-bg p-3.5 text-ulc-warning dark:border-ulc-dark-warning/35 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                    <Clock className="mt-0.5 h-5 w-5 shrink-0" />
                    <div className="flex flex-col gap-0.5">
                      <span className="text-sm font-bold">
                        Đang chờ Trưởng nhóm duyệt
                      </span>
                      <span className="text-xs opacity-90">
                        Yêu cầu gửi lúc{' '}
                        {formatDateTime(membership.pendingRequest?.requestedAt)}.
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleCancelJoinRequest}
                    disabled={Boolean(busyAction)}
                    className="ulc-btn-secondary w-full"
                  >
                    {busyAction === 'cancel-request' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <XCircle className="h-4 w-4" />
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
                  <div className="rounded-ulc-md bg-ulc-muted p-3.5 text-xs leading-[18px] text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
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
                        <div className="grid grid-cols-2 gap-1.5 rounded-ulc-control border border-ulc-border bg-ulc-muted p-1 dark:border-ulc-dark-border dark:bg-ulc-dark-muted">
                          <button
                            type="button"
                            onClick={() => setPrivateJoinTab('code')}
                            className={[
                              'rounded-ulc-sm px-2.5 py-1.5 text-xs font-semibold transition-colors',
                              privateJoinTab === 'code'
                                ? 'bg-ulc-surface text-ulc-primary shadow-sm dark:bg-ulc-dark-surface dark:text-ulc-dark-accent'
                                : 'text-ulc-secondary hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:text-ulc-dark-text',
                            ].join(' ')}
                          >
                            Nhập Join Code
                          </button>
                          <button
                            type="button"
                            onClick={() => setPrivateJoinTab('request')}
                            className={[
                              'rounded-ulc-sm px-2.5 py-1.5 text-xs font-semibold transition-colors',
                              privateJoinTab === 'request'
                                ? 'bg-ulc-surface text-ulc-primary shadow-sm dark:bg-ulc-dark-surface dark:text-ulc-dark-accent'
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
                            <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ulc-secondary dark:text-ulc-dark-secondary" />
                            <input
                              id="detail-join-code"
                              type="text"
                              value={joinCodeInput}
                              onChange={(event) =>
                                setJoinCodeInput(event.target.value)
                              }
                              placeholder="Nhập mã mời (VD: CNPM2026)"
                              disabled={Boolean(busyAction) || groupLimit.isAtLimit}
                              className="ulc-input pl-10 uppercase"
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
                            className="ulc-input resize-none"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={Boolean(busyAction) || groupLimit.isAtLimit}
                    className="ulc-btn-primary w-full"
                  >
                    {busyAction === 'join-room' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : isPrivate && privateJoinTab === 'request' ? (
                      <Send className="h-4 w-4" />
                    ) : (
                      <LogIn className="h-4 w-4" />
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
                <div className="rounded-ulc-md bg-ulc-muted p-3.5 text-xs leading-[18px] text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
                  Phòng đã đạt{' '}
                  <strong className="text-ulc-text dark:text-ulc-dark-text">
                    {room.currentMembers}/{room.maxMembers} thành viên
                  </strong>
                  {room.holdingSlotsCount > 0
                    ? ` (đang giữ chỗ 24h cho ${room.holdingSlotsCount} suất hàng chờ).`
                    : '.'}{' '}
                  Danh sách chờ hiện có{' '}
                  <strong className="text-ulc-text dark:text-ulc-dark-text">
                    {waitlistInfo.count}/{waitlistInfo.maxSize} người
                  </strong>
                  .
                </div>

                {waitlistInfo.isUserHoldingSlot ? (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between rounded-ulc-md border border-ulc-primary/35 bg-ulc-accent-soft px-3.5 py-2.5 dark:border-ulc-dark-accent/35 dark:bg-ulc-dark-accent-soft">
                      <span className="text-xs font-semibold text-ulc-primary dark:text-ulc-dark-accent">
                        Giữ chỗ 24h còn lại
                      </span>
                      <span className="font-mono text-sm font-bold tabular-nums text-ulc-primary dark:text-ulc-dark-accent">
                        {formatCountdown(userHoldRemainingMs)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={handleConfirmWaitlistSlot}
                      disabled={Boolean(busyAction) || groupLimit.isAtLimit}
                      className="ulc-btn-primary w-full"
                    >
                      <UserCheck className="h-4 w-4" />
                      <span>Xác nhận vào phòng</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDeclineWaitlistSlot}
                      disabled={Boolean(busyAction)}
                      className="ulc-btn-secondary w-full"
                    >
                      <XCircle className="h-4 w-4" />
                      <span>Từ chối suất giữ chỗ</span>
                    </button>
                  </div>
                ) : waitlistInfo.isUserInWaitlist ? (
                  <div className="flex flex-col gap-2.5">
                    <div className="rounded-ulc-md border border-ulc-primary/30 bg-ulc-accent-soft p-3 text-xs font-semibold text-ulc-primary dark:border-ulc-dark-accent/35 dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                      Bạn đang xếp hàng ở vị trí #{waitlistInfo.userPosition} /{' '}
                      {waitlistInfo.count}. Hệ thống sẽ giữ chỗ 24h ngay khi tới lượt bạn.
                    </div>
                    <button
                      type="button"
                      onClick={handleLeaveWaitlist}
                      disabled={Boolean(busyAction)}
                      className="ulc-btn-secondary w-full"
                    >
                      <XCircle className="h-4 w-4" />
                      <span>Hủy chờ</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleJoinWaitlist}
                    disabled={isWaitlistJoinDisabled}
                    className="ulc-btn-primary w-full"
                  >
                    {busyAction === 'join-waitlist' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <UserPlus className="h-4 w-4" />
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
            <div className="flex flex-col gap-2 border-t border-ulc-border pt-4 dark:border-ulc-dark-border">
              <span className="text-xs font-semibold text-ulc-secondary dark:text-ulc-dark-secondary">
                Link trực tiếp vào phòng (OPEN-02)
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={directRoomUrl}
                  aria-label="Link trực tiếp phòng học"
                  className="ulc-input py-2 text-xs font-mono text-ulc-secondary dark:text-ulc-dark-secondary"
                  onFocus={(event) => event.target.select()}
                />
                <button
                  type="button"
                  onClick={handleCopyDirectLink}
                  aria-label="Sao chép link trực tiếp"
                  className="ulc-btn-secondary shrink-0 px-3 py-2"
                >
                  {copiedLink ? (
                    <Check className="h-4 w-4 text-ulc-success dark:text-ulc-dark-success" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          </section>

          {/* Card Công cụ mô phỏng kiểm thử Mock (OPEN-03 & OPEN-04) cho Reviewer */}
          {!isPendingApproval && (
            <section
              aria-label="Công cụ mô phỏng kiểm thử"
              className="flex flex-col gap-3.5 rounded-ulc-card border border-dashed border-ulc-border bg-ulc-muted p-5 dark:border-ulc-dark-border dark:bg-ulc-dark-muted"
            >
              <div className="flex items-center gap-2">
                <FlaskConical className="h-4 w-4 text-ulc-primary dark:text-ulc-dark-accent" />
                <h3 className="text-sm font-bold text-ulc-text dark:text-ulc-dark-text">
                  Bảng mô phỏng kiểm thử (Chế độ Mock)
                </h3>
              </div>
              <p className="text-xs leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
                Hỗ trợ Reviewer kiểm tra nhanh các luồng OPEN-03 (giữ chỗ 24h), Waitlist đầy 5/5 và giới hạn nhóm OPEN-04 trước khi ghép API thật của TV-05.
              </p>

              {/* Công tắc OPEN-04: Giả lập đạt giới hạn 10/10 nhóm */}
              <div className="flex items-center justify-between gap-3 rounded-ulc-md border border-ulc-border bg-ulc-surface p-3 dark:border-ulc-dark-border dark:bg-ulc-dark-surface">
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
                    'relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-ulc-primary/35',
                    groupLimit.simulateGroupLimitReached
                      ? 'bg-ulc-danger dark:bg-ulc-dark-danger'
                      : 'bg-ulc-border dark:bg-ulc-dark-border',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200',
                      groupLimit.simulateGroupLimitReached
                        ? 'translate-x-5'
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
                  className="ulc-btn-secondary w-full py-2.5 text-xs"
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
                      className="ulc-btn-primary w-full py-2.5 text-xs"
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
                    className="ulc-btn-secondary w-full py-2.5 text-xs"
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
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-ulc-control border border-ulc-border bg-ulc-surface px-3 py-2 text-xs font-semibold text-ulc-secondary transition-colors hover:text-ulc-text disabled:cursor-not-allowed disabled:opacity-60 dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-secondary dark:hover:text-ulc-dark-text"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Đặt lại dữ liệu mẫu phòng này</span>
                </button>
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  )
}
