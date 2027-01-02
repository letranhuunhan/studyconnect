import {
  AtSign,
  MoreHorizontal,
  Pin,
  PinOff,
  Reply,
  Trash2,
  Video,
  X,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useNavigate } from 'react-router-dom'
import useGroupChatSocket from '../hooks/useGroupChatSocket'
import ReportButton from './ReportModal'
import {
  deleteGroupMessage,
  fetchGroupMessages,
  getRemainingDeleteSeconds,
  sendGroupMessage,
} from '../services/groupChatApi'

const ROLE_LABELS = { Leader: 'Trưởng nhóm', ViceLeader: 'Phó nhóm' }
const ACCESS_ERRORS = ['NOT_GROUP_MEMBER', 'GROUP_NOT_ACCESSIBLE']
const STATUS_LABELS = {
  online: 'Trực tuyến',
  connecting: 'Đang kết nối...',
  offline: 'Đang kết nối lại...',
}
const ONE_HOUR_MS = 60 * 60 * 1000
const REPLY_PREFIX_RE = /^\[\[reply:([^|\]]*)\|([^\]]*)\]\]\n?/

const getId = (m) => String(m?.messageId ?? m?.message_id ?? m?.id ?? '')
const getSenderId = (m) => String(m?.senderId ?? m?.sender_id ?? m?.userId ?? '')
const getSenderName = (m) =>
  m?.senderName ?? m?.sender_name ?? m?.fullName ?? 'Thành viên'
const getTime = (m) => new Date(m?.createdAt ?? m?.created_at).getTime() || 0
const isDeleted = (m) =>
  Boolean(m?.isDeleted ?? m?.is_deleted ?? m?.deletedAt ?? m?.deleted_at)
const toList = (data) =>
  Array.isArray(data) ? data : (data?.messages ?? data?.items ?? [])

function encodeReplyContent(replyTo, text) {
  if (!replyTo) return text
  const safeName = String(replyTo.senderName || 'Thành viên')
    .replaceAll('[', '(')
    .replaceAll(']', ')')
    .replaceAll('|', ' ')
    .slice(0, 60)
  const rawSnippet = parseMessageContent(replyTo.content).body || 'Tin nhắn'
  const safeSnippet = rawSnippet
    .replace(/\s+/g, ' ')
    .replaceAll('[', '(')
    .replaceAll(']', ')')
    .replaceAll('|', ' ')
    .slice(0, 80)
  return `[[reply:${safeName}|${safeSnippet}]]\n${text}`
}

function parseMessageContent(rawContent) {
  const text = String(rawContent ?? '')
  const match = text.match(REPLY_PREFIX_RE)
  if (!match) return { reply: null, body: text }
  return {
    reply: { senderName: match[1] || 'Thành viên', snippet: match[2] || '' },
    body: text.slice(match[0].length),
  }
}

function loadPinnedMessages(groupId) {
  if (!groupId) return []
  try {
    const raw = window.localStorage.getItem(`studyconnect_pinned_msgs_${groupId}`)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function savePinnedMessages(groupId, pinnedList) {
  if (!groupId) return
  try {
    window.localStorage.setItem(
      `studyconnect_pinned_msgs_${groupId}`,
      JSON.stringify(pinnedList),
    )
  } catch {
    // ignore storage errors
  }
}

// Gộp theo messageId (chống trùng), tin đã thu hồi không được "sống lại"
function mergeMessages(prev, incoming) {
  const map = new Map(prev.map((m) => [getId(m), m]))
  incoming.forEach((m) => {
    const id = getId(m)
    if (!id) return
    const old = map.get(id)
    const next = { ...old, ...m }
    if ((old && isDeleted(old)) || isDeleted(next)) {
      Object.assign(next, {
        isDeleted: true,
        deletedAt: old?.deletedAt ?? next.deletedAt ?? next.deleted_at ?? null,
        content: null,
        canDelete: false,
      })
    }
    map.set(id, next)
  })
  return [...map.values()].sort((a, b) => getTime(a) - getTime(b))
}

function formatTime(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
}

function formatDividerLabel(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const now = new Date()
  const timeStr = date.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  })
  const dateKey = date.toDateString()
  const todayKey = now.toDateString()
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)

  if (dateKey === todayKey) return `Hôm nay, ${timeStr}`
  if (dateKey === yesterday.toDateString()) return `Hôm qua, ${timeStr}`
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const year = date.getFullYear()
  return `${day}/${month}/${year} · ${timeStr}`
}

