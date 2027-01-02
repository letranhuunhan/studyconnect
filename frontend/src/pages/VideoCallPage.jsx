import {
  ArrowLeft,
  Hand,
  LogOut,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Users,
  Video,
  VideoOff,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { io } from 'socket.io-client'
import { API_BASE_URL, getAuthSession } from '../services/authApi'
import { getAccessToken } from '../services/groupChatApi'
import {
  endSimulatedMeeting,
  fetchSimulatedMeeting,
  startSimulatedMeeting,
} from '../services/meetingApi'

const STAGE = { LOBBY: 'lobby', IN_CALL: 'in-call', LEFT: 'left' }
const LEFT_REASON = { LEFT: 'left', ENDED: 'ended' }
const SECONDS_PER_MINUTE = 60
const SECONDS_PER_HOUR = 3600
const TIMER_TICK_MS = 1000
const DEFAULT_MEDIA = {
  isMicOn: true,
  isCameraOn: true,
  isSharingScreen: false,
  isHandRaised: false,
}
const RESET_ON_LEAVE = { isSharingScreen: false, isHandRaised: false }

const MUTED_TEXT_CLASS = 'text-ulc-secondary dark:text-ulc-dark-secondary'
const STRONG_TEXT_CLASS = 'text-ulc-text dark:text-ulc-dark-text'
const BADGE_CLASS =
  'inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-accent-soft px-2.5 py-1 text-xs font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
const DANGER_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-2 rounded-ulc-control bg-ulc-danger-solid px-[18px] py-3 text-sm font-semibold leading-[19px] text-white transition-colors hover:bg-ulc-danger focus:outline-none focus:ring-2 focus:ring-ulc-danger/35 disabled:cursor-not-allowed disabled:opacity-60'
const ERROR_BOX_CLASS =
  'ulc-card flex flex-wrap items-center justify-between gap-3 border-ulc-danger bg-ulc-danger-bg px-4 py-3 text-sm text-ulc-danger dark:border-ulc-dark-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger'
const CONTROL_TONE_CLASS = {
  neutral:
    'border border-ulc-border bg-ulc-muted text-ulc-text hover:bg-ulc-accent-soft dark:border-ulc-dark-border dark:bg-ulc-dark-muted dark:text-ulc-dark-text dark:hover:bg-ulc-dark-accent-soft',
  active:
    'bg-ulc-accent-soft text-ulc-primary hover:opacity-90 dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent',
  danger: 'bg-ulc-danger-solid text-white hover:bg-ulc-danger',
}

function padTime(value) {
  return String(value).padStart(2, '0')
}

function formatElapsed(totalSeconds) {
  const hours = Math.floor(totalSeconds / SECONDS_PER_HOUR)
  const minutes = Math.floor(
    (totalSeconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE,
  )
  const seconds = totalSeconds % SECONDS_PER_MINUTE
  const base = `${padTime(minutes)}:${padTime(seconds)}`
  return hours > 0 ? `${hours}:${base}` : base
}

function formatClock(isoString) {
  if (!isoString) return '--:--'
  return new Date(isoString).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getInitials(fullName) {
  const parts = String(fullName ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0][0].toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

function toActionError(error, fallback) {
  return { message: error?.message || fallback, status: error?.status ?? 0 }
}

function ControlButton({
  icon: Icon,
  label,
  tone,
  onClick,
  pressed,
  disabled,
  compact = false,
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      aria-label={label}
      title={label}
      className={`inline-flex h-11 items-center justify-center gap-2 rounded-ulc-control text-sm font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ulc-primary/40 disabled:cursor-not-allowed disabled:opacity-60 dark:focus:ring-ulc-dark-accent/40 ${compact ? 'px-3 sm:px-4' : 'px-4'} ${CONTROL_TONE_CLASS[tone]}`}
    >
      <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
      <span className={compact ? 'hidden sm:inline' : ''}>{label}</span>
    </button>
  )
}

function ParticipantTile({ participant, isSolo = false }) {
  const cameraClass = participant.isCameraOn
    ? 'bg-gradient-to-br from-ulc-primary/30 to-ulc-accent-soft dark:from-ulc-dark-accent/30 dark:to-ulc-dark-accent-soft'
    : 'bg-ulc-muted dark:bg-ulc-dark-muted'

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden rounded-ulc-card border border-ulc-border dark:border-ulc-dark-border ${
        isSolo ? 'aspect-video min-h-[320px] sm:min-h-[420px] w-full' : 'aspect-video'
      } ${cameraClass}`}
    >
      <span
        className={`flex items-center justify-center rounded-full bg-ulc-surface font-bold text-ulc-primary dark:bg-ulc-dark-surface dark:text-ulc-dark-accent ${
          isSolo ? 'h-24 w-24 text-3xl' : 'h-14 w-14 text-lg'
        }`}
      >
        {getInitials(participant.fullName)}
      </span>

      {!participant.isCameraOn && (
        <span
          className={`absolute left-2 top-2 text-[11px] font-medium ${MUTED_TEXT_CLASS}`}
        >
          Camera tắt
        </span>
      )}

      <div className="absolute right-2 top-2 flex flex-col items-end gap-1">
        {participant.isHandRaised && (
          <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-warning-bg px-2 py-0.5 text-[11px] font-semibold text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
            <Hand className="h-3 w-3" aria-hidden="true" />
            Giơ tay
          </span>
        )}
        {participant.isSharingScreen && (
          <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-primary px-2 py-0.5 text-[11px] font-semibold text-white">
            <MonitorUp className="h-3 w-3" aria-hidden="true" />
            Đang chia sẻ
          </span>
        )}
      </div>

      <div className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-2 rounded-ulc-sm bg-[rgba(5,9,18,0.55)] px-2 py-1 text-xs font-medium text-white">
        <span className="truncate">
          {participant.fullName}
          {participant.isSelf ? ' (Bạn)' : ''}
        </span>
        {participant.isMicOn ? (
          <Mic className="h-3.5 w-3.5 shrink-0" aria-label="Mic bật" />
        ) : (
          <MicOff
            className="h-3.5 w-3.5 shrink-0 text-ulc-dark-danger"
            aria-label="Mic tắt"
          />
        )}
      </div>
    </div>
  )
}

function StatusIcon({ icon: Icon, label, isMuted }) {
  return (
    <span
      title={label}
      className={
        isMuted ? 'text-ulc-danger dark:text-ulc-dark-danger' : MUTED_TEXT_CLASS
      }
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  )
}

// [FR-CALL-03] Danh sách người tham gia và trạng thái
function ParticipantPanel({ participants }) {
  return (
    <aside
      className="ulc-card flex flex-col gap-3 p-4"
      aria-label="Danh sách người tham gia"
    >
      <h2 className={`text-base font-semibold ${STRONG_TEXT_CLASS}`}>
        Người tham gia ({participants.length})
      </h2>
      <ul className="flex flex-col gap-2.5">
        {participants.map((participant) => (
          <li
            key={participant.userId}
            className="flex items-center justify-between gap-2 text-sm"
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <span className={`truncate ${STRONG_TEXT_CLASS}`}>
                {participant.fullName}
                {participant.isSelf ? ' (Bạn)' : ''}
              </span>
              {participant.isHost && (
                <span className="shrink-0 text-xs font-semibold text-ulc-primary dark:text-ulc-dark-accent">
                  Chủ phòng
                </span>
              )}
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              {participant.isHandRaised && (
                <StatusIcon icon={Hand} label="Đang giơ tay" />
              )}
              {participant.isSharingScreen && (
                <StatusIcon icon={MonitorUp} label="Đang chia sẻ màn hình" />
              )}
              <StatusIcon
                icon={participant.isCameraOn ? Video : VideoOff}
                label={participant.isCameraOn ? 'Camera bật' : 'Camera tắt'}
                isMuted={!participant.isCameraOn}
              />
              <StatusIcon
                icon={participant.isMicOn ? Mic : MicOff}
                label={participant.isMicOn ? 'Mic bật' : 'Mic tắt'}
                isMuted={!participant.isMicOn}
              />
            </span>
          </li>
        ))}
      </ul>
    </aside>
  )
}

function ScreenShareStage({ presenter }) {
  const presenterName = presenter.isSelf ? 'Bạn' : presenter.fullName
  return (
    <div className="ulc-card flex aspect-video flex-col items-center justify-center gap-3 p-6 text-center">
      <MonitorUp
        className="h-10 w-10 text-ulc-primary dark:text-ulc-dark-accent"
        aria-hidden="true"
      />
      <p className={`text-base font-semibold ${STRONG_TEXT_CLASS}`}>
        {presenterName} đang chia sẻ màn hình
      </p>
      <div className="flex w-full max-w-sm flex-col gap-2" aria-hidden="true">
        <div className="h-2 w-3/4 rounded bg-ulc-border dark:bg-ulc-dark-border" />
        <div className="h-2 w-full rounded bg-ulc-border dark:bg-ulc-dark-border" />
        <div className="h-2 w-2/3 rounded bg-ulc-border dark:bg-ulc-dark-border" />
      </div>
      <p className={`text-xs ${MUTED_TEXT_CLASS}`}>
        Nội dung chia sẻ chỉ là mô phỏng.
      </p>
    </div>
  )
}

function SimulatedNotice() {
  return (
    <p className={`ulc-card px-4 py-3 text-xs ${MUTED_TEXT_CLASS}`}>
      {/* [BR-16] [FR-CALL-04] Chỉ mô phỏng giao diện, không truyền âm thanh/hình ảnh hay ghi hình thật */}
      Đây là cuộc họp mô phỏng: không dùng camera, micro thật và không ghi
      hình.
    </p>
  )
}

function MeetingSkeleton() {
  return (
    <div
      className="flex flex-col gap-4"
      aria-busy="true"
      aria-label="Đang tải phòng họp"
    >
      <div className="ulc-card h-64 animate-pulse bg-ulc-muted dark:bg-ulc-dark-muted" />
    </div>
  )
}

function EndMeetingDialog({ isBusy, onConfirm, onCancel }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="end-meeting-title"
    >
      <div
        className="absolute inset-0 bg-[rgba(5,9,18,0.48)] dark:bg-[rgba(5,9,18,0.72)]"
        onClick={isBusy ? undefined : onCancel}
      />
      <div className="ulc-card relative z-10 flex w-full max-w-md flex-col gap-4 p-6">
        <h2
          id="end-meeting-title"
          className={`text-lg font-semibold ${STRONG_TEXT_CLASS}`}
        >
          Kết thúc cuộc họp cho cả nhóm?
        </h2>
        <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
          Cuộc họp sẽ kết thúc với tất cả thành viên. Nếu bạn chỉ muốn thoát,
          hãy chọn &quot;Rời cuộc họp&quot; để cuộc họp vẫn tiếp tục.
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="ulc-btn-secondary"
            onClick={onCancel}
            disabled={isBusy}
          >
            Hủy
          </button>
          <button
            type="button"
            className={DANGER_BUTTON_CLASS}
            onClick={onConfirm}
            disabled={isBusy}
          >
            {isBusy ? 'Đang kết thúc...' : 'Kết thúc cho cả nhóm'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function VideoCallPage() {
  const { roomId } = useParams()
  const location = useLocation()
  const loginPath = `/login?redirect=${encodeURIComponent(location.pathname)}`
  const [authSession] = useState(getAuthSession)
  const [loadState, setLoadState] = useState('loading')
  const [loadError, setLoadError] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [meeting, setMeeting] = useState(null)
  const [stage, setStage] = useState(STAGE.LOBBY)
  const [leftReason, setLeftReason] = useState(LEFT_REASON.LEFT)
  const [media, setMedia] = useState(DEFAULT_MEDIA)
  const [activeMeeting, setActiveMeeting] = useState(null)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [isPanelOpen, setIsPanelOpen] = useState(true)
  const [isBusy, setIsBusy] = useState(false)
  const [showEndDialog, setShowEndDialog] = useState(false)
  const [actionError, setActionError] = useState(null)
  const [remoteParticipants, setRemoteParticipants] = useState([])
  const socketRef = useRef(null)
  const mediaRef = useRef(DEFAULT_MEDIA)
  const currentUserId = String(
    authSession?.user?.userId ?? authSession?.user?.id ?? '',
  )

  useEffect(() => {
    mediaRef.current = media
  }, [media])

  useEffect(() => {
    if (!authSession) return undefined
    let isCancelled = false

    fetchSimulatedMeeting(roomId)
      .then((result) => {
        if (isCancelled) return
        setMeeting(result)
        setLoadState('ready')
      })
      .catch((error) => {
        if (isCancelled) return
        setLoadError(error)
        setLoadState('error')
      })

    return () => {
      isCancelled = true
    }
  }, [authSession, roomId, reloadKey])

  // Đồng hồ cuộc họp [FR-CALL-03]
  useEffect(() => {
    if (stage !== STAGE.IN_CALL) return undefined
    const timerId = setInterval(
      () => setElapsedSeconds((seconds) => seconds + 1),
      TIMER_TICK_MS,
    )
    return () => clearInterval(timerId)
  }, [stage])

  // Đồng bộ danh sách người THỰC SỰ tham gia phòng họp qua Socket.IO
  useEffect(() => {
    if (stage !== STAGE.IN_CALL || !roomId || !authSession) return undefined

    const url = new URL(API_BASE_URL || '/', window.location.origin).origin
    const socket = io(url, {
      auth: (cb) => cb({ token: getAccessToken() }),
    })
    socketRef.current = socket

    const isThisRoom = (data) =>
      !data?.roomId || String(data.roomId) === String(roomId)

    socket.on('connect', () => {
      socket.emit('meeting_join', {
        roomId,
        isHost: Boolean(activeMeeting?.isOwner),
        isMicOn: mediaRef.current.isMicOn,
        isCameraOn: mediaRef.current.isCameraOn,
        isSharingScreen: mediaRef.current.isSharingScreen,
        isHandRaised: mediaRef.current.isHandRaised,
      })
    })

    socket.on('meeting_participants', (data) => {
      if (!isThisRoom(data)) return
      const list = Array.isArray(data?.participants) ? data.participants : []
      setRemoteParticipants(
        list.filter((item) => String(item.userId) !== currentUserId),
      )
    })

    socket.on('meeting_ended', (data) => {
      if (!isThisRoom(data)) return
      setRemoteParticipants([])
      setMedia((current) => ({ ...current, ...RESET_ON_LEAVE }))
      setLeftReason(LEFT_REASON.ENDED)
      setStage(STAGE.LEFT)
    })

    socket.on('room_access_revoked', (data) => {
      if (!isThisRoom(data)) return
      setRemoteParticipants([])
      setMedia((current) => ({ ...current, ...RESET_ON_LEAVE }))
      setLeftReason(LEFT_REASON.ENDED)
      setStage(STAGE.LEFT)
    })

    return () => {
      if (socket.connected) socket.emit('meeting_leave', { roomId })
      socket.removeAllListeners()
      socket.disconnect()
      socketRef.current = null
      setRemoteParticipants([])
    }
  }, [stage, roomId, authSession, activeMeeting?.isOwner, currentUserId])

  const allParticipants = useMemo(() => {
    const self = {
      userId: currentUserId || 'self',
      fullName: authSession?.user?.fullName || 'Bạn',
      isHost: Boolean(activeMeeting?.isOwner),
      isSelf: true,
      ...media,
    }
    return [self, ...remoteParticipants]
  }, [authSession, activeMeeting, media, remoteParticipants, currentUserId])

  // Người đang chia sẻ màn hình (ưu tiên bản thân vì nằm đầu danh sách)
  const presenter = allParticipants.find(
    (participant) => participant.isSharingScreen,
  )
  // Người khác đang chia sẻ thì khóa nút chia sẻ của bạn
  const isOtherSharing = allParticipants.some(
    (participant) => !participant.isSelf && participant.isSharingScreen,
  )
  // Backend cho phép người tạo phiên hoặc Trưởng nhóm kết thúc phiên họp
  const canEndMeeting =
    Boolean(activeMeeting?.isOwner) || Boolean(meeting?.isLeader)

  function reload() {
    setLoadState('loading')
    setReloadKey((key) => key + 1)
  }

  function toggleMedia(key) {
    setMedia((current) => {
      const next = { ...current, [key]: !current[key] }
      if (stage === STAGE.IN_CALL && socketRef.current?.connected) {
        socketRef.current.emit('meeting_update_media', {
          roomId,
          [key]: next[key],
        })
      }
      return next
    })
  }

  function handleToggleShare() {
    if (isOtherSharing && !media.isSharingScreen) return
    toggleMedia('isSharingScreen')
  }

  async function handleJoin() {
    setIsBusy(true)
    setActionError(null)
    try {
      const started = await startSimulatedMeeting({ meeting })
      const startedMs = new Date(started.startedAt).getTime()
      setActiveMeeting(started)
      // Vào phiên đang diễn ra thì đồng hồ tính từ lúc phiên bắt đầu
      setElapsedSeconds(
        Number.isNaN(startedMs)
          ? 0
          : Math.max(0, Math.floor((Date.now() - startedMs) / 1000)),
      )
      setStage(STAGE.IN_CALL)
    } catch (error) {
      setActionError(toActionError(error, 'Không thể vào cuộc họp.'))
    } finally {
      setIsBusy(false)
    }
  }

  // Chỉ rời giao diện: cuộc họp vẫn tiếp tục với các thành viên khác
  function handleLeave() {
    setActionError(null)
    if (socketRef.current?.connected) {
      socketRef.current.emit('meeting_leave', { roomId })
    }
    setRemoteParticipants([])
    setMedia((current) => ({ ...current, ...RESET_ON_LEAVE }))
    setLeftReason(LEFT_REASON.LEFT)
    setStage(STAGE.LEFT)
  }

  // Kết thúc phiên họp cho cả nhóm (người tạo phiên hoặc Trưởng nhóm)
  async function handleEndMeeting() {
    setIsBusy(true)
    setActionError(null)
    try {
      await endSimulatedMeeting({ meeting: activeMeeting })
      if (socketRef.current?.connected) {
        socketRef.current.emit('meeting_end', { roomId })
      }
      setRemoteParticipants([])
      setMedia((current) => ({ ...current, ...RESET_ON_LEAVE }))
      setLeftReason(LEFT_REASON.ENDED)
      setStage(STAGE.LEFT)
    } catch (error) {
      setActionError(toActionError(error, 'Không thể kết thúc cuộc họp.'))
    } finally {
      setShowEndDialog(false)
      setIsBusy(false)
    }
  }

  // Tải lại phiên họp từ server để tránh dùng phiên cũ đã kết thúc (lỗi 409)
  function handleRejoin() {
    setActionError(null)
    setActiveMeeting(null)
    setElapsedSeconds(0)
    setStage(STAGE.LOBBY)
    reload()
  }

  // Chưa đăng nhập thì không vào được phòng họp [AC-02]
  if (!authSession) {
    return (
      <div className="ulc-card mx-auto flex w-full max-w-xl flex-col items-start gap-3 p-6">
        <h1 className={`text-xl font-bold ${STRONG_TEXT_CLASS}`}>
          Video call nhóm
        </h1>
        <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
          Bạn cần đăng nhập để vào phòng họp.
        </p>
        <Link to={loginPath} className="ulc-btn-primary">
          Đăng nhập
        </Link>
      </div>
    )
  }

  function renderLobby() {
    const self = allParticipants[0]
    return (
      <div className="ulc-card mx-auto flex w-full max-w-2xl flex-col gap-4 p-6">
        <h2 className={`text-xl font-semibold ${STRONG_TEXT_CLASS}`}>
          {meeting.title}
        </h2>
        <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
          Phòng học có {meeting.memberCount} thành viên.
        </p>
        {meeting.activeMeeting ? (
          <p className={`text-sm font-medium ${STRONG_TEXT_CLASS}`}>
            Phòng đang có cuộc họp do {meeting.activeMeeting.createdByName} mở.
            Bấm tham gia để vào cùng.
          </p>
        ) : (
          <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
            Chưa có cuộc họp nào đang mở. Bạn có thể mở phòng họp trước để các
            thành viên khác tự vào sau.
          </p>
        )}
        <div className="mx-auto w-full max-w-sm">
          <ParticipantTile participant={self} />
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <ControlButton
            icon={media.isMicOn ? Mic : MicOff}
            label={media.isMicOn ? 'Mic bật' : 'Mic tắt'}
            tone={media.isMicOn ? 'active' : 'danger'}
            pressed={media.isMicOn}
            onClick={() => toggleMedia('isMicOn')}
          />
          <ControlButton
            icon={media.isCameraOn ? Video : VideoOff}
            label={media.isCameraOn ? 'Camera bật' : 'Camera tắt'}
            tone={media.isCameraOn ? 'active' : 'danger'}
            pressed={media.isCameraOn}
            onClick={() => toggleMedia('isCameraOn')}
          />
        </div>
        <button
          type="button"
          className="ulc-btn-primary"
          onClick={handleJoin}
          disabled={isBusy}
        >
          {isBusy
            ? 'Đang vào phòng họp...'
            : meeting.activeMeeting
              ? 'Tham gia cuộc họp'
              : 'Mở phòng họp'}
        </button>
        <SimulatedNotice />
      </div>
    )
  }

  function renderInCall() {
    const count = allParticipants.length
    let tileGridClass
    if (presenter) {
      tileGridClass = 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
    } else if (count === 1) {
      tileGridClass = 'grid-cols-1'
    } else if (count === 2) {
      tileGridClass = 'grid-cols-1 sm:grid-cols-2'
    } else if (count === 3) {
      tileGridClass = 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
    } else if (count === 4) {
      tileGridClass = 'grid-cols-1 sm:grid-cols-2'
    } else if (count <= 6) {
      tileGridClass = 'grid-cols-2 sm:grid-cols-3'
    } else {
      tileGridClass = 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
    }

    const isSoloTile = !presenter && count === 1

    let shareLabel = 'Chia sẻ màn hình'
    if (media.isSharingScreen) shareLabel = 'Dừng chia sẻ'
    else if (isOtherSharing) shareLabel = 'Đang có người chia sẻ'

    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className={BADGE_CLASS}>
            Bắt đầu lúc {formatClock(activeMeeting?.startedAt)}
          </span>
          <span className={BADGE_CLASS} aria-label="Thời lượng cuộc họp">
            {formatElapsed(elapsedSeconds)}
          </span>
          <span className={BADGE_CLASS}>
            {allParticipants.length} người tham gia
          </span>
        </div>

        <div
          className={`grid gap-4 ${isPanelOpen ? 'lg:grid-cols-[minmax(0,1fr)_280px]' : ''}`}
        >
          <div className="flex flex-col gap-3">
            {presenter && <ScreenShareStage presenter={presenter} />}
            <div className={`grid gap-3 ${tileGridClass}`}>
              {allParticipants.map((participant) => (
                <ParticipantTile
                  key={participant.userId}
                  participant={participant}
                  isSolo={isSoloTile}
                />
              ))}
            </div>
          </div>
          {isPanelOpen && <ParticipantPanel participants={allParticipants} />}
        </div>

        <SimulatedNotice />

        {/* Thanh điều khiển cố định ở đáy màn hình để luôn bấm được trên mobile */}
        <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap justify-center gap-2 border-t border-ulc-border bg-ulc-surface/95 px-4 py-3 backdrop-blur dark:border-ulc-dark-border dark:bg-ulc-dark-surface/95 sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
          <ControlButton
            compact
            icon={media.isMicOn ? Mic : MicOff}
            label={media.isMicOn ? 'Tắt mic' : 'Bật mic'}
            tone={media.isMicOn ? 'active' : 'danger'}
            pressed={media.isMicOn}
            onClick={() => toggleMedia('isMicOn')}
          />
          <ControlButton
            compact
            icon={media.isCameraOn ? Video : VideoOff}
            label={media.isCameraOn ? 'Tắt camera' : 'Bật camera'}
            tone={media.isCameraOn ? 'active' : 'danger'}
            pressed={media.isCameraOn}
            onClick={() => toggleMedia('isCameraOn')}
          />
          <ControlButton
            compact
            icon={MonitorUp}
            label={shareLabel}
            tone={media.isSharingScreen ? 'active' : 'neutral'}
            pressed={media.isSharingScreen}
            disabled={isOtherSharing && !media.isSharingScreen}
            onClick={handleToggleShare}
          />
          <ControlButton
            compact
            icon={Hand}
            label={media.isHandRaised ? 'Hạ tay' : 'Giơ tay'}
            tone={media.isHandRaised ? 'active' : 'neutral'}
            pressed={media.isHandRaised}
            onClick={() => toggleMedia('isHandRaised')}
          />
          <ControlButton
            compact
            icon={Users}
            label="Thành viên"
            tone={isPanelOpen ? 'active' : 'neutral'}
            pressed={isPanelOpen}
            onClick={() => setIsPanelOpen((open) => !open)}
          />
          <ControlButton
            compact
            icon={LogOut}
            label="Rời cuộc họp"
            tone={canEndMeeting ? 'neutral' : 'danger'}
            onClick={handleLeave}
            disabled={isBusy}
          />
          {canEndMeeting && (
            <ControlButton
              compact
              icon={PhoneOff}
              label="Kết thúc cuộc họp"
              tone="danger"
              onClick={() => setShowEndDialog(true)}
              disabled={isBusy}
            />
          )}
        </div>
      </div>
    )
  }

  function renderLeft() {
    const isEnded = leftReason === LEFT_REASON.ENDED
    return (
      <div className="ulc-card mx-auto flex w-full max-w-xl flex-col items-start gap-3 p-6">
        <h2 className={`text-xl font-semibold ${STRONG_TEXT_CLASS}`}>
          {isEnded ? 'Cuộc họp đã kết thúc' : 'Bạn đã rời cuộc họp'}
        </h2>
        <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
          Thời lượng cuộc họp: {formatElapsed(elapsedSeconds)}
        </p>
        {!isEnded && (
          <p className={`text-xs ${MUTED_TEXT_CLASS}`}>
            Cuộc họp vẫn tiếp tục với các thành viên còn lại.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="ulc-btn-primary"
            onClick={handleRejoin}
          >
            {isEnded ? 'Mở cuộc họp mới' : 'Vào lại cuộc họp'}
          </button>
          <Link to={`/rooms/${roomId}`} className="ulc-btn-secondary">
            Quay lại phòng học
          </Link>
        </div>
      </div>
    )
  }

  function renderContent() {
    if (loadState === 'loading') return <MeetingSkeleton />

    if (loadState === 'error') {
      const isUnauthorized = loadError?.status === 401
      return (
        <div role="alert" className="ulc-card flex flex-col items-start gap-3 p-6">
          <p className="text-sm text-ulc-danger dark:text-ulc-dark-danger">
            {loadError?.message || 'Không thể tải phòng họp.'}
          </p>
          <div className="flex flex-wrap gap-2">
            {isUnauthorized && (
              <Link to={loginPath} className="ulc-btn-primary">
                Đăng nhập lại
              </Link>
            )}
            {!isUnauthorized && loadError?.status !== 404 && (
              <button
                type="button"
                className="ulc-btn-primary"
                onClick={reload}
              >
                Thử lại
              </button>
            )}
            <Link to="/rooms" className="ulc-btn-secondary">
              Về danh sách phòng
            </Link>
          </div>
        </div>
      )
    }

    if (stage === STAGE.IN_CALL) return renderInCall()
    if (stage === STAGE.LEFT) return renderLeft()
    return renderLobby()
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold uppercase tracking-wider text-ulc-primary dark:text-ulc-dark-accent">
            Phòng học / Video call
          </p>
          <h1
            className={`text-3xl font-bold leading-tight ${STRONG_TEXT_CLASS}`}
          >
            Video call nhóm
          </h1>
          <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
            {meeting ? meeting.roomName : 'Phòng họp mô phỏng của nhóm.'}
          </p>
        </div>
        <Link
          to={`/rooms/${roomId}`}
          className="ulc-btn-secondary px-3 py-2 text-xs"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Quay lại phòng học</span>
        </Link>
      </header>

      {actionError && (
        <div role="alert" className={ERROR_BOX_CLASS}>
          <span>{actionError.message}</span>
          {actionError.status === 401 && (
            <Link to={loginPath} className="ulc-btn-secondary px-3 py-2 text-xs">
              Đăng nhập lại
            </Link>
          )}
        </div>
      )}

      {renderContent()}

      {showEndDialog && (
        <EndMeetingDialog
          isBusy={isBusy}
          onConfirm={handleEndMeeting}
          onCancel={() => setShowEndDialog(false)}
        />
      )}
    </div>
  )
}