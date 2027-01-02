import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArrowLeft,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  FlaskConical,
  Hourglass,
  Link2,
  Loader2,
  Lock,
  MessageCircle,
  RotateCcw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Timer,
  UserCheck,
  UserMinus,
  Users,
  X,
  XCircle,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom'
import GroupChatTab from '../components/GroupChatTab'
import ReportButton, { ReportModal } from '../components/ReportModal'
import RoomDocumentsTab from '../components/RoomDocumentsTab'
import LeaveRoomModal from '../components/room/LeaveRoomModal'
import RoomActionSidebar from '../components/room/RoomActionSidebar'
import JoinRequestsPanel from '../components/room/JoinRequestsPanel'
import RoomHeaderCard from '../components/room/RoomHeaderCard'
import RoomMemberList from '../components/room/RoomMemberList'
import RoomSettingsModal from '../components/room/RoomSettingsModal'
import WaitlistPanel from '../components/room/WaitlistPanel'
import {
  BLOCKED_ROOM_STATUS_META,
  OUTLINE_NEUTRAL_BTN_CLASS,
  copyTextToClipboard,
  formatCountdown,
} from '../components/room/roomUtils'
import { revokeMemberDocumentAccess } from '../services/documentApi'
import { fetchGroupMessages } from '../services/groupChatApi'
import {
  GROUP_ROLES,
  removeMember as removeGroupMember,
  transferLeadership,
  updateMemberRole,
} from '../services/groupMemberApi'
import {
  MAX_WAITLIST_SIZE,
  ROOM_PRIVACY,
  ROOM_STATUS,
  USE_MOCK_API,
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
  updateRoomSettings,
} from '../services/roomApi'

const MAX_EXPIRED_REFRESH_ATTEMPTS = 2
const EXPIRED_REFRESH_COOLDOWN_MS = 5000

