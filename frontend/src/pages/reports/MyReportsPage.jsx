import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { buildLoginPath, getAuthSession } from '../../services/authApi'
import {
  PAGE_LIMIT,
  REPORT_STATUS,
  REPORT_STATUS_LABELS,
  REPORT_TARGET_TYPES,
  fetchMyReports,
} from '../../services/reportApi'
import { LoginAgainLink } from '../../components/moderation/ReportDetail'
import StatusBadge from '../../components/moderation/StatusBadge'
import {
  ERROR_TEXT_CLASS,
  MUTED_TEXT_CLASS,
  SMALL_BUTTON_CLASS,
  STRONG_TEXT_CLASS,
  formatDateTime,
} from '../../components/moderation/moderationStyles'

// [T-34] Báo cáo của tôi — GET /api/reports/me. BE gửi thông báo link_url "/reports/me" khi báo cáo được đóng
// (resolve/reject), nên trang này hiển thị trạng thái và kết luận (resolutionNote) cho người đã báo cáo.
export default function MyReportsPage() {
  const location = useLocation()
  const [session] = useState(getAuthSession)
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)
  const [response, setResponse] = useState({ key: null, data: null, error: null })
  const requestKey = JSON.stringify([status, page, reloadKey])

  useEffect(() => {
    if (!session) return undefined
    let isCancelled = false
    fetchMyReports({ status, page })
      .then((data) => {
        if (!isCancelled) setResponse({ key: requestKey, data, error: null })
      })
      .catch((error) => {
        if (!isCancelled) setResponse({ key: requestKey, data: null, error })
      })
    return () => {
      isCancelled = true
    }
  }, [session, requestKey, status, page])

  if (!session) {
    return (
      <div className="ulc-card mx-auto flex w-full max-w-xl flex-col items-start gap-3 p-6">
        <h1 className={`text-xl font-bold ${STRONG_TEXT_CLASS}`}>Báo cáo của tôi</h1>
        <p className={`text-sm ${MUTED_TEXT_CLASS}`}>Bạn cần đăng nhập để xem các báo cáo vi phạm đã gửi.</p>
        <Link to={buildLoginPath(`${location.pathname}${location.search}`)} className="ulc-btn-primary">
          Đăng nhập
        </Link>
      </div>
    )
  }

  const loadState = response.key !== requestKey ? 'loading' : response.error ? 'error' : 'ready'
  const result = response.data || { items: [], total: 0, limit: PAGE_LIMIT }
  const totalPages = Math.max(1, Math.ceil(result.total / (result.limit || PAGE_LIMIT)))

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider text-ulc-primary dark:text-ulc-dark-accent">Tài khoản / Báo cáo</p>
          <h1 className={`text-3xl font-bold leading-tight ${STRONG_TEXT_CLASS}`}>Báo cáo của tôi</h1>
          <p className={`mt-1 text-sm ${MUTED_TEXT_CLASS}`}>Theo dõi trạng thái các báo cáo vi phạm bạn đã gửi và kết luận của người kiểm duyệt.</p>
        </div>
        <select
          className="ulc-select sm:w-56"
          value={status}
          aria-label="Lọc theo trạng thái"
          onChange={(event) => {
            setStatus(event.target.value)
            setPage(1)
          }}
        >
          <option value="">Tất cả trạng thái</option>
          {Object.values(REPORT_STATUS).map((value) => (
            <option key={value} value={value}>
              {REPORT_STATUS_LABELS[value]}
            </option>
          ))}
        </select>
      </header>

      {loadState === 'loading' &&
        [0, 1, 2].map((key) => <div key={key} className="ulc-card h-24 animate-pulse bg-ulc-muted dark:bg-ulc-dark-muted" />)}
      {loadState === 'error' && (
        <div role="alert" className="ulc-card flex flex-col items-start gap-3 p-6">
          <p className={`break-words ${ERROR_TEXT_CLASS}`}>{response.error?.message || 'Không thể tải danh sách báo cáo.'}</p>
          {response.error?.status === 401 ? (
            <LoginAgainLink className="ulc-btn-primary" />
          ) : (
            <button type="button" className={SMALL_BUTTON_CLASS} onClick={() => setReloadKey((key) => key + 1)}>
              Thử lại
            </button>
          )}
        </div>
      )}
      {loadState === 'ready' && result.items.length === 0 && (
        <div className="ulc-card p-6">
          <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
            {status ? 'Không có báo cáo nào ở trạng thái này.' : 'Bạn chưa gửi báo cáo vi phạm nào.'}
          </p>
        </div>
      )}
      {loadState === 'ready' && result.items.length > 0 && (
        <ul className="flex flex-col gap-3">
          {result.items.map((report) => (
            <li key={report.reportId} className="ulc-card flex min-w-0 flex-col gap-2 p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className={`text-xs font-semibold uppercase tracking-wider ${MUTED_TEXT_CLASS}`}>
                    {REPORT_TARGET_TYPES[report.targetType] || report.targetType}
                    {report.departmentName ? ` · ${report.departmentName}` : ''}
                  </p>
                  <p className={`break-words text-sm font-semibold ${STRONG_TEXT_CLASS}`}>{report.reason}</p>
                </div>
                <StatusBadge status={report.status} />
              </div>
              {report.description && (
                <p className={`line-clamp-3 whitespace-pre-wrap break-words text-sm ${MUTED_TEXT_CLASS}`}>{report.description}</p>
              )}
              <p className={`text-xs ${MUTED_TEXT_CLASS}`}>
                Gửi lúc {formatDateTime(report.createdAt)}
                {report.updatedAt && report.updatedAt !== report.createdAt ? ` · cập nhật ${formatDateTime(report.updatedAt)}` : ''}
              </p>
              {report.resolutionNote && (
                <div className="rounded-ulc-control border border-ulc-border bg-ulc-muted p-3 dark:border-ulc-dark-border dark:bg-ulc-dark-muted">
                  <p className={`text-xs font-semibold ${MUTED_TEXT_CLASS}`}>Kết luận của người kiểm duyệt</p>
                  <p className={`whitespace-pre-wrap break-words text-sm ${STRONG_TEXT_CLASS}`}>{report.resolutionNote}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {loadState === 'ready' && totalPages > 1 && (
        <div className="flex items-center justify-between gap-2">
          <button type="button" className={SMALL_BUTTON_CLASS} disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Trang trước
          </button>
          <span className={`text-xs ${MUTED_TEXT_CLASS}`}>
            Trang {page}/{totalPages}
          </span>
          <button type="button" className={SMALL_BUTTON_CLASS} disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
            Trang sau
          </button>
        </div>
      )}
    </div>
  )
}