function shouldShowTimeDivider(prevMsg, currMsg) {
  if (!prevMsg) return true
  const prevTime = getTime(prevMsg)
  const currTime = getTime(currMsg)
  if (!prevTime || !currTime) return false
  const prevDate = new Date(prevTime).toDateString()
  const currDate = new Date(currTime).toDateString()
  if (prevDate !== currDate) return true
  return currTime - prevTime >= ONE_HOUR_MS
}

function renderMessageWithMentions(text, mine, mentionNames) {
  if (!text) return null
  if (!mentionNames || mentionNames.length === 0) {
    return text.split(/(@[\p{L}\p{N}_]+)/gu).map((part, idx) =>
      part.startsWith('@') ? (
        <span
          key={idx}
          className={`font-semibold ${
            mine
              ? 'text-amber-200 underline decoration-amber-200/60'
              : 'text-ulc-primary dark:text-ulc-dark-accent'
          }`}
        >
          {part}
        </span>
      ) : (
        part
      ),
    )
  }

  const escaped = mentionNames
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const regex = new RegExp(`(@(?:${escaped.join('|')})|@[\\p{L}\\p{N}_]+)`, 'gu')

  return text.split(regex).map((part, idx) =>
    part.startsWith('@') ? (
      <span
        key={idx}
        className={`rounded px-0.5 font-semibold ${
          mine
            ? 'bg-white/20 text-amber-100'
            : 'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
        }`}
      >
        {part}
      </span>
    ) : (
      part
    ),
  )
}