export default function RoomDetailPage() {
  const { roomId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const [detail, setDetail] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [busyAction, setBusyAction] = useState('')
  const [forceWaitlistMode, setForceWaitlistMode] = useState(false)

  // Mã mời khi tham gia phòng Riêng tư còn chỗ hoặc đăng ký Waitlist phòng Riêng tư đã đầy
  const [joinInviteCode, setJoinInviteCode] = useState('')
  const [joinInviteError, setJoinInviteError] = useState('')
  const [waitlistInviteCode, setWaitlistInviteCode] = useState('')
  const [waitlistInviteError, setWaitlistInviteError] = useState('')
  const [actionError, setActionError] = useState('')

  // Modal xác nhận rời phòng, cài đặt phòng (Leader) & báo cáo thành viên
  const [showLeaveModal, setShowLeaveModal] = useState(false)
  const [showSettingsModal, setShowSettingsModal] = useState(false)
  const [settingsError, setSettingsError] = useState('')
  const [reportingMember, setReportingMember] = useState(null)
  const [busyMemberId, setBusyMemberId] = useState(null)

  // Đồng bộ tab giữa Tổng quan/Thành viên (T-16), Tài liệu (T-26) và Chat nhóm (T-28)
  const tabParam = searchParams.get('tab')
  const requestedTab = ['documents', 'chat'].includes(tabParam)
    ? tabParam
    : 'overview'
  const [documentsCount, setDocumentsCount] = useState(null)
  const [unreadChatCount, setUnreadChatCount] = useState(0)

  const markChatSeen = useCallback(() => {
    if (!roomId) return
    try {
      window.localStorage.setItem(
        `studyconnect_chat_seen_${roomId}`,
        new Date().toISOString(),
      )
    } catch {
      // ignore storage errors
    }
    setUnreadChatCount(0)
  }, [roomId])

  const handleTabChange = useCallback(
    (nextTab) => {
      const nextParams = new URLSearchParams(searchParams)
      if (nextTab !== 'overview') {
        nextParams.set('tab', nextTab)
      } else {
        nextParams.delete('tab')
      }
      setSearchParams(nextParams, { replace: true })
    },
    [searchParams, setSearchParams],
  )

  // Thông báo Toast & trạng thái copy link
  const [toast, setToast] = useState(null)
  const [copiedLink, setCopiedLink] = useState(false)
  const toastTimerRef = useRef(null)
  const copyLinkTimerRef = useRef(null)

  // Khóa giới hạn tải lại khi suất giữ chỗ 24h vừa hết hạn (tránh spam API mỗi giây do lệch đồng hồ)
  const expiredRefreshKeyRef = useRef('')
  const expiredRefreshStateRef = useRef({
    attempts: 0,
    lastTriggeredAt: 0,
    inFlight: false,
  })

  // Đồng hồ thời gian thực phục vụ đếm ngược 24:00:00 (OPEN-02)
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
      if (copyLinkTimerRef.current) {
        window.clearTimeout(copyLinkTimerRef.current)
      }
    }
  }, [])

  // Đếm số tin nhắn mới khi đang ở tab khác để hiện badge trên nút "Chat nhóm"
  useEffect(() => {
    if (!detail?.isAuthenticated || !detail?.membership?.isMember || !roomId) {
      return undefined
    }
    if (detail?.room?.status === ROOM_STATUS.PENDING_APPROVAL) {
      return undefined
    }
    if (requestedTab === 'chat') {
      return undefined
    }

    let cancelled = false
    const checkUnread = async () => {
      try {
        const data = await fetchGroupMessages(roomId)
        if (cancelled) return
        const list = Array.isArray(data)
          ? data
          : (data?.messages ?? data?.items ?? [])
        let lastSeenMs = 0
        try {
          const raw = window.localStorage.getItem(
            `studyconnect_chat_seen_${roomId}`,
          )
          lastSeenMs = raw ? new Date(raw).getTime() || 0 : 0
        } catch {
          lastSeenMs = 0
        }
        const myId = String(detail?.currentUser?.id ?? '')
        const count = list.filter((m) => {
          const deleted = Boolean(
            m?.isDeleted ?? m?.is_deleted ?? m?.deletedAt ?? m?.deleted_at,
          )
          if (deleted) return false
          const senderId = String(
            m?.senderId ?? m?.sender_id ?? m?.userId ?? '',
          )
          if (myId && senderId === myId) return false
          const msgMs = new Date(m?.createdAt ?? m?.created_at).getTime() || 0
          return msgMs > lastSeenMs
        }).length
        setUnreadChatCount(count)
      } catch {
        // ignore background count errors
      }
    }

    void checkUnread()
    const timer = window.setInterval(() => void checkUnread(), 10000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [detail?.isAuthenticated, detail?.membership?.isMember, detail?.room?.status, roomId, requestedTab, detail?.currentUser?.id])

  // Chặn thao tác khi chưa đăng nhập (NFR-SEC-02) và điều hướng sang /login kèm đường dẫn quay lại
  const redirectToLogin = useCallback(() => {
    const returnPath = `/rooms/${roomId}${location.search || ''}`
    navigate(`/login?redirect=${encodeURIComponent(returnPath)}`, {
      state: { from: returnPath, redirectTo: returnPath },
    })
  }, [navigate, roomId, location.search])

  const applyLoadFailure = useCallback((response) => {
    const code = response?.code || ''
    const status = response?.status || 0

    if (status === 403 || code === 'GROUP_NOT_ACCESSIBLE') {
      setLoadError({
        type: 'inaccessible',
        code,
        message:
          response?.message ||
          'Phòng học chưa được phê duyệt hoặc đã bị khóa / lưu trữ.',
      })
      return
    }

    if (status === 404 || code === 'GROUP_NOT_FOUND') {
      setLoadError({
        type: 'not_found',
        code,
        message:
          response?.message ||
          'Không tìm thấy phòng học theo đường dẫn này.',
      })
      return
    }

    setLoadError({
      type: 'error',
      code,
      message:
        response?.message ||
        'Không thể tải chi tiết phòng học. Vui lòng thử lại.',
    })
  }, [])

  const loadRoomDetail = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setIsLoading(true)
        setForceWaitlistMode(false)
      }
      setLoadError(null)
      try {
        const response = await getRoomById(roomId)
        if (response?.success && response?.data) {
          setDetail(response.data)
        } else {
          setDetail(null)
          applyLoadFailure(response)
        }
      } catch {
        setDetail(null)
        applyLoadFailure(null)
      } finally {
        if (!silent) {
          setIsLoading(false)
        }
      }
    },
    [roomId, applyLoadFailure],
  )

  useEffect(() => {
    let isCancelled = false

    const fetchInitial = async () => {
      setIsLoading(true)
      setLoadError(null)
      setActionError('')
      setDocumentsCount(null)
      setJoinInviteError('')
      setWaitlistInviteError('')
      setForceWaitlistMode(false)
      try {
        const response = await getRoomById(roomId)
        if (isCancelled) return
        if (response?.success && response?.data) {
          setDetail(response.data)
        } else {
          setDetail(null)
          applyLoadFailure(response)
        }
      } catch {
        if (!isCancelled) {
          setDetail(null)
          applyLoadFailure(null)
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
  }, [roomId, applyLoadFailure])

  const hasAnyHoldingSlot = useMemo(() => {
    if (detail?.waitlistInfo?.isUserHoldingSlot) return true
    const entries = detail?.waitlistInfo?.entries || []
    return entries.some((entry) => entry.status === WAITLIST_STATUS.HOLDING)
  }, [detail])

  const expirySignature = useMemo(() => {
    const expiries = []
    if (
      detail?.waitlistInfo?.isUserHoldingSlot &&
      detail?.waitlistInfo?.holdExpiresAt
    ) {
      expiries.push(String(detail.waitlistInfo.holdExpiresAt))
    }
    const entries = detail?.waitlistInfo?.entries || []
    entries.forEach((entry) => {
      if (entry.status === WAITLIST_STATUS.HOLDING && entry.holdExpiresAt) {
        expiries.push(String(entry.holdExpiresAt))
      }
    })
    return Array.from(new Set(expiries)).sort().join('|')
  }, [detail])

  useEffect(() => {
    expiredRefreshKeyRef.current = ''
    expiredRefreshStateRef.current = {
      attempts: 0,
      lastTriggeredAt: 0,
      inFlight: false,
    }
  }, [roomId, expirySignature])

  useEffect(() => {
    if (!hasAnyHoldingSlot) return undefined

    const expiryList = expirySignature
      ? expirySignature.split('|').filter(Boolean)
      : []

    const intervalId = window.setInterval(() => {
      const current = Date.now()
      setNowMs(current)

      if (expiryList.length === 0) return

      const expiredValues = expiryList.filter((iso) => {
        const ts = new Date(iso).getTime()
        return !Number.isNaN(ts) && ts <= current
      })

      if (expiredValues.length === 0) return

      const expiredKey = `${roomId}::${expiredValues.join('|')}`
      if (expiredRefreshKeyRef.current !== expiredKey) {
        expiredRefreshKeyRef.current = expiredKey
        expiredRefreshStateRef.current = {
          attempts: 0,
          lastTriggeredAt: 0,
          inFlight: false,
        }
      }

      const refreshState = expiredRefreshStateRef.current
      if (refreshState.inFlight) return
      if (refreshState.attempts >= MAX_EXPIRED_REFRESH_ATTEMPTS) return
      if (
        refreshState.lastTriggeredAt > 0 &&
        current - refreshState.lastTriggeredAt < EXPIRED_REFRESH_COOLDOWN_MS
      ) {
        return
      }

      refreshState.attempts += 1
      refreshState.lastTriggeredAt = current
      refreshState.inFlight = true

      Promise.resolve(loadRoomDetail({ silent: true })).finally(() => {
        if (expiredRefreshKeyRef.current === expiredKey) {
          expiredRefreshStateRef.current.inFlight = false
        }
      })
    }, 1000)

    return () => window.clearInterval(intervalId)
  }, [hasAnyHoldingSlot, roomId, expirySignature, loadRoomDetail])

  const handleCopyRoomCode = async () => {
    const code = detail?.room?.id || roomId || ''
    try {
      await copyTextToClipboard(code)
      setCopiedLink(true)
      showToast('success', 'Đã sao chép mã phòng vào bộ nhớ tạm.')
      if (copyLinkTimerRef.current) {
        window.clearTimeout(copyLinkTimerRef.current)
      }
      copyLinkTimerRef.current = window.setTimeout(() => {
        setCopiedLink(false)
        copyLinkTimerRef.current = null
      }, 2200)
    } catch {
      showToast(
        'error',
        'Không thể sao chép mã phòng. Vui lòng chép thủ công.',
      )
    }
  }

  const runAction = async (actionKey, fn) => {
    setBusyAction(actionKey)
    setActionError('')
    try {
      const response = await fn()
      if (response?.requiresAuth || response?.status === 401) {
        showToast(
          'warning',
          response?.message || 'Vui lòng đăng nhập để tiếp tục thao tác.',
        )
        redirectToLogin()
        return response
      }

      if (response?.success) {
        setForceWaitlistMode(false)
        if (response.data) {
          setDetail(response.data)
        }
        setNowMs(Date.now())
        if (response.message) {
          showToast('success', response.message)
        }
        return response
      }

      // Tự đồng bộ lại state phòng khi server trả mã lỗi trạng thái đã thay đổi (phòng vừa đầy / giữ chỗ 24h)
      if (response?.data) {
        setDetail(response.data)
        setNowMs(Date.now())
      }
      if (response?.forceWaitlistMode) {
        setForceWaitlistMode(true)
      } else if (response?.code === 'GROUP_NOT_FULL') {
        setForceWaitlistMode(false)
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

  const handleJoinRoom = async () => {
    const room = detail?.room
    if (!room) return

    if (!detail.isAuthenticated) {
      redirectToLogin()
      return
    }

    const isPrivate = room.privacy === ROOM_PRIVACY.PRIVATE
    const cleanedCode = joinInviteCode.trim()
    if (isPrivate && !cleanedCode) {
      setJoinInviteError(
        'Vui lòng nhập mật khẩu phòng riêng tư do Trưởng nhóm cung cấp.',
      )
      return
    }

    setJoinInviteError('')
    const result = await runAction('join-room', () =>
      joinRoom(roomId, {
        inviteCode: isPrivate ? cleanedCode : undefined,
        requireApproval: room.requireApproval,
      }),
    )

    if (result?.success) {
      setJoinInviteCode('')
      setJoinInviteError('')
    } else if (result?.code === 'INVALID_INVITE_CODE') {
      setJoinInviteError(
        result.message ||
          'Mật khẩu phòng riêng tư không chính xác. Vui lòng kiểm tra lại.',
      )
    } else if (
      result?.forceWaitlistMode &&
      isPrivate &&
      cleanedCode &&
      !waitlistInviteCode
    ) {
      setWaitlistInviteCode(cleanedCode)
    }
  }

  const handleLeaveRoom = async (successorId = null) => {
    const currentRoomName = detail?.room?.name || ''
    const leavingUserId = detail?.currentUser?.id
    const result = await runAction('leave-room', () =>
      leaveRoom(roomId, successorId ? { successorId } : {}),
    )
    if (result?.success) {
      // [OPEN-05 / FR-FILE-07] Chỉ dọn state mock cục bộ khi VITE_USE_MOCK_API === 'true';
      // ở chế độ API thật, Backend tự thu hồi quyền tải trong POST /leave.
      if (USE_MOCK_API) {
        revokeMemberDocumentAccess(roomId, leavingUserId)
      }
      setDocumentsCount(null)
      setShowLeaveModal(false)
      if (result.archivedAfterLeave) {
        setDetail(null)
        setLoadError({
          type: 'blocked_status',
          roomStatus: ROOM_STATUS.ARCHIVED,
          roomName: currentRoomName,
          message: result.message,
        })
      }
    }
  }

  const handleSaveRoomSettings = async (payload) => {
    setSettingsError('')
    const result = await runAction('update-settings', () =>
      updateRoomSettings(roomId, payload),
    )
    if (result?.success) {
      setShowSettingsModal(false)
    } else if (result?.message) {
      setSettingsError(result.message)
    }
  }

  const handleCancelJoinRequest = () =>
    runAction('cancel-request', () => cancelJoinRequest(roomId))

  const handleJoinWaitlist = async () => {
    const room = detail?.room
    if (!room) return

    if (!detail.isAuthenticated) {
      redirectToLogin()
      return
    }

    const isPrivate = room.privacy === ROOM_PRIVACY.PRIVATE
    const cleanedCode = waitlistInviteCode.trim()
    if (isPrivate && !cleanedCode) {
      setWaitlistInviteError(
        'Vui lòng nhập mật khẩu phòng riêng tư để đăng ký Danh sách chờ.',
      )
      return
    }

    setWaitlistInviteError('')
    const result = await runAction('join-waitlist', () =>
      joinWaitlist(roomId, isPrivate ? { inviteCode: cleanedCode } : {}),
    )

    if (result?.success) {
      setWaitlistInviteCode('')
      setWaitlistInviteError('')
    } else if (result?.code === 'INVALID_INVITE_CODE') {
      setWaitlistInviteError(
        result.message ||
          'Mật khẩu phòng riêng tư không chính xác. Vui lòng kiểm tra lại.',
      )
    }
  }

  const handleLeaveWaitlist = () =>
    runAction('leave-waitlist', () => leaveWaitlist(roomId))

  const handleConfirmWaitlistSlot = () =>
    runAction('confirm-slot', () => confirmWaitlistSlot(roomId))

  const handleDeclineWaitlistSlot = () =>
    runAction('decline-slot', () => declineWaitlistSlot(roomId))

  // Công cụ mô phỏng chỉ dùng khi VITE_USE_MOCK_API === 'true'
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
            ? 'Đã bật chế độ mô phỏng đạt giới hạn 10/10 nhóm (BR-03 / AC-03).'
            : 'Đã tắt mô phỏng giới hạn nhóm — trở về số nhóm thực tế.',
        )
      }
    } finally {
      setBusyAction('')
    }
  }

  const handleSimulateFillWaitlist = () =>
    runAction('fill-waitlist', () => simulateFillWaitlist(roomId))

  const handleToggleViceLeader = async (member) => {
    const isCurrentlyVice =
      member.groupRole === GROUP_ROLES.VICE_LEADER ||
      (member.role || '').includes('Phó nhóm')
    const nextRole = isCurrentlyVice
      ? GROUP_ROLES.MEMBER
      : GROUP_ROLES.VICE_LEADER

    setBusyMemberId(member.id)
    try {
      await updateMemberRole({ groupId: roomId, userId: member.id, role: nextRole })
      showToast(
        'success',
        nextRole === GROUP_ROLES.VICE_LEADER
          ? `Đã phong ${member.fullName} làm Phó nhóm.`
          : `Đã gỡ quyền Phó nhóm của ${member.fullName}.`,
      )
      await loadRoomDetail({ silent: true })
    } catch (err) {
      showToast('error', err?.message || 'Cập nhật vai trò thất bại.')
    } finally {
      setBusyMemberId(null)
    }
  }

  const handleTransferLeader = async (member) => {
    if (!window.confirm(`Chuyển quyền Trưởng nhóm cho ${member.fullName}?`)) {
      return
    }
    setBusyMemberId(member.id)
    try {
      await transferLeadership(roomId, member.id)
      showToast(
        'success',
        `Đã chuyển quyền Trưởng nhóm cho ${member.fullName}.`,
      )
      await loadRoomDetail({ silent: true })
    } catch (err) {
      showToast('error', err?.message || 'Chuyển quyền Trưởng nhóm thất bại.')
    } finally {
      setBusyMemberId(null)
    }
  }

  const handleKickMember = async (member) => {
    if (
      !window.confirm(
        `Bạn chắc chắn muốn trục xuất ${member.fullName} khỏi phòng học?`,
      )
    ) {
      return
    }
    setBusyMemberId(member.id)
    try {
      await removeGroupMember({ groupId: roomId, userId: member.id })
      showToast('success', `Đã trục xuất ${member.fullName} khỏi phòng học.`)
      await loadRoomDetail({ silent: true })
    } catch (err) {
      showToast('error', err?.message || 'Trục xuất thành viên thất bại.')
    } finally {
      setBusyMemberId(null)
    }
  }

  const handleResetDemo = () =>
    runAction('reset-demo', () => resetMockRoomState(roomId))

  // Trạng thái đang tải
  if (isLoading) {
    return (
      <div className="ulc-card flex min-h-[320px] flex-col items-center justify-center gap-3 p-10 text-ulc-secondary dark:text-ulc-dark-secondary">
        <Loader2 className="h-7 w-7 animate-spin text-ulc-primary dark:text-ulc-dark-accent" />
        <p className="text-sm font-medium">
          Đang tải thông tin chi tiết phòng học...
        </p>
      </div>
    )
  }

  // Trạng thái lỗi 403 GROUP_NOT_ACCESSIBLE / 404 / Archived sau khi rời phòng / lỗi mạng (AC-09, OPEN-12)
  if (loadError || !detail) {
    const blockedMeta =
      loadError?.type === 'blocked_status'
        ? BLOCKED_ROOM_STATUS_META[loadError.roomStatus]
        : null

    const isInaccessible = loadError?.type === 'inaccessible'
    const isNetworkError = loadError?.type === 'error'

    return (
      <div className="flex w-full flex-col gap-5">
        <section className="ulc-card flex flex-col items-start gap-4 p-8">
          <span
            className={[
              'inline-flex items-center gap-1.5 rounded-ulc-badge px-3 py-1 text-xs font-semibold',
              blockedMeta?.tone === 'neutral'
                ? 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary'
                : isInaccessible || blockedMeta?.tone === 'warning'
                  ? 'bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning'
                  : 'bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger',
            ].join(' ')}
          >
            {blockedMeta?.tone === 'neutral' ? (
              <Archive className="h-3.5 w-3.5" />
            ) : isInaccessible ? (
              <Lock className="h-3.5 w-3.5" />
            ) : (
              <AlertCircle className="h-3.5 w-3.5" />
            )}
            <span>
              {blockedMeta?.badge ||
                (isInaccessible
                  ? 'Phòng không khả dụng'
                  : isNetworkError
                    ? 'Không thể tải dữ liệu'
                    : 'Không tìm thấy phòng học')}
            </span>
          </span>

          <h1 className="text-2xl font-bold leading-8 text-ulc-text dark:text-ulc-dark-text">
            {blockedMeta?.title ||
              (isInaccessible
                ? 'Phòng học chưa được phê duyệt hoặc đã bị khóa / lưu trữ'
                : isNetworkError
                  ? 'Không thể kết nối tới máy chủ phòng học'
                  : 'Đường dẫn phòng học không tồn tại')}
          </h1>

          {loadError?.roomName && (
            <p className="text-sm font-semibold text-ulc-text dark:text-ulc-dark-text">
              Phòng: {loadError.roomName}
            </p>
          )}

          <p className="max-w-xl text-sm leading-[21px] text-ulc-secondary dark:text-ulc-dark-secondary">
            {loadError?.message ||
              blockedMeta?.description ||
              'Phòng học có thể đã bị xóa hoặc mã phòng trong đường dẫn không hợp lệ.'}
          </p>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link to="/rooms" className="ulc-btn-primary py-2.5 text-xs">
              <ArrowLeft className="h-4 w-4" />
              <span>Quay lại danh sách phòng</span>
            </Link>

            {isNetworkError && (
              <button
                type="button"
                onClick={() => loadRoomDetail()}
                className="ulc-btn-secondary py-2.5 text-xs"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Thử tải lại</span>
              </button>
            )}
          </div>
        </section>
      </div>
    )
  }

  const {
    room,
    currentUser,
    isAuthenticated,
    membersAccess,
    membership,
    waitlistInfo,
    groupLimit,
  } = detail

  // Xử lý rõ ràng trạng thái phòng Locked / Archived / Rejected khi mở trực tiếp (AC-09, OPEN-12)
  const blockedStatusMeta = BLOCKED_ROOM_STATUS_META[room.status]
  if (blockedStatusMeta) {
    const StatusIcon =
      room.status === ROOM_STATUS.ARCHIVED
        ? Archive
        : room.status === ROOM_STATUS.LOCKED
          ? Lock
          : AlertCircle
    const rejectionReason =
      room.status === ROOM_STATUS.REJECTED
        ? room.rejectionReason || location.state?.rejectionReason || ''
        : ''

    return (
      <div className="flex w-full flex-col gap-5">
        <section className="ulc-card flex flex-col items-start gap-4 p-8">
          <span
            className={[
              'inline-flex items-center gap-1.5 rounded-ulc-badge px-3 py-1 text-xs font-semibold',
              blockedStatusMeta.tone === 'neutral'
                ? 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary'
                : blockedStatusMeta.tone === 'warning'
                  ? 'bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning'
                  : 'bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger',
            ].join(' ')}
          >
            <StatusIcon className="h-3.5 w-3.5" />
            <span>
              {blockedStatusMeta.badge} ({room.status})
            </span>
          </span>

          <h1 className="text-2xl font-bold leading-8 text-ulc-text dark:text-ulc-dark-text">
            {room.name}
          </h1>

          <p className="text-sm font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
            {room.subject} · {room.faculty} — {room.major}
          </p>

          <div className="max-w-2xl rounded-ulc-md border border-ulc-border bg-ulc-muted/70 px-4 py-3 text-sm leading-[21px] text-ulc-secondary dark:border-ulc-dark-border dark:bg-ulc-dark-muted/70 dark:text-ulc-dark-secondary">
            <p className="font-semibold text-ulc-text dark:text-ulc-dark-text">
              {blockedStatusMeta.title}
            </p>
            <p className="mt-1">{blockedStatusMeta.description}</p>
            {rejectionReason && (
              <div className="mt-3 rounded-ulc-sm border border-ulc-danger/35 bg-ulc-danger-bg px-3 py-2 text-xs leading-[18px] text-ulc-danger dark:border-ulc-dark-danger/35 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger">
                <span className="font-bold">Lý do từ chối:</span>{' '}
                {rejectionReason}
              </div>
            )}
          </div>

          <Link to="/rooms" className="ulc-btn-primary py-2.5 text-xs">
            <ArrowLeft className="h-4 w-4" />
            <span>Quay lại danh sách phòng</span>
          </Link>
        </section>
      </div>
    )
  }

  const isPendingApproval = room.status === ROOM_STATUS.PENDING_APPROVAL
  const isLeader = Boolean(
    membership.isMember && membership.groupRole === 'Leader',
  )
  // [OPEN-05] Chỉ thành viên đang hoạt động mới mở được tab chat
  const activeTab =
    requestedTab === 'chat' && (isPendingApproval || !membership.isMember)
      ? 'overview'
      : requestedTab
  const isFullState =
    !isPendingApproval && (room.isEffectivelyFull || forceWaitlistMode)
  const isAtGroupLimit = Boolean(isAuthenticated && groupLimit?.isAtLimit)

  const userHoldRemainingMs = waitlistInfo.holdExpiresAt
    ? Math.max(0, new Date(waitlistInfo.holdExpiresAt).getTime() - nowMs)
    : 0

  // Ẩn card Tham gia phòng khi phòng đã đầy & người xem không phải thành viên / không có đơn pending để tránh lặp thao tác
  const showJoinCard =
    isPendingApproval ||
    membership.isMember ||
    membership.hasPendingRequest ||
    !isFullState

  const showWaitlistSection =
    !isPendingApproval &&
    (isFullState || waitlistInfo.count > 0 || waitlistInfo.isUserInWaitlist)

  return (
    <div className="flex w-full flex-col gap-6">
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

      {/* Modal xác nhận Rời phòng học (có chọn kế nhiệm cho Trưởng nhóm - BR-10) */}
      <LeaveRoomModal
        isOpen={showLeaveModal}
        room={room}
        currentUser={currentUser}
        membership={membership}
        waitlistCount={waitlistInfo.count}
        isLeaving={busyAction === 'leave-room'}
        onClose={() => setShowLeaveModal(false)}
        onConfirm={handleLeaveRoom}
      />

      {/* Modal Cài đặt phòng học (chỉ Trưởng nhóm - FR-GROUP-06, FR-JOIN-05) */}
      <RoomSettingsModal
        key={`${room.id}-${showSettingsModal ? 'open' : 'closed'}`}
        isOpen={showSettingsModal}
        room={room}
        isSaving={busyAction === 'update-settings'}
        errorMessage={settingsError}
        onClose={() => {
          setShowSettingsModal(false)
          setSettingsError('')
        }}
        onSave={handleSaveRoomSettings}
      />

      {/* Modal Báo cáo thành viên (FR-REPORT-01) */}
      {reportingMember && (
        <ReportModal
          targetType="User"
          targetId={reportingMember.id}
          targetLabel={reportingMember.fullName}
          onClose={() => setReportingMember(null)}
        />
      )}

      {/* Header trang Chi tiết phòng (Liquid Glass) */}
      <section className="ulc-card flex flex-col justify-between gap-4 px-6 py-5 lg:flex-row lg:items-end">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-xs font-bold uppercase leading-[17px] tracking-wide text-ulc-primary dark:text-ulc-dark-accent">
              PHÒNG HỌC  /  CHI TIẾT PHÒNG
            </span>
            <span className="inline-flex items-center gap-2 whitespace-nowrap text-xs text-ulc-secondary/80 dark:text-ulc-dark-secondary/80">
              <span>
                · Mã phòng:{' '}
                <code className="font-mono font-semibold text-ulc-text dark:text-ulc-dark-text">
                  {room.id}
                </code>
              </span>
              <button
                type="button"
                onClick={handleCopyRoomCode}
                className="inline-flex shrink-0 items-center justify-center gap-1 rounded-ulc-control bg-ulc-primary px-2.5 py-1 text-[11px] font-semibold leading-4 text-white transition-colors hover:bg-ulc-primary-hover focus:outline-none focus:ring-2 focus:ring-ulc-primary/35 dark:focus:ring-ulc-dark-accent/35"
              >
                {copiedLink ? (
                  <>
                    <Check className="h-3 w-3" />
                    <span>Đã sao chép</span>
                  </>
                ) : (
                  <>
                    <Link2 className="h-3 w-3" />
                    <span>Sao chép</span>
                  </>
                )}
              </button>
            </span>
          </div>

          <h1 className="text-3xl font-bold leading-tight tracking-tight text-ulc-text dark:text-ulc-dark-text sm:text-[38px] sm:leading-[52px]">
            {room.name}
          </h1>

          <p className="text-[15px] leading-[21px] text-ulc-secondary dark:text-ulc-dark-secondary">
            <span className="font-semibold text-ulc-text dark:text-ulc-dark-text">
              {room.subject}
            </span>{' '}
            · {room.faculty} — {room.major}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {room.requireApproval && (
            <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-warning-bg px-3 py-1.5 text-xs font-semibold leading-[17px] text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>Cần duyệt thành viên</span>
            </span>
          )}

          <Link to="/rooms/joined" className={OUTLINE_NEUTRAL_BTN_CLASS}>
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Quay lại</span>
          </Link>

          {!isPendingApproval && isLeader && (
            <button
              type="button"
              onClick={() => {
                setSettingsError('')
                setShowSettingsModal(true)
              }}
              className={OUTLINE_NEUTRAL_BTN_CLASS}
            >
              <Settings className="h-3.5 w-3.5" />
              <span>Cài đặt phòng</span>
            </button>
          )}

          {!isPendingApproval && (
            <ReportButton
              targetType="Group"
              targetId={room.id}
              targetLabel={room.name}
              label="Báo cáo phòng"
            />
          )}
        </div>
      </section>

      {/* Thanh chuyển tab nội bộ phòng học: Tổng quan/Thành viên & Tài liệu */}
      <nav
        role="tablist"
        aria-label="Phân khu chi tiết phòng học"
        className="flex flex-wrap items-center gap-2 border-b border-ulc-border pb-3 dark:border-ulc-dark-border"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'overview'}
          aria-controls="room-tabpanel-overview"
          id="room-tab-overview"
          onClick={() => handleTabChange('overview')}
          className={[
            'inline-flex items-center gap-2 rounded-ulc-control border px-4 py-2 text-xs font-semibold transition-colors',
            activeTab === 'overview'
              ? 'border-ulc-primary bg-ulc-primary text-white shadow-sm dark:border-ulc-dark-accent/35 dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
              : 'border-ulc-border bg-ulc-surface text-ulc-secondary hover:bg-ulc-muted hover:text-ulc-text dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted dark:hover:text-ulc-dark-text',
          ].join(' ')}
        >
          <Users className="h-3.5 w-3.5" />
          <span>Tổng quan &amp; Thành viên</span>
          <span
            className={[
              'rounded-ulc-badge px-2 py-0.5 text-[10px] font-bold',
              activeTab === 'overview'
                ? 'bg-white/20 text-white dark:bg-ulc-dark-bg/45 dark:text-ulc-dark-accent'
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
          onClick={() => handleTabChange('documents')}
          className={[
            'inline-flex items-center gap-2 rounded-ulc-control border px-4 py-2 text-xs font-semibold transition-colors',
            activeTab === 'documents'
              ? 'border-ulc-primary bg-ulc-primary text-white shadow-sm dark:border-ulc-dark-accent/35 dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
              : 'border-ulc-border bg-ulc-surface text-ulc-secondary hover:bg-ulc-muted hover:text-ulc-text dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted dark:hover:text-ulc-dark-text',
          ].join(' ')}
        >
          <FileText className="h-3.5 w-3.5" />
          <span>Tài liệu</span>
          {typeof documentsCount === 'number' && (
            <span
              className={[
                'rounded-ulc-badge px-2 py-0.5 text-[10px] font-bold',
                activeTab === 'documents'
                  ? 'bg-white/20 text-white dark:bg-ulc-dark-bg/45 dark:text-ulc-dark-accent'
                  : 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
              ].join(' ')}
            >
              {documentsCount}
            </span>
          )}
        </button>

        {!isPendingApproval && membership.isMember && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'chat'}
            aria-controls="room-tabpanel-chat"
            id="room-tab-chat"
            onClick={() => {
              markChatSeen()
              handleTabChange('chat')
            }}
            className={[
              'inline-flex items-center gap-2 rounded-ulc-control border px-4 py-2 text-xs font-semibold transition-colors',
              activeTab === 'chat'
                ? 'border-ulc-primary bg-ulc-primary text-white shadow-sm dark:border-ulc-dark-accent/35 dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
                : 'border-ulc-border bg-ulc-surface text-ulc-secondary hover:bg-ulc-muted hover:text-ulc-text dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted dark:hover:text-ulc-dark-text',
            ].join(' ')}
          >
            <MessageCircle className="h-3.5 w-3.5" />
            <span>Chat nhóm</span>
            {activeTab !== 'chat' && unreadChatCount > 0 && (
              <span className="rounded-ulc-badge bg-ulc-danger-solid px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                {unreadChatCount > 99 ? '99+' : unreadChatCount}
              </span>
            )}
          </button>
        )}
      </nav>

      {/* Nội dung theo tab đang chọn */}
      {activeTab === 'chat' ? (
        <div
          id="room-tabpanel-chat"
          role="tabpanel"
          aria-labelledby="room-tab-chat"
        >
          <GroupChatTab
            groupId={room.id}
            currentUserId={currentUser?.id}
            members={room.members}
            onMessagesSeen={markChatSeen}
            onOpenVideoCall={() =>
              navigate(`/rooms/${encodeURIComponent(room.id)}/call`)
            }
          />
        </div>
      ) : activeTab === 'documents' ? (
        <div
          id="room-tabpanel-documents"
          role="tabpanel"
          aria-labelledby="room-tab-documents"
        >
          <RoomDocumentsTab
            key={room.id}
            room={room}
            currentUser={currentUser}
            isAuthenticated={isAuthenticated}
            isMember={membership.isMember}
            isPendingApproval={isPendingApproval}
            onNotify={showToast}
            onNavigateOverview={() => handleTabChange('overview')}
            onRequireLogin={redirectToLogin}
            onDocumentCountChange={setDocumentsCount}
          />
        </div>
      ) : (
        <div
          id="room-tabpanel-overview"
          role="tabpanel"
          aria-labelledby="room-tab-overview"
          className="flex flex-col gap-6"
        >
          {/* Banner nổi bật: Giữ chỗ 24 giờ khi tới lượt người dùng (OPEN-02) */}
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
                      <span>Đang giữ chỗ 24 giờ</span>
                    </span>
                    <span className="text-xs font-medium text-ulc-on-primary-soft dark:text-ulc-dark-on-primary-soft">
                      Ưu tiên vị trí #1 trong hàng chờ (OPEN-02)
                    </span>
                  </div>

                  <h2 className="text-lg font-bold leading-6 text-white sm:text-xl">
                    Phòng đã có 1 suất trống dành riêng cho bạn!
                  </h2>
                  <p className="max-w-2xl text-[13px] leading-[19px] text-ulc-on-primary-soft dark:text-ulc-dark-on-primary-soft">
                    Hệ thống đang giữ chỗ cho bạn trong vòng 24 giờ. Hãy bấm{' '}
                    <strong className="text-white">Xác nhận vào phòng</strong>{' '}
                    trước khi đồng hồ đếm về{' '}
                    <code className="font-mono">00:00:00</code>, hoặc chọn{' '}
                    <strong className="text-white">Từ chối</strong> để nhường
                    ngay cho sinh viên tiếp theo.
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
                      disabled={Boolean(busyAction) || isAtGroupLimit}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-ulc-control bg-white px-3.5 py-2 text-xs font-bold text-ulc-primary transition-colors hover:bg-ulc-accent-soft disabled:cursor-not-allowed disabled:opacity-60"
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
                      className="inline-flex items-center justify-center gap-1.5 rounded-ulc-control border border-white/35 bg-transparent px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-60"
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

          {/* Banner Phòng đang chờ phê duyệt */}
          {isPendingApproval && (
            <section
              role="status"
              className="flex items-start gap-3 rounded-ulc-card border border-ulc-warning/30 bg-ulc-warning-bg p-4 text-ulc-warning dark:border-ulc-dark-warning/30 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning"
            >
              <Clock className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="flex flex-col gap-0.5">
                <h2 className="text-sm font-bold leading-5">
                  Phòng học đang chờ phê duyệt
                </h2>
                <p className="text-xs leading-[18px] opacity-90">
                  Phòng sẽ xuất hiện trong kết quả tìm kiếm và cho phép sinh
                  viên tham gia sau khi nhà trường phê duyệt.
                </p>
              </div>
            </section>
          )}

          {/* Banner Phòng đã đủ sĩ số (mở qua link trực tiếp — OPEN-03 / OPEN-02) */}
          {isFullState &&
            !membership.isMember &&
            !waitlistInfo.isUserHoldingSlot && (
              <section
                role="status"
                className="flex flex-col justify-between gap-3 rounded-ulc-card border border-ulc-warning/30 bg-ulc-warning-bg px-5 py-4 text-ulc-warning dark:border-ulc-dark-warning/30 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-3">
                  <Hourglass className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="flex flex-col gap-0.5">
                    <h2 className="text-sm font-bold leading-5">
                      Phòng đã đủ sĩ số — bạn có thể đăng ký vào Danh sách chờ
                    </h2>
                    <p className="text-xs leading-[18px] opacity-90">
                      Phòng đã đủ sĩ số sẽ được ẩn khỏi danh sách tìm kiếm chung
                      nhưng vẫn mở được qua liên kết trực tiếp (OPEN-03). Danh
                      sách chờ nhận tối đa{' '}
                      {waitlistInfo.maxSize || MAX_WAITLIST_SIZE} sinh viên và
                      tự động giữ chỗ 24 giờ cho vị trí #1 khi có thành viên rời
                      phòng (OPEN-02).
                    </p>
                  </div>
                </div>

                <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-ulc-badge bg-white/75 px-3 py-1 text-xs font-semibold text-ulc-warning dark:bg-black/25 dark:text-ulc-dark-warning sm:self-center">
                  <Users className="h-3.5 w-3.5" />
                  <span>
                    Danh sách chờ: {waitlistInfo.count}/{waitlistInfo.maxSize}
                  </span>
                </span>
              </section>
            )}

          {/* Banner Cảnh báo giới hạn < 10 nhóm (BR-03 / AC-03) */}
          {isAtGroupLimit && !membership.isMember && (
            <section
              role="alert"
              className="flex items-start gap-3 rounded-ulc-card border border-ulc-danger/50 bg-ulc-danger-bg px-5 py-4 text-ulc-danger dark:border-ulc-dark-danger/45 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="flex flex-col gap-0.5">
                <h2 className="text-sm font-bold leading-5">
                  Đã đạt giới hạn tham gia nhóm học ({groupLimit.joinedCount}/
                  {groupLimit.maxGroups} nhóm — BR-03 / AC-03)
                </h2>
                <p className="text-xs leading-[18px] opacity-90">
                  Mỗi sinh viên chỉ được tham gia tối đa dưới 10 nhóm học cùng
                  lúc. Nút tham gia phòng và đăng ký Danh sách chờ đang được tạm
                  khóa cho đến khi bạn rời ít nhất 1 nhóm.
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

          {/* Bố cục chính 2 cột (Desktop: 8/12 trái - 4/12 phải) */}
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <div className="flex flex-col gap-5 lg:col-span-8">
          <RoomHeaderCard
            room={room}
            isPendingApproval={isPendingApproval}
            isFullState={isFullState}
          />

          <RoomMemberList
            room={room}
            currentUser={currentUser}
            isAuthenticated={isAuthenticated}
            membersAccess={membersAccess}
            isLeader={isLeader}
            busyMemberId={busyMemberId}
            onRequireLogin={redirectToLogin}
            onReportMember={(member) => setReportingMember(member)}
            onToggleViceLeader={handleToggleViceLeader}
            onTransferLeader={handleTransferLeader}
            onKickMember={handleKickMember}
          />
        </div>

        <aside className="flex flex-col gap-5 lg:col-span-4">
          {showJoinCard && (
            <RoomActionSidebar
              room={room}
              isAuthenticated={isAuthenticated}
              isPendingApproval={isPendingApproval}
              isFullState={isFullState}
              membership={membership}
              groupLimit={groupLimit}
              busyAction={busyAction}
              inviteCodeInput={joinInviteCode}
              inviteCodeError={joinInviteError}
              onInviteCodeChange={(value) => {
                setJoinInviteCode(value)
                if (joinInviteError) setJoinInviteError('')
              }}
              onJoinRoom={handleJoinRoom}
              onOpenLeaveModal={() => setShowLeaveModal(true)}
              onCancelJoinRequest={handleCancelJoinRequest}
              onRequireLogin={redirectToLogin}
            />
          )}

          {!isPendingApproval &&
            membership.isMember &&
            (membership.groupRole === 'Leader' ||
              membership.groupRole === 'ViceLeader') &&
            room.privacy === ROOM_PRIVACY.PRIVATE &&
            Boolean(room.requireApproval) && (
              <JoinRequestsPanel
                groupId={room.id}
                onNotify={showToast}
                onRequestProcessed={() => loadRoomDetail({ silent: true })}
              />
            )}

          {showWaitlistSection && (
            <WaitlistPanel
              room={room}
              currentUser={currentUser}
              isAuthenticated={isAuthenticated}
              isFullState={isFullState}
              forceWaitlistMode={forceWaitlistMode}
              showJoinCard={showJoinCard}
              membership={membership}
              waitlistInfo={waitlistInfo}
              groupLimit={groupLimit}
              busyAction={busyAction}
              nowMs={nowMs}
              waitlistInviteCode={waitlistInviteCode}
              waitlistInviteError={waitlistInviteError}
              onWaitlistInviteCodeChange={(value) => {
                setWaitlistInviteCode(value)
                if (waitlistInviteError) setWaitlistInviteError('')
              }}
              onJoinWaitlist={handleJoinWaitlist}
              onLeaveWaitlist={handleLeaveWaitlist}
              onRequireLogin={redirectToLogin}
            />
          )}

          {/* Bảng mô phỏng kiểm thử: CHỈ hiển thị khi bật cờ VITE_USE_MOCK_API === 'true' */}
          {USE_MOCK_API && !isPendingApproval && (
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
                Hỗ trợ kiểm thử nhanh các luồng OPEN-02 (Waitlist tối đa 5 người
                &amp; giữ chỗ 24h) và BR-03 / AC-03 (giới hạn &lt; 10 nhóm) khi
                bật chế độ Mock.
              </p>

              {isAuthenticated && groupLimit && (
                <div className="flex items-center justify-between gap-3 rounded-ulc-sm border border-ulc-border bg-ulc-surface p-3 dark:border-ulc-dark-border dark:bg-ulc-dark-surface">
                  <div className="flex flex-col">
                    <span className="text-xs font-semibold text-ulc-text dark:text-ulc-dark-text">
                      Giả lập đạt giới hạn 10/10 nhóm
                    </span>
                    <span className="text-[11px] text-ulc-secondary dark:text-ulc-dark-secondary">
                      Test cảnh báo &amp; khóa nút (BR-03 / AC-03)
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
                        ? 'bg-ulc-danger-solid'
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
              )}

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
                  className={`${OUTLINE_NEUTRAL_BTN_CLASS} w-full`}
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
      )}
    </div>
  )
}
