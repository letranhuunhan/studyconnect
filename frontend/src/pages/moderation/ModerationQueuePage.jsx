import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { buildLoginPath, getAuthSession } from '../../services/authApi'
import {
  PAGE_LIMIT,
  REPORT_STATUS,
  REPORT_STATUS_LABELS,
  REPORT_TARGET_TYPES,
  fetchDepartments,
  fetchModerationReports,
} from '../../services/reportApi'
import ReportDetail, { LoginAgainLink } from '../../components/moderation/ReportDetail'
import StatusBadge from '../../components/moderation/StatusBadge'
import {
  ERROR_TEXT_CLASS,
  MUTED_TEXT_CLASS,
  NOTICE_CLASS,
  SMALL_BUTTON_CLASS,
  STRONG_TEXT_CLASS,
  formatDateTime,
} from '../../components/moderation/moderationStyles'

// [T-34] Hàng đợi xử lý báo cáo cho Người kiểm duyệt / Admin khoa / Admin trường
// (FR-REPORT-03..06, OPEN-09, AC-10, AC-11). Phạm vi hiển thị do server lọc theo vai trò.

const MODERATION_ROLES = ['Moderator', 'DepartmentAdmin', 'SchoolAdmin']
const SCOPE_ERROR_CODES = ['DEPARTMENT_SCOPE_FORBIDDEN']

// Moderator mặc định xem báo cáo Mới; Admin khoa/trường xem Tất cả để thấy ngay báo cáo được chuyển cấp lên
function defaultStatusFor(systemRole) {
  return systemRole === 'Moderator' ? REPORT_STATUS.NEW : ''
}

function useDepartments(enabled) {
  const [state, setState] = useState({ items: [], error: null, retry: 0 })
  useEffect(() => {
    if (!enabled) return undefined
    let isCancelled = false
    fetchDepartments()
      .then((items) => {
        if (!isCancelled) setState((current) => ({ ...current, items, error: null }))
      })
      .catch((error) => {
        if (!isCancelled) setState((current) => ({ ...current, items: [], error }))
      })
    return () => {
      isCancelled = true
    }
  }, [enabled, state.retry])
  const retry = useCallback(() => setState((current) => ({ ...current, retry: current.retry + 1 })), [])
  return { departments: state.items, departmentsError: state.error, retryDepartments: retry }
}