function Avatar({ msg }) {
  const [broken, setBroken] = useState(false)
  const src = msg.senderAvatarUrl
  if (src && !broken) {
    return (
      <img
        src={src}
        alt=""
        onError={() => setBroken(true)}
        className="h-8 w-8 shrink-0 rounded-full object-cover"
      />
    )
  }
  const initials =
    String(getSenderName(msg) ?? '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(-2)
      .map((word) => word[0])
      .join('')
      .toUpperCase() || 'TV'
  return (
    <div
      aria-hidden="true"
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ulc-muted text-xs font-semibold text-ulc-text dark:bg-ulc-dark-muted dark:text-ulc-dark-text"
    >
      {initials}
    </div>
  )
}

function RecallMenuItem({ msg, busy, onRecall, onClose, windowMinutes }) {
  const [now, setNow] = useState(() => Date.now())
  const seconds = getRemainingDeleteSeconds(msg, now, windowMinutes)
  const active = seconds > 0

  useEffect(() => {
    if (!active) return undefined
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [active])

  if (!active) return null
  return (
    <button
      type="button"
      role="menuitem"
      disabled={busy}
      onClick={() => {
        onClose()
        onRecall(msg)
      }}
      className="flex w-full items-center justify-between gap-2 rounded-ulc-sm px-2.5 py-2 text-left text-xs font-medium text-ulc-danger transition-colors hover:bg-ulc-danger-bg/70 disabled:opacity-50 dark:text-ulc-dark-danger dark:hover:bg-ulc-dark-danger-bg/70"
    >
      <span className="inline-flex items-center gap-2">
        <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{busy ? 'Đang thu hồi...' : 'Thu hồi'}</span>
      </span>
      <span className="tabular-nums text-[10px] opacity-80">
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
      </span>
    </button>
  )
}

function GroupChat({
  groupId,
  currentUserId,
  members = [],
  onOpenVideoCall,
  onMessagesSeen,
  pollIntervalMs = 5000,
}) {
  const navigate = useNavigate()
  const [viewState, setViewState] = useState(groupId ? 'loading' : 'ready')
  const [messages, setMessages] = useState([])
  const [page, setPage] = useState({ hasMore: false, cursor: null })
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [deletingId, setDeletingId] = useState('')
  const [banner, setBanner] = useState(null)
  const [revoked, setRevoked] = useState(false)
  const [typers, setTypers] = useState({})
  const [reloadKey, setReloadKey] = useState(0)

  const [openMenuId, setOpenMenuId] = useState(null)
  const [replyTarget, setReplyTarget] = useState(null)
  const [pinnedList, setPinnedList] = useState(() => loadPinnedMessages(groupId))
  const [highlightId, setHighlightId] = useState(null)
  const [mentionQuery, setMentionQuery] = useState(null)

  const listRef = useRef(null)
  const textareaRef = useRef(null)
  const nearBottomRef = useRef(true)
  const prependHeightRef = useRef(null)
  const lastTypingRef = useRef(0)
  const typingTimersRef = useRef({})
  const messagesAreaRef = useRef(null)

  // Danh sách thành viên để gợi ý @tag và highlight
  const knownMembers = useMemo(() => {
    const map = new Map()
    members.forEach((m) => {
      const id = String(m.id ?? m.userId ?? '')
      const name = m.fullName || m.name || ''
      if (id && name) map.set(id, { id, fullName: name })
    })
    messages.forEach((m) => {
      const id = getSenderId(m)
      const name = getSenderName(m)
      if (id && name && !map.has(id)) map.set(id, { id, fullName: name })
    })
    return [...map.values()]
  }, [members, messages])

  const mentionNames = useMemo(
    () => knownMembers.map((m) => m.fullName),
    [knownMembers],
  )

  const mentionSuggestions = useMemo(() => {
    if (mentionQuery === null) return []
    const q = mentionQuery.trim().toLowerCase()
    return knownMembers
      .filter(
        (m) =>
          m.id !== String(currentUserId) &&
          (!q || m.fullName.toLowerCase().includes(q)),
      )
      .slice(0, 6)
  }, [mentionQuery, knownMembers, currentUserId])

  const pinnedIds = useMemo(
    () => new Set(pinnedList.map((p) => p.id)),
    [pinnedList],
  )

  // Đóng menu dấu 3 chấm khi click ra ngoài / Esc
  useEffect(() => {
    if (!openMenuId) return undefined
    const handleOutside = (event) => {
      if (
        messagesAreaRef.current &&
        !messagesAreaRef.current.contains(event.target)
      ) {
        setOpenMenuId(null)
      }
    }
    const handleEsc = (event) => {
      if (event.key === 'Escape') setOpenMenuId(null)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleEsc)
    }
  }, [openMenuId])

  const showError = useCallback(
    (message) =>
      setBanner({ type: 'error', message: message || 'Đã có lỗi xảy ra.' }),
    [],
  )
  const add = useCallback(
    (items) => setMessages((prev) => mergeMessages(prev, items)),
    [],
  )
  const block = useCallback(() => {
    setRevoked(true)
    setMessages([])
  }, [])
  const clearTyper = useCallback((id) => {
    window.clearTimeout(typingTimersRef.current[id])
    delete typingTimersRef.current[id]
    setTypers((prev) => {
      if (!(id in prev)) return prev
      const next = { ...prev }
      delete next[id]
      return next
    })
  }, [])
  const markDeleted = useCallback(
    (data) => {
      const id = getId(data)
      if (!id) return
      const deletedAt = data?.deletedAt ?? new Date().toISOString()
      setMessages((prev) =>
        prev.map((m) =>
          getId(m) === id
            ? { ...m, isDeleted: true, content: null, deletedAt, canDelete: false }
            : m,
        ),
      )
      setPinnedList((prev) => {
        if (!prev.some((p) => p.id === id)) return prev
        const next = prev.filter((p) => p.id !== id)
        savePinnedMessages(groupId, next)
        return next
      })
    },
    [groupId],
  )

  const sync = useCallback(
    async ({ silent = false } = {}) => {
      try {
        const list = toList(await fetchGroupMessages(groupId))
        add(list)
        onMessagesSeen?.()
      } catch (err) {
        if (err?.status === 403 && ACCESS_ERRORS.includes(err.errorCode)) {
          block()
        } else if (!silent) {
          showError(err?.message)
        }
      }
    },
    [groupId, add, block, showError, onMessagesSeen],
  )

  useEffect(() => {
    if (!groupId) return undefined
    const controller = new AbortController()
    fetchGroupMessages(groupId, { signal: controller.signal })
      .then((data) => {
        add(toList(data))
        setPage({
          hasMore: Boolean(data?.hasMore),
          cursor: data?.nextBeforeCursor,
          windowMinutes: data?.deleteWindowMinutes,
        })
        setViewState('ready')
        onMessagesSeen?.()
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return
        if (ACCESS_ERRORS.includes(err?.errorCode)) block()
        else {
          showError(err?.message)
          setViewState('error')
        }
      })
    return () => controller.abort()
  }, [groupId, reloadKey, add, block, showError, onMessagesSeen])

  const { status, emitTyping } = useGroupChatSocket(revoked ? null : groupId, {
    onJoined: (history) => {
      add(history)
      onMessagesSeen?.()
    },
    onMessage: (msg) => {
      add([msg])
      clearTyper(getSenderId(msg))
      onMessagesSeen?.()
    },
    onDeleted: markDeleted,
    onRevoked: block,
    onError: (data) => {
      if (ACCESS_ERRORS.includes(data?.errorCode)) block()
      else showError(data?.message)
    },
    onTyping: (data) => {
      const id = String(data?.senderId ?? '')
      if (!id || id === String(currentUserId)) return
      if (data?.isTyping === false) {
        clearTyper(id)
        return
      }
      window.clearTimeout(typingTimersRef.current[id])
      const name = data.senderName ?? 'Một thành viên'
      setTypers((prev) => ({ ...prev, [id]: name }))
      typingTimersRef.current[id] = window.setTimeout(
        () => clearTyper(id),
        3000,
      )
    },
  })

  useEffect(() => {
    const timers = typingTimersRef.current
    return () => Object.values(timers).forEach(window.clearTimeout)
  }, [])

  useEffect(() => {
    if (
      status === 'online' ||
      revoked ||
      viewState !== 'ready' ||
      !pollIntervalMs
    ) {
      return undefined
    }
    const timer = window.setInterval(
      () => void sync({ silent: true }),
      pollIntervalMs,
    )
    return () => window.clearInterval(timer)
  }, [status, revoked, viewState, pollIntervalMs, sync])

  useLayoutEffect(() => {
    const el = listRef.current
    if (!el) return
    if (prependHeightRef.current !== null) {
      el.scrollTop += el.scrollHeight - prependHeightRef.current
      prependHeightRef.current = null
    } else if (nearBottomRef.current) {
      el.scrollTop = el.scrollHeight
    }
  }, [messages])

  const loadOlder = async () => {
    setLoadingOlder(true)
    try {
      const data = await fetchGroupMessages(groupId, { before: page.cursor })
      prependHeightRef.current = listRef.current?.scrollHeight ?? null
      add(toList(data))
      setPage((prev) => ({
        ...prev,
        hasMore: Boolean(data?.hasMore),
        cursor: data?.nextBeforeCursor,
      }))
    } catch (err) {
      showError(err?.message)
    } finally {
      setLoadingOlder(false)
    }
  }

  const handleTogglePin = (msg) => {
    const id = getId(msg)
    if (!id) return
    const { body } = parseMessageContent(msg.content)
    setPinnedList((prev) => {
      const exists = prev.some((p) => p.id === id)
      const next = exists
        ? prev.filter((p) => p.id !== id)
        : [
            {
              id,
              senderName: getSenderName(msg),
              snippet: (body || '').replace(/\s+/g, ' ').slice(0, 90),
            },
            ...prev.filter((p) => p.id !== id),
          ].slice(0, 5)
      savePinnedMessages(groupId, next)
      return next
    })
  }

  const handleTagMember = (name) => {
    const tag = `@${name} `
    setDraft((prev) => {
      if (mentionQuery !== null) {
        return prev.replace(/@([^\n@]*)$/, tag)
      }
      return prev && !prev.endsWith(' ') ? `${prev} ${tag}` : `${prev}${tag}`
    })
    setMentionQuery(null)
    window.setTimeout(() => textareaRef.current?.focus(), 0)
  }

  const handleStartReply = (msg) => {
    setReplyTarget({
      id: getId(msg),
      senderName: getSenderName(msg),
      content: msg.content,
    })
    window.setTimeout(() => textareaRef.current?.focus(), 0)
  }

  const scrollToMessage = (id) => {
    const el = document.getElementById(`chat-msg-${id}`)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setHighlightId(id)
    window.setTimeout(() => setHighlightId((cur) => (cur === id ? null : cur)), 1800)
  }

  const handleSend = async (e) => {
    e.preventDefault()
    const rawText = draft.trim()
    if (!rawText || sending || !groupId) return
    const finalContent = encodeReplyContent(replyTarget, rawText)
    setSending(true)
    setBanner(null)
    try {
      const created = await sendGroupMessage(groupId, finalContent)
      setDraft('')
      setReplyTarget(null)
      setMentionQuery(null)
      lastTypingRef.current = 0
      emitTyping(false)
      nearBottomRef.current = true
      if (getId(created)) add([created])
      else await sync()
      onMessagesSeen?.()
    } catch (err) {
      showError(err?.message)
    } finally {
      setSending(false)
    }
  }

  const handleRecall = async (msg) => {
    const id = getId(msg)
    if (!id || deletingId) return
    setDeletingId(id)
    setBanner(null)
    try {
      await deleteGroupMessage(groupId, id)
      markDeleted({ messageId: id })
    } catch (err) {
      if (err?.errorCode === 'MESSAGE_DELETE_WINDOW_EXPIRED') {
        setMessages((prev) =>
          prev.map((m) => (getId(m) === id ? { ...m, canDelete: false } : m)),
        )
      }
      showError(err?.message)
    } finally {
      setDeletingId('')
    }
  }

  const openVideoCall = () => {
    if (!groupId) return
    if (onOpenVideoCall) {
      onOpenVideoCall(groupId)
    } else {
      navigate(`/rooms/${encodeURIComponent(groupId)}/call`)
    }
  }

  if (revoked) {
    return (
      <div className="ulc-card rounded-xl border border-ulc-border p-6 text-center text-sm dark:border-ulc-dark-border">
        Bạn không còn quyền truy cập cuộc trò chuyện của phòng này.
      </div>
    )
  }

  const typingNames = Object.values(typers)
  const latestPinned = pinnedList[0] ?? null
  const statusBadgeClass =
    status === 'online'
      ? 'bg-ulc-success-bg text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success'
      : status === 'connecting'
        ? 'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
        : 'bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning'

  return (
    <div className="ulc-card flex flex-col gap-3 p-5 sm:p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ulc-border pb-3.5 dark:border-ulc-dark-border">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-lg font-bold text-ulc-text dark:text-ulc-dark-text">
            # Thảo luận chung
          </h2>
          {status !== 'online' && (
            <span
              role="status"
              className={`inline-flex items-center rounded-ulc-badge px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass}`}
            >
              {STATUS_LABELS[status]}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={openVideoCall}
          disabled={!groupId}
          className="ulc-btn-primary px-4 py-2 text-xs"
        >
          <Video className="h-4 w-4" aria-hidden="true" />
          <span>Video call</span>
        </button>
      </div>

      {/* Thanh tin nhắn đã ghim */}
      {latestPinned && (
        <div className="flex items-center justify-between gap-2 rounded-ulc-md border border-ulc-primary/25 bg-ulc-accent-soft/55 px-3 py-2 text-xs dark:border-ulc-dark-accent/25 dark:bg-ulc-dark-accent-soft/45">
          <button
            type="button"
            onClick={() => scrollToMessage(latestPinned.id)}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
          >
            <Pin
              className="h-3.5 w-3.5 shrink-0 text-ulc-primary dark:text-ulc-dark-accent"
              aria-hidden="true"
            />
            <span className="min-w-0 truncate text-ulc-text dark:text-ulc-dark-text">
              <strong className="font-semibold">
                {latestPinned.senderName}:
              </strong>{' '}
              {latestPinned.snippet}
            </span>
            {pinnedList.length > 1 && (
              <span className="shrink-0 rounded-ulc-badge bg-ulc-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-ulc-primary dark:bg-ulc-dark-accent/20 dark:text-ulc-dark-accent">
                +{pinnedList.length - 1}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              const next = pinnedList.filter((p) => p.id !== latestPinned.id)
              setPinnedList(next)
              savePinnedMessages(groupId, next)
            }}
            title="Bỏ ghim tin nhắn"
            aria-label="Bỏ ghim tin nhắn"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ulc-secondary hover:bg-white/60 hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {banner && (
        <div
          role="alert"
          className={`flex items-center justify-between gap-3 rounded-ulc-md border px-3.5 py-2.5 text-sm ${
            banner.type === 'error'
              ? 'border-ulc-danger/30 bg-ulc-danger-bg text-ulc-danger dark:border-ulc-dark-danger/35 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger'
              : 'border-ulc-border bg-ulc-muted text-ulc-text dark:border-ulc-dark-border dark:bg-ulc-dark-muted dark:text-ulc-dark-text'
          }`}
        >
          <span>{banner.message}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-semibold underline-offset-2 hover:underline"
          >
            Đóng
          </button>
        </div>
      )}

      <div
        ref={(node) => {
          listRef.current = node
          messagesAreaRef.current = node
        }}
        onScroll={(e) => {
          const el = e.currentTarget
          nearBottomRef.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 80
        }}
        className="max-h-[460px] min-h-[260px] space-y-3 overflow-y-auto pr-1"
      >
        {viewState === 'loading' && (
          <p className="py-10 text-center text-sm text-ulc-secondary dark:text-ulc-dark-secondary">
            Đang tải tin nhắn...
          </p>
        )}
        {viewState === 'error' && (
          <button
            type="button"
            onClick={() => {
              setBanner(null)
              setViewState('loading')
              setReloadKey((k) => k + 1)
            }}
            className="mx-auto block rounded-md bg-ulc-primary px-3 py-1.5 text-xs text-white"
          >
            Thử lại
          </button>
        )}
        {page.hasMore && (
          <button
            type="button"
            disabled={loadingOlder}
            onClick={() => void loadOlder()}
            className="mx-auto block text-xs font-medium hover:underline disabled:opacity-50"
          >
            {loadingOlder ? 'Đang tải...' : 'Tải tin nhắn cũ hơn'}
          </button>
        )}
        {viewState === 'ready' && messages.length === 0 && (
          <p className="py-10 text-center text-sm text-ulc-secondary dark:text-ulc-dark-secondary">
            Chưa có tin nhắn nào. Hãy bắt đầu cuộc trò chuyện.
          </p>
        )}

        {messages.map((msg, idx) => {
          const msgId = getId(msg)
          const mine =
            currentUserId != null && getSenderId(msg) === String(currentUserId)
          const deleted = isDeleted(msg)
          const role = ROLE_LABELS[msg.senderGroupRole]
          const prevMsg = idx > 0 ? messages[idx - 1] : null
          const showDivider = shouldShowTimeDivider(prevMsg, msg)
          const isPinned = pinnedIds.has(msgId)
          const isMenuOpen = openMenuId === msgId
          const parsed = deleted
            ? { reply: null, body: '' }
            : parseMessageContent(msg.content)

          return (
            <div key={msgId} className="space-y-3">
              {/* Vạch ngang phân cách ngày/giờ kiểu Zalo (mỗi 1 tiếng hoặc đổi ngày) */}
              {showDivider && (
                <div className="flex items-center gap-3 py-1">
                  <div className="h-px flex-1 bg-ulc-border/80 dark:bg-ulc-dark-border/80" />
                  <span className="shrink-0 rounded-full bg-ulc-muted/80 px-2.5 py-0.5 text-[11px] font-medium text-ulc-secondary dark:bg-ulc-dark-muted/80 dark:text-ulc-dark-secondary">
                    {formatDividerLabel(msg.createdAt ?? msg.created_at)}
                  </span>
                  <div className="h-px flex-1 bg-ulc-border/80 dark:bg-ulc-dark-border/80" />
                </div>
              )}

              <div
                id={`chat-msg-${msgId}`}
                className={`group flex gap-2 rounded-xl px-1 py-0.5 transition-colors ${
                  highlightId === msgId
                    ? 'bg-ulc-accent-soft/60 dark:bg-ulc-dark-accent-soft/50'
                    : ''
                } ${mine ? 'flex-row-reverse' : ''}`}
              >
                <Avatar msg={msg} />
                <div
                  className={`flex max-w-[78%] flex-col ${mine ? 'items-end' : 'items-start'}`}
                >
                  <div className="mb-1 flex items-center gap-2 text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
                    <span className="font-semibold text-ulc-text dark:text-ulc-dark-text">
                      {getSenderName(msg)}
                    </span>
                    {role && (
                      <span className="rounded-ulc-badge bg-ulc-accent-soft px-2 py-0.5 text-[11px] font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                        {role}
                      </span>
                    )}
                    <span className="text-[11px]">
                      {formatTime(msg.createdAt ?? msg.created_at)}
                    </span>
                    {isPinned && (
                      <Pin
                        className="h-3 w-3 text-ulc-primary dark:text-ulc-dark-accent"
                        aria-label="Tin nhắn đã ghim"
                      />
                    )}
                  </div>

                  <div
                    className={`flex items-center gap-1.5 ${mine ? 'flex-row-reverse' : ''}`}
                  >
                    <div
                      className={`whitespace-pre-wrap break-words rounded-ulc-card px-4 py-2.5 text-sm leading-[20px] [overflow-wrap:anywhere] ${
                        deleted
                          ? 'border border-dashed border-ulc-border bg-ulc-muted/50 italic text-ulc-secondary dark:border-ulc-dark-border dark:bg-ulc-dark-muted/50 dark:text-ulc-dark-secondary'
                          : mine
                            ? 'bg-ulc-primary text-white'
                            : 'border border-ulc-border bg-ulc-muted text-ulc-text dark:border-ulc-dark-border dark:bg-ulc-dark-muted dark:text-ulc-dark-text'
                      }`}
                    >
                      {deleted ? (
                        'Tin nhắn đã được thu hồi'
                      ) : (
                        <>
                          {parsed.reply && (
                            <div
                              className={`mb-1.5 rounded-lg border-l-2 px-2.5 py-1 text-xs ${
                                mine
                                  ? 'border-white/70 bg-white/15 text-white/90'
                                  : 'border-ulc-primary bg-ulc-surface/60 text-ulc-secondary dark:border-ulc-dark-accent dark:bg-ulc-dark-surface/60 dark:text-ulc-dark-secondary'
                              }`}
                            >
                              <p className="font-semibold">
                                {parsed.reply.senderName}
                              </p>
                              <p className="line-clamp-1 opacity-90">
                                {parsed.reply.snippet}
                              </p>
                            </div>
                          )}
                          <span>
                            {renderMessageWithMentions(
                              parsed.body,
                              mine,
                              mentionNames,
                            )}
                          </span>
                        </>
                      )}
                    </div>

                    {/* Menu dấu 3 chấm gom toàn bộ chức năng */}
                    {!deleted && msgId && (
                      <div className="relative shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setOpenMenuId((prev) =>
                              prev === msgId ? null : msgId,
                            )
                          }
                          title="Tùy chọn tin nhắn"
                          aria-label="Tùy chọn tin nhắn"
                          aria-haspopup="menu"
                          aria-expanded={isMenuOpen}
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-ulc-secondary transition-opacity hover:bg-ulc-muted hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted dark:hover:text-ulc-dark-text ${
                            isMenuOpen
                              ? 'opacity-100 bg-ulc-muted dark:bg-ulc-dark-muted'
                              : 'opacity-60 group-hover:opacity-100'
                          }`}
                        >
                          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                        </button>

                        {isMenuOpen && (
                          <div
                            role="menu"
                            className={`liquid-popover ulc-card absolute z-30 w-44 p-1.5 shadow-xl ${
                              mine ? 'right-0' : 'left-0'
                            } ${idx >= messages.length - 2 && messages.length > 2 ? 'bottom-full mb-1.5' : 'top-full mt-1.5'}`}
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuId(null)
                                handleStartReply(msg)
                              }}
                              className="flex w-full items-center gap-2 rounded-ulc-sm px-2.5 py-2 text-left text-xs font-medium text-ulc-text transition-colors hover:bg-ulc-muted/80 dark:text-ulc-dark-text dark:hover:bg-ulc-dark-muted/80"
                            >
                              <Reply className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>Trả lời</span>
                            </button>

                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuId(null)
                                handleTogglePin(msg)
                              }}
                              className="flex w-full items-center gap-2 rounded-ulc-sm px-2.5 py-2 text-left text-xs font-medium text-ulc-text transition-colors hover:bg-ulc-muted/80 dark:text-ulc-dark-text dark:hover:bg-ulc-dark-muted/80"
                            >
                              {isPinned ? (
                                <>
                                  <PinOff className="h-3.5 w-3.5 shrink-0 text-ulc-warning dark:text-ulc-dark-warning" aria-hidden="true" />
                                  <span>Bỏ ghim</span>
                                </>
                              ) : (
                                <>
                                  <Pin className="h-3.5 w-3.5 shrink-0 text-ulc-primary dark:text-ulc-dark-accent" aria-hidden="true" />
                                  <span>Ghim tin nhắn</span>
                                </>
                              )}
                            </button>

                            {mine && (
                              <RecallMenuItem
                                windowMinutes={page.windowMinutes}
                                msg={msg}
                                busy={deletingId === msgId}
                                onRecall={handleRecall}
                                onClose={() => setOpenMenuId(null)}
                              />
                            )}

                            {!mine && (
                              <>
                                <div className="my-1 border-t border-ulc-border/70 dark:border-ulc-dark-border/70" />
                                <ReportButton
                                  targetType="Message"
                                  targetId={msgId}
                                  targetLabel={`Tin nhắn của ${getSenderName(msg)}`}
                                  label="Báo cáo"
                                  className="flex w-full items-center gap-2 rounded-ulc-sm px-2.5 py-2 text-left text-xs font-medium text-ulc-danger transition-colors hover:bg-ulc-danger-bg/70 dark:text-ulc-dark-danger dark:hover:bg-ulc-dark-danger-bg/70"
                                />
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <p className="h-4 text-xs italic text-ulc-secondary dark:text-ulc-dark-secondary">
        {typingNames.length > 0 && `${typingNames.join(', ')} đang nhập...`}
      </p>

      {/* Xem trước trích dẫn đang trả lời */}
      {replyTarget && (
        <div className="flex items-center justify-between gap-2 rounded-ulc-md border border-ulc-primary/25 bg-ulc-accent-soft/45 px-3 py-2 text-xs dark:border-ulc-dark-accent/25 dark:bg-ulc-dark-accent-soft/35">
          <div className="min-w-0 flex-1 border-l-2 border-ulc-primary pl-2.5 dark:border-ulc-dark-accent">
            <p className="font-semibold text-ulc-primary dark:text-ulc-dark-accent">
              Đang trả lời {replyTarget.senderName}
            </p>
            <p className="truncate text-ulc-secondary dark:text-ulc-dark-secondary">
              {parseMessageContent(replyTarget.content).body}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setReplyTarget(null)}
            aria-label="Hủy trả lời"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ulc-secondary hover:bg-white/60 hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Popup gợi ý @Tag thành viên */}
      <div className="relative">
        {mentionSuggestions.length > 0 && (
          <div className="liquid-popover ulc-card absolute bottom-full left-0 z-30 mb-2 w-64 overflow-hidden p-1.5 shadow-xl">
            {mentionSuggestions.map((member) => (
              <button
                key={member.id}
                type="button"
                onClick={() => handleTagMember(member.fullName)}
                className="flex w-full items-center gap-2 rounded-ulc-sm px-2.5 py-2 text-left text-xs font-medium text-ulc-text transition-colors hover:bg-ulc-muted/80 dark:text-ulc-dark-text dark:hover:bg-ulc-dark-muted/80"
              >
                <AtSign className="h-3.5 w-3.5 shrink-0 text-ulc-primary dark:text-ulc-dark-accent" />
                <span className="truncate">{member.fullName}</span>
              </button>
            ))}
          </div>
        )}

        <form
          onSubmit={handleSend}
          className="flex gap-2 border-t border-ulc-border pt-3 dark:border-ulc-dark-border"
        >
          <textarea
            ref={textareaRef}
            rows={1}
            aria-label="Tin nhắn"
            onKeyDown={(e) => {
              if (e.key === 'Escape' && mentionSuggestions.length > 0) {
                setMentionQuery(null)
                return
              }
              if (
                e.key === 'Enter' &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault()
                e.currentTarget.form?.requestSubmit()
              }
            }}
            value={draft}
            maxLength={2000}
            onChange={(e) => {
              const nextValue = e.target.value
              setDraft(nextValue)
              const match = nextValue.match(/@([^\n@]*)$/)
              setMentionQuery(match ? match[1] : null)
              if (!nextValue.trim()) {
                lastTypingRef.current = 0
                emitTyping(false)
              } else if (Date.now() - lastTypingRef.current > 2000) {
                lastTypingRef.current = Date.now()
                emitTyping(true)
              }
            }}
            placeholder="Nhập tin nhắn (gõ @ để tag thành viên)..."
            className="ulc-input min-w-0 flex-1 resize-none"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim() || !groupId}
            className="ulc-btn-primary shrink-0 px-5 py-2.5"
          >
            {sending ? 'Đang gửi...' : 'Gửi'}
          </button>
        </form>
      </div>
    </div>
  )
}

// key theo groupId: đổi phòng là reset toàn bộ state
export default function GroupChatTab(props) {
  return <GroupChat key={props.groupId} {...props} />
}
