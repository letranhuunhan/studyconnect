import { useCallback, useEffect, useState } from 'react'
import { Check, Loader2, RefreshCw, UserPlus, X } from 'lucide-react'
import {
  fetchJoinRequests,
  processJoinRequest,
} from '../../services/groupMemberApi'
import { formatDateTime, getInitials } from './roomUtils'

export default function JoinRequestsPanel({
  groupId,
  onNotify,
  onRequestProcessed,
}) {
  const [requests, setRequests] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [busyId, setBusyId] = useState(null)

  const loadRequests = useCallback(
    async ({ silent = false } = {}) => {
      if (silent) {
        setIsRefreshing(true)
      } else {
        setIsLoading(true)
      }
      setErrorMessage('')

      try {
        const data = await fetchJoinRequests(groupId)
        const list = Array.isArray(data)
          ? data
          : Array.isArray(data?.items)
            ? data.items
            : []
        setRequests(list)
      } catch (err) {
        setErrorMessage(
          err?.message || 'Không thể tải danh sách yêu cầu tham gia.',
        )
      } finally {
        setIsLoading(false)
        setIsRefreshing(false)
      }
    },
    [groupId],
  )

  useEffect(() => {
    let active = true
    const controller = new AbortController()

    fetchJoinRequests(groupId, controller.signal)
      .then((data) => {
        if (!active) return
        const list = Array.isArray(data)
          ? data
          : Array.isArray(data?.items)
            ? data.items
            : []
        setRequests(list)
        setErrorMessage('')
        setIsLoading(false)
      })
      .catch((err) => {
        if (!active || err?.name === 'AbortError') return
        setErrorMessage(
          err?.message || 'Không thể tải danh sách yêu cầu tham gia.',
        )
        setIsLoading(false)
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [groupId])

  const handleAction = async (req, action) => {
    const requestId = req.requestId || req.id
    if (!requestId) return

    setBusyId(requestId)
    try {
      await processJoinRequest({ groupId, requestId, action })
      setRequests((prev) =>
        prev.filter((item) => (item.requestId || item.id) !== requestId),
      )
      onNotify?.(
        'success',
        action === 'approve'
          ? `Đã duyệt ${req.fullName || 'thành viên'} vào phòng.`
          : `Đã từ chối yêu cầu của ${req.fullName || 'thành viên'}.`,
      )
      await onRequestProcessed?.()
    } catch (err) {
      onNotify?.(
        'error',
        err?.message || 'Không thể xử lý yêu cầu tham gia.',
      )
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section
      aria-label="Yêu cầu tham gia chờ duyệt"
      className="ulc-card flex flex-col gap-3.5 p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <UserPlus
            className="h-4 w-4 shrink-0 text-ulc-primary dark:text-ulc-dark-accent"
            aria-hidden="true"
          />
          <h2 className="text-sm font-bold leading-5 text-ulc-text dark:text-ulc-dark-text">
            Yêu cầu tham gia
          </h2>
          {!isLoading && (
            <span className="rounded-ulc-badge bg-ulc-accent-soft px-2 py-0.5 text-[11px] font-bold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
              {requests.length}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => loadRequests({ silent: true })}
          disabled={isLoading || isRefreshing}
          title="Tải lại danh sách yêu cầu"
          aria-label="Tải lại danh sách yêu cầu"
          className="inline-flex h-7 w-7 items-center justify-center rounded-ulc-sm border border-ulc-border bg-ulc-surface text-ulc-secondary transition-colors hover:text-ulc-primary disabled:opacity-50 dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-secondary dark:hover:text-ulc-dark-accent"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
        </button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 py-4 text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>Đang tải yêu cầu...</span>
        </div>
      ) : errorMessage ? (
        <div className="flex flex-col items-start gap-2 rounded-ulc-sm bg-ulc-danger-bg px-3 py-2.5 text-xs text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger">
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => loadRequests()}
            className="font-semibold underline"
          >
            Thử lại
          </button>
        </div>
      ) : requests.length === 0 ? (
        <p className="rounded-ulc-sm bg-ulc-muted/60 px-3 py-3 text-center text-xs text-ulc-secondary dark:bg-ulc-dark-muted/50 dark:text-ulc-dark-secondary">
          Chưa có yêu cầu tham gia nào đang chờ duyệt.
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {requests.map((req) => {
            const requestId = req.requestId || req.id
            const isBusy = busyId === requestId
            return (
              <li
                key={requestId}
                className="flex flex-col gap-2.5 rounded-ulc-md border border-ulc-border/80 bg-ulc-muted/40 p-3 dark:border-ulc-dark-border/80 dark:bg-ulc-dark-muted/35"
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ulc-accent-soft text-[11px] font-bold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                    {getInitials(req.fullName || 'TV')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-ulc-text dark:text-ulc-dark-text">
                      {req.fullName || 'Sinh viên'}
                    </p>
                    <p className="truncate text-[11px] text-ulc-secondary dark:text-ulc-dark-secondary">
                      {req.createdAt
                        ? formatDateTime(req.createdAt)
                        : req.email || 'Chờ duyệt'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleAction(req, 'approve')}
                    className="ulc-btn-primary flex-1 justify-center py-1.5 text-xs disabled:opacity-60"
                  >
                    {isBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Duyệt</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleAction(req, 'reject')}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-ulc-control border border-ulc-danger/40 bg-ulc-danger-bg/60 px-3 py-1.5 text-xs font-semibold text-ulc-danger transition-colors hover:bg-ulc-danger-bg disabled:opacity-60 dark:border-ulc-dark-danger/40 dark:bg-ulc-dark-danger-bg/60 dark:text-ulc-dark-danger dark:hover:bg-ulc-dark-danger-bg"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Từ chối</span>
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