export default function ModerationQueuePage() {
  const location = useLocation()
  const [session] = useState(getAuthSession)
  const systemRole = session?.user?.role
  const userId = session?.user?.id || session?.user?.userId
  const hasAccess = MODERATION_ROLES.includes(systemRole)
  const initialStatus = defaultStatusFor(systemRole)

  const [searchParams, setSearchParams] = useSearchParams()
  // ?reportId=... là nguồn chọn báo cáo (khớp link_url thông báo chuyển cấp của BE)
  const selectedId = searchParams.get('reportId')
  const [status, setStatus] = useState(initialStatus)
  const [targetType, setTargetType] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [page, setPage] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)
  const [notice, setNotice] = useState('')
  const [response, setResponse] = useState({ key: null, data: null, error: null })
  const { departments, departmentsError, retryDepartments } = useDepartments(hasAccess)
  const detailRef = useRef(null)
  const pendingScrollRef = useRef(false)

  const requestKey = JSON.stringify([status, targetType, departmentId, page, reloadKey])

  useEffect(() => {
    if (!hasAccess) return undefined
    let isCancelled = false
    fetchModerationReports({ status, targetType, departmentId, page })
      .then((data) => {
        if (isCancelled) return
        // Xử lý hết báo cáo ở trang cuối thì lùi về trang cuối còn dữ liệu, tránh kẹt trang rỗng
        const lastPage = Math.max(1, Math.ceil(data.total / (data.limit || PAGE_LIMIT)))
        if (data.items.length === 0 && page > lastPage) {
          setPage(lastPage)
          return
        }
        setResponse({ key: requestKey, data, error: null })
      })
      .catch((error) => {
        if (!isCancelled) setResponse({ key: requestKey, data: null, error })
      })
    return () => {
      isCancelled = true
    }
  }, [hasAccess, requestKey, status, targetType, departmentId, page])

  const selectReport = useCallback(
    (reportId) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current)
          if (reportId) next.set('reportId', reportId)
          else next.delete('reportId')
          return next
        },
        { replace: !reportId },
      )
    },
    [setSearchParams],
  )

  const handleChanged = useCallback(
    (message, { kind } = {}) => {
      setNotice(message)
      setReloadKey((key) => key + 1)
      // Sau khi chuyển cấp, người chuyển không còn quyền xem chi tiết (BE trả 403) nên bỏ chọn
      if (kind === 'escalate') selectReport(null)
    },
    [selectReport],
  )

  // Cuộn sau khi chi tiết tải xong (lúc đang tải khung còn thấp nên trang chưa đủ dài để cuộn tới)
  const handleDetailLoaded = useCallback(() => {
    if (!pendingScrollRef.current) return
    pendingScrollRef.current = false
    window.requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }, [])

  if (!session) {
    return (
      <div className="ulc-card mx-auto flex w-full max-w-xl flex-col items-start gap-3 p-6">
        <h1 className={`text-xl font-bold ${STRONG_TEXT_CLASS}`}>Hàng đợi kiểm duyệt</h1>
        <p className={`text-sm ${MUTED_TEXT_CLASS}`}>Bạn cần đăng nhập bằng tài khoản Người kiểm duyệt hoặc Admin.</p>
        <Link to={buildLoginPath(`${location.pathname}${location.search}`)} className="ulc-btn-primary">
          Đăng nhập
        </Link>
      </div>
    )
  }

  const listError = response.key === requestKey ? response.error : null
  const isScopeError = listError?.status === 403 && SCOPE_ERROR_CODES.includes(listError.errorCode)

  // Chặn ở giao diện khi thiếu vai trò; lỗi phạm vi khoa (AC-10) chỉ báo ở vùng danh sách, giữ bộ lọc
  if (!hasAccess || (listError?.status === 403 && !isScopeError)) {
    return (
      <div className="ulc-card mx-auto flex w-full max-w-xl flex-col items-start gap-3 p-6">
        <h1 className={`text-xl font-bold ${STRONG_TEXT_CLASS}`}>Không có quyền truy cập</h1>
        <p className={`text-sm ${MUTED_TEXT_CLASS}`}>Trang này dành cho Người kiểm duyệt, Admin khoa và Admin trường.</p>
        <Link to="/rooms" className="ulc-btn-secondary">
          Về trang phòng học
        </Link>
      </div>
    )
  }

  const loadState = response.key !== requestKey ? 'loading' : response.error ? 'error' : 'ready'
  const result = response.data || { items: [], total: 0, page: 1, limit: PAGE_LIMIT }
  const totalPages = Math.max(1, Math.ceil(result.total / (result.limit || PAGE_LIMIT)))
  const hasActiveFilter = status !== initialStatus || targetType !== '' || departmentId !== ''

  function changeFilter(setter) {
    return (event) => {
      setter(event.target.value)
      setPage(1)
      selectReport(null)
    }
  }

  function resetFilters() {
    setStatus(initialStatus)
    setTargetType('')
    setDepartmentId('')
    setPage(1)
    selectReport(null)
  }

  function goToPage(nextPage) {
    setPage(nextPage)
    selectReport(null)
  }

  function handleSelect(reportId) {
    selectReport(reportId)
    // Trên mobile (< lg) khung chi tiết nằm dưới danh sách: cuộn xuống để người dùng thấy ngay
    pendingScrollRef.current = typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider text-ulc-primary dark:text-ulc-dark-accent">Kiểm duyệt / Báo cáo</p>
          <h1 className={`text-3xl font-bold leading-tight ${STRONG_TEXT_CLASS}`}>Hàng đợi kiểm duyệt</h1>
          <p className={`mt-1 text-sm ${MUTED_TEXT_CLASS}`}>Tiếp nhận, xem bằng chứng, kết luận hoặc chuyển cấp các báo cáo trong phạm vi của bạn.</p>
        </div>
        <button type="button" className="ulc-btn-secondary" onClick={() => setReloadKey((key) => key + 1)}>
          Tải lại
        </button>
      </header>

      {notice && (
        <div role="status" className={NOTICE_CLASS}>
          <span className="break-words">{notice}</span>
          <button type="button" onClick={() => setNotice('')} aria-label="Đóng thông báo">
            ×
          </button>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <div className="grid gap-3 sm:grid-cols-3">
          <select className="ulc-select" value={status} onChange={changeFilter(setStatus)} aria-label="Lọc theo trạng thái">
            <option value="">Tất cả trạng thái</option>
            {Object.values(REPORT_STATUS).map((value) => (
              <option key={value} value={value}>
                {REPORT_STATUS_LABELS[value]}
              </option>
            ))}
          </select>
          <select className="ulc-select" value={targetType} onChange={changeFilter(setTargetType)} aria-label="Lọc theo loại đối tượng">
            <option value="">Tất cả loại đối tượng</option>
            {Object.entries(REPORT_TARGET_TYPES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select className="ulc-select" value={departmentId} onChange={changeFilter(setDepartmentId)} aria-label="Lọc theo khoa">
            <option value="">Tất cả khoa trong phạm vi</option>
            {departments.map((department) => (
              <option key={department.departmentId} value={department.departmentId}>
                {department.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className={MUTED_TEXT_CLASS} aria-live="polite">
            {loadState === 'ready' ? `Tìm thấy ${result.total} báo cáo` : ''}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {departmentsError && (
              <span className="flex items-center gap-2 text-ulc-danger dark:text-ulc-dark-danger">
                Không tải được danh sách khoa.
                <button type="button" className={SMALL_BUTTON_CLASS} onClick={retryDepartments}>
                  Thử lại
                </button>
              </span>
            )}
            {hasActiveFilter && (
              <button type="button" className={SMALL_BUTTON_CLASS} onClick={resetFilters}>
                Xóa bộ lọc
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex min-w-0 flex-col gap-3">
          {loadState === 'loading' &&
            [0, 1, 2].map((key) => <div key={key} className="ulc-card h-20 animate-pulse bg-ulc-muted dark:bg-ulc-dark-muted" />)}
          {loadState === 'error' && (
            <div role="alert" className="ulc-card flex flex-col items-start gap-3 p-6">
              <p className={`break-words ${ERROR_TEXT_CLASS}`}>{response.error?.message || 'Không thể tải hàng đợi.'}</p>
              {response.error?.status === 401 ? (
                <LoginAgainLink className="ulc-btn-primary" />
              ) : isScopeError ? (
                <button type="button" className={SMALL_BUTTON_CLASS} onClick={resetFilters}>
                  Đặt lại bộ lọc
                </button>
              ) : (
                <button type="button" className={SMALL_BUTTON_CLASS} onClick={() => setReloadKey((key) => key + 1)}>
                  Thử lại
                </button>
              )}
            </div>
          )}
          {loadState === 'ready' && result.items.length === 0 && (
            <div className="ulc-card p-6">
              <p className={`text-sm ${MUTED_TEXT_CLASS}`}>Không có báo cáo nào phù hợp bộ lọc.</p>
            </div>
          )}
          {loadState === 'ready' &&
            result.items.map((report) => {
              const isSelected = selectedId === report.reportId
              return (
                <button
                  key={report.reportId}
                  type="button"
                  onClick={() => handleSelect(report.reportId)}
                  aria-pressed={isSelected}
                  className={`ulc-card flex min-w-0 flex-col gap-1.5 p-4 text-left transition-colors hover:border-ulc-primary dark:hover:border-ulc-dark-accent ${
                    isSelected
                      ? 'border-ulc-primary bg-ulc-accent-soft ring-2 ring-ulc-primary/20 dark:border-ulc-dark-accent dark:bg-ulc-dark-accent-soft dark:ring-ulc-dark-accent/25'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-xs font-semibold uppercase tracking-wider ${MUTED_TEXT_CLASS}`}>
                      {REPORT_TARGET_TYPES[report.targetType] || report.targetType}
                    </span>
                    <StatusBadge status={report.status} />
                  </div>
                  <span className={`break-words text-sm font-semibold ${STRONG_TEXT_CLASS}`}>{report.reason}</span>
                  <span className={`break-words text-xs ${MUTED_TEXT_CLASS}`}>
                    {report.departmentName || 'Chưa gắn khoa'} · {formatDateTime(report.createdAt)}
                    {report.assignedToName ? ` · ${report.assignedToName}` : ''}
                  </span>
                </button>
              )
            })}
          {loadState === 'ready' && totalPages > 1 && (
            <div className="flex items-center justify-between gap-2">
              <button type="button" className={SMALL_BUTTON_CLASS} disabled={page <= 1} onClick={() => goToPage(page - 1)}>
                Trang trước
              </button>
              <span className={`text-xs ${MUTED_TEXT_CLASS}`}>
                Trang {page}/{totalPages}
              </span>
              <button type="button" className={SMALL_BUTTON_CLASS} disabled={page >= totalPages} onClick={() => goToPage(page + 1)}>
                Trang sau
              </button>
            </div>
          )}
        </div>

        <div ref={detailRef} className="min-w-0 scroll-mt-4">
          {selectedId ? (
            <ReportDetail
              key={selectedId}
              reportId={selectedId}
              reloadKey={reloadKey}
              systemRole={systemRole}
              userId={userId}
              onChanged={handleChanged}
              onBack={() => selectReport(null)}
              onLoaded={handleDetailLoaded}
            />
          ) : (
            <div className="ulc-card p-6">
              <p className={`text-sm ${MUTED_TEXT_CLASS}`}>Chọn một báo cáo để xem chi tiết và xử lý.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
