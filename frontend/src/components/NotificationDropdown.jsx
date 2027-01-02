import { Bell, CheckCheck, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  deleteAllNotifications,
  deleteNotification,
  fetchNotifications,
  fetchUnreadNotificationCount,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from '../services/notificationApi'

export default function NotificationDropdown() {
  const navigate = useNavigate()
  const containerRef = useRef(null)
  const abortRef = useRef(null)

  const [isOpen, setIsOpen] = useState(false)
  const [status, setStatus] = useState('loading') // 'loading' | 'ready' | 'empty' | 'error'
  const [items, setItems] = useState([])
  const [errorMsg, setErrorMsg] = useState('')
  const [isMarkingAll, setIsMarkingAll] = useState(false)
  const [isDeletingAll, setIsDeletingAll] = useState(false)

  const [unreadCount, setUnreadCount] = useState(0)

const loadNotifications = useCallback(() => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    fetchNotifications(controller.signal)
      .then(async ({ items: list, unreadCount: listUnread }) => {
        if (controller.signal.aborted) return
        const serverUnread =
          typeof listUnread === 'number'
            ? listUnread
            : await fetchUnreadNotificationCount(controller.signal, list)
        if (controller.signal.aborted) return

        setItems(list)
        setUnreadCount(serverUnread)
        setErrorMsg('')
        setStatus(list.length === 0 ? 'empty' : 'ready')
      })
      .catch((err) => {
        if (err?.name === 'AbortError' || controller.signal.aborted) return
        setErrorMsg(err?.message || 'Không thể tải danh sách thông báo.')
        setStatus('error')
      })
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    abortRef.current = controller

    fetchNotifications(controller.signal)
      .then(async ({ items: list, unreadCount: listUnread }) => {
        if (controller.signal.aborted) return
        const serverUnread =
          typeof listUnread === 'number'
            ? listUnread
            : await fetchUnreadNotificationCount(controller.signal, list)
        if (controller.signal.aborted) return

        setItems(list)
        setUnreadCount(serverUnread)
        setErrorMsg('')
        setStatus(list.length === 0 ? 'empty' : 'ready')
      })
      .catch((err) => {
        if (err?.name === 'AbortError' || controller.signal.aborted) return
        setErrorMsg(err?.message || 'Không thể tải danh sách thông báo.')
        setStatus('error')
      })

    return () => {
      controller.abort()
    }
  }, [])
  // Đóng dropdown khi click ra ngoài hoặc nhấn Escape
  useEffect(() => {
    if (!isOpen) return

    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false)
      }
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])


  const handleToggleOpen = () => {
    const nextOpen = !isOpen
    setIsOpen(nextOpen)
    if (nextOpen && (status === 'error' || status === 'empty')) {
      loadNotifications()
    }
  }
  const handleItemClick = async (item) => {
    const previousItems = items
    const previousUnread = unreadCount

    if (!item.isRead) {
      setItems((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)),
      )
      setUnreadCount((prev) => Math.max(0, prev - 1))

      try {
        const res = await markNotificationAsRead(item.id)
        if (typeof res?.unreadCount === 'number') {
          setUnreadCount(res.unreadCount)
        }
      } catch {
        setItems(previousItems)
        setUnreadCount(previousUnread)
      }
    }

    setIsOpen(false)
    if (item.linkUrl) {
      const targetUrl = String(item.linkUrl).replace(/^\/groups\//, '/rooms/')
      navigate(targetUrl)
    }
  }
  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || isMarkingAll) return
    const previousItems = items
    const previousUnread = unreadCount

    setIsMarkingAll(true)
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })))
    setUnreadCount(0)

    try {
      const res = await markAllNotificationsAsRead()
      setUnreadCount(res.unreadCount)
    } catch {
      setItems(previousItems)
      setUnreadCount(previousUnread)
    } finally {
      setIsMarkingAll(false)
    }
  }

  const handleDeleteItem = async (event, item) => {
    event.stopPropagation()
    const previousItems = items
    const previousUnread = unreadCount
    const previousStatus = status

    const nextItems = items.filter((n) => n.id !== item.id)
    setItems(nextItems)
    if (!item.isRead) {
      setUnreadCount((prev) => Math.max(0, prev - 1))
    }
    if (nextItems.length === 0) {
      setStatus('empty')
    }

    try {
      const res = await deleteNotification(item.id)
      if (typeof res?.unreadCount === 'number') {
        setUnreadCount(res.unreadCount)
      }
    } catch {
      setItems(previousItems)
      setUnreadCount(previousUnread)
      setStatus(previousStatus)
    }
  }

  const handleDeleteAll = async () => {
    if (items.length === 0 || isDeletingAll) return
    const previousItems = items
    const previousUnread = unreadCount
    const previousStatus = status

    setIsDeletingAll(true)
    setItems([])
    setUnreadCount(0)
    setStatus('empty')

    try {
      const res = await deleteAllNotifications()
      setUnreadCount(res.unreadCount)
    } catch {
      setItems(previousItems)
      setUnreadCount(previousUnread)
      setStatus(previousStatus)
    } finally {
      setIsDeletingAll(false)
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-label="Thông báo"
        aria-expanded={isOpen}
        aria-haspopup="menu"
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-ulc-sm border border-ulc-border bg-ulc-muted text-ulc-text transition-colors hover:bg-ulc-accent-soft dark:border-ulc-dark-border dark:bg-ulc-dark-muted dark:text-ulc-dark-text dark:hover:bg-ulc-dark-accent-soft"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 inline-flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full bg-ulc-primary px-1 text-[10px] font-bold leading-none text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          role="menu"
          aria-label="Danh sách thông báo"
          className="liquid-popover ulc-card absolute left-0 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden sm:w-96"
        >
          <div className="flex items-center justify-between gap-2 border-b border-ulc-border px-4 py-3 dark:border-ulc-dark-border">
            <span className="text-sm font-semibold text-ulc-text dark:text-ulc-dark-text">
              Thông báo
            </span>
            <div className="flex items-center gap-3">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  disabled={isMarkingAll}
                  className="inline-flex items-center gap-1 text-xs font-medium text-ulc-primary hover:underline disabled:opacity-50 dark:text-ulc-dark-accent"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  <span>Đọc hết</span>
                </button>
              )}
              {items.length > 0 && (
                <button
                  type="button"
                  onClick={handleDeleteAll}
                  disabled={isDeletingAll}
                  className="inline-flex items-center gap-1 text-xs font-medium text-ulc-danger hover:underline disabled:opacity-50 dark:text-ulc-dark-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Xóa tất cả</span>
                </button>
              )}
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-ulc-border dark:divide-ulc-dark-border">
            {status === 'loading' && (
              <div className="p-4 text-center text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
                Đang tải thông báo...
              </div>
            )}

            {status === 'error' && (
              <div className="space-y-2 p-4 text-center">
                <p className="text-xs text-red-600 dark:text-red-400">
                  {errorMsg}
                </p>
                
                <button
                  type="button"
                  onClick={loadNotifications}
                  className="rounded-ulc-sm bg-ulc-primary px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Thử lại
                </button>
              </div>
            )}

            {status === 'empty' && (
              <div className="p-6 text-center text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
                Hiện chưa có thông báo nào.
              </div>
            )}

            {status === 'ready' &&
              items.map((item) => (
                <div
                  key={item.id}
                  className={[
                    'group flex w-full items-start gap-2 px-4 py-3 transition-colors',
                    item.isRead
                      ? 'hover:bg-ulc-muted/60 dark:hover:bg-ulc-dark-muted/60'
                      : 'bg-ulc-accent-soft/50 hover:bg-ulc-accent-soft dark:bg-ulc-dark-accent-soft/40 dark:hover:bg-ulc-dark-accent-soft/70',
                  ].join(' ')}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleItemClick(item)}
                    className="flex min-w-0 flex-1 flex-col items-start gap-1 text-left"
                  >
                    <div className="flex w-full items-center gap-2">
                      <span className="truncate text-xs font-semibold text-ulc-text dark:text-ulc-dark-text">
                        {item.title}
                      </span>
                      {!item.isRead && (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-ulc-primary dark:bg-ulc-dark-accent" />
                      )}
                    </div>
                    {item.body && (
                      <p className="line-clamp-2 text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
                        {item.body}
                      </p>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={(event) => void handleDeleteItem(event, item)}
                    title="Xóa thông báo"
                    aria-label="Xóa thông báo"
                    className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-ulc-sm text-ulc-secondary opacity-70 transition-colors hover:bg-ulc-danger-bg hover:text-ulc-danger hover:opacity-100 dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-danger-bg dark:hover:text-ulc-dark-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  )
}