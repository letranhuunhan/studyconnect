import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getAuthSession } from '../../services/authApi'
import {
  ESCALATE_TARGET_LABELS,
  MIN_ESCALATE_NOTE_LENGTH,
  PAGE_LIMIT,
  REPORT_STATUS,
  REPORT_STATUS_LABELS,
  REPORT_TARGET_TYPES,
  claimReport,
  escalateReport,
  fetchDepartments,
  fetchModerationReport,
  fetchModerationReports,
  getEscalateTargets,
  rejectReport,
  resolveReport,
} from '../../services/reportApi'

// [T-34] Hàng đợi xử lý báo cáo cho Người kiểm duyệt / Admin khoa / Admin trường
// (FR-REPORT-03..06, OPEN-09, AC-11). Phạm vi hiển thị do server lọc theo vai trò.

const MODERATION_ROLES = ['Moderator', 'DepartmentAdmin', 'SchoolAdmin']
const MUTED_TEXT_CLASS = 'text-ulc-secondary dark:text-ulc-dark-secondary'
const STRONG_TEXT_CLASS = 'text-ulc-text dark:text-ulc-dark-text'
const SMALL_BUTTON_CLASS =
  'inline-flex items-center justify-center rounded-ulc-control border border-ulc-border px-3 py-1.5 text-xs font-semibold text-ulc-text transition-colors hover:bg-ulc-muted disabled:cursor-not-allowed disabled:opacity-60 dark:border-ulc-dark-border dark:text-ulc-dark-text dark:hover:bg-ulc-dark-muted'
const DANGER_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-2 rounded-ulc-control bg-red-600 px-[18px] py-3 text-sm font-semibold leading-[19px] text-white transition-colors hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500/40 disabled:cursor-not-allowed disabled:opacity-60'

const STATUS_BADGE_CLASS = {
  [REPORT_STATUS.NEW]: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  [REPORT_STATUS.IN_REVIEW]: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200',
  [REPORT_STATUS.ESCALATED]: 'bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300',
  [REPORT_STATUS.RESOLVED]: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  [REPORT_STATUS.REJECTED]: 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
}

const ACTION_LABELS = {
  CLAIM: 'Tiếp nhận',
  ESCALATE: 'Chuyển cấp',
  RESOLVE: 'Kết luận vi phạm',
  REJECT: 'Bác bỏ',
}

const OPEN_STATUSES = [REPORT_STATUS.IN_REVIEW, REPORT_STATUS.ESCALATED]

function formatDateTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('vi-VN')
}

function StatusBadge({ status }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-ulc-badge px-2.5 py-1 text-xs font-semibold ${STATUS_BADGE_CLASS[status] || STATUS_BADGE_CLASS[REPORT_STATUS.REJECTED]}`}>
      {REPORT_STATUS_LABELS[status] || status || '—'}
    </span>
  )
}

function useDepartments(enabled) {
  const [departments, setDepartments] = useState([])
  useEffect(() => {
    if (!enabled) return
    fetchDepartments()
      .then(setDepartments)
      .catch(() => setDepartments([]))
  }, [enabled])
  return departments
}

// Hiển thị bằng chứng dạng khóa–giá trị (cấu trúc evidenceSnapshot tùy loại đối tượng)
function EvidenceView({ snapshot }) {
  if (snapshot === null || snapshot === undefined || snapshot === '') {
    return <p className={`text-sm ${MUTED_TEXT_CLASS}`}>Không có bằng chứng kèm theo.</p>
  }
  if (typeof snapshot !== 'object') {
    return <p className={`whitespace-pre-wrap text-sm ${STRONG_TEXT_CLASS}`}>{String(snapshot)}</p>
  }
  return (
    <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[160px_1fr]">
      {Object.entries(snapshot).map(([key, value]) => (
        <div key={key} className="contents">
          <dt className={`font-semibold ${MUTED_TEXT_CLASS}`}>{key}</dt>
          <dd className={`whitespace-pre-wrap break-words ${STRONG_TEXT_CLASS}`}>
            {value !== null && typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value ?? '—')}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function ActionDialog({ kind, report, escalateTargets, onCancel, onDone }) {
  const [note, setNote] = useState('')
  const [escalateTo, setEscalateTo] = useState(escalateTargets[0] || '')
  const [hideTargetContent, setHideTargetContent] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const trimmed = note.trim()
  const config = {
    escalate: { title: 'Chuyển cấp báo cáo', label: 'Ghi chú chuyển cấp', confirm: 'Chuyển cấp', danger: false },
    resolve: { title: 'Kết luận có vi phạm', label: 'Ghi chú xử lý', confirm: 'Xác nhận vi phạm', danger: true },
    reject: { title: 'Bác bỏ báo cáo', label: 'Lý do không vi phạm', confirm: 'Bác bỏ', danger: false },
  }[kind]
  const isValid = kind === 'escalate' ? trimmed.length >= MIN_ESCALATE_NOTE_LENGTH && Boolean(escalateTo) : trimmed.length > 0

  async function handleConfirm() {
    setIsSubmitting(true)
    setErrorMessage('')
    try {
      let message
      if (kind === 'escalate') message = await escalateReport(report.reportId, { escalateTo, note })
      else if (kind === 'resolve') message = await resolveReport(report.reportId, { resolutionNote: note, hideTargetContent })
      else message = await rejectReport(report.reportId, { resolutionNote: note })
      onDone(message)
    } catch (error) {
      setErrorMessage(error?.message || 'Thao tác thất bại.')
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="moderation-dialog-title">
      <div className="absolute inset-0 bg-[rgba(5,9,18,0.48)] dark:bg-[rgba(5,9,18,0.72)]" onClick={isSubmitting ? undefined : onCancel} />
      <div className="ulc-card relative z-10 flex w-full max-w-md flex-col gap-4 p-6">
        <h2 id="moderation-dialog-title" className={`text-lg font-semibold ${STRONG_TEXT_CLASS}`}>
          {config.title}
        </h2>
        <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
          {REPORT_TARGET_TYPES[report.targetType] || report.targetType} · <strong className={STRONG_TEXT_CLASS}>{report.reason}</strong>
        </p>
        {kind === 'escalate' && (
          <>
            <label htmlFor="escalate-to" className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>
              Chuyển lên
            </label>
            <select id="escalate-to" className="ulc-input" value={escalateTo} onChange={(event) => setEscalateTo(event.target.value)}>
              {escalateTargets.map((target) => (
                <option key={target} value={target}>
                  {ESCALATE_TARGET_LABELS[target]}
                </option>
              ))}
            </select>
          </>
        )}
        <label htmlFor="moderation-note" className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>
          {config.label} (bắt buộc{kind === 'escalate' ? `, tối thiểu ${MIN_ESCALATE_NOTE_LENGTH} ký tự` : ''})
        </label>
        <textarea id="moderation-note" rows={4} value={note} onChange={(event) => setNote(event.target.value)} className="ulc-input resize-y" />
        {kind === 'resolve' && (
          <label className={`flex items-center gap-2 text-sm ${STRONG_TEXT_CLASS}`}>
            <input type="checkbox" checked={hideTargetContent} onChange={(event) => setHideTargetContent(event.target.checked)} />
            Ẩn nội dung bị báo cáo
          </label>
        )}
        {errorMessage && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {errorMessage}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="ulc-btn-secondary" onClick={onCancel} disabled={isSubmitting}>
            Hủy
          </button>
          <button
            type="button"
            className={config.danger ? DANGER_BUTTON_CLASS : 'ulc-btn-primary'}
            onClick={handleConfirm}
            disabled={!isValid || isSubmitting}
          >
            {isSubmitting ? 'Đang xử lý...' : config.confirm}
          </button>
        </div>
      </div>
    </div>
  )
}

function ReportDetail({ reportId, reloadKey, systemRole, onChanged }) {
  const [retryKey, setRetryKey] = useState(0)
  const [response, setResponse] = useState({ key: null, data: null, error: null })
  const [dialogKind, setDialogKind] = useState(null)
  const [isClaiming, setIsClaiming] = useState(false)
  const [actionError, setActionError] = useState('')
  const requestKey = `${reportId}-${reloadKey}-${retryKey}`

  useEffect(() => {
    let isCancelled = false
    fetchModerationReport(reportId)
      .then((data) => {
        if (!isCancelled) setResponse({ key: requestKey, data, error: null })
      })
      .catch((error) => {
        if (!isCancelled) setResponse({ key: requestKey, data: null, error })
      })
    return () => {
      isCancelled = true
    }
  }, [reportId, requestKey])

  const loadState = response.key !== requestKey ? 'loading' : response.error ? 'error' : 'ready'
  const report = response.data
  const escalateTargets = getEscalateTargets(systemRole)

  async function handleClaim() {
    setIsClaiming(true)
    setActionError('')
    try {
      onChanged(await claimReport(reportId))
    } catch (error) {
      setActionError(error?.message || 'Không thể tiếp nhận báo cáo.')
    } finally {
      setIsClaiming(false)
    }
  }

  if (loadState === 'loading') {
    return <div className="ulc-card h-64 animate-pulse bg-ulc-muted dark:bg-ulc-dark-muted" aria-busy="true" />
  }
  if (loadState === 'error') {
    return (
      <div role="alert" className="ulc-card flex flex-col items-start gap-3 p-6">
        <p className="text-sm text-red-600 dark:text-red-400">{response.error?.message || 'Không thể tải chi tiết báo cáo.'}</p>
        <button type="button" className={SMALL_BUTTON_CLASS} onClick={() => setRetryKey((key) => key + 1)}>
          Thử lại
        </button>
      </div>
    )
  }

  const isOpen = OPEN_STATUSES.includes(report.status)

  return (
    <section className="ulc-card flex flex-col gap-5 p-6" aria-label="Chi tiết báo cáo">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`text-xs font-semibold uppercase tracking-wider ${MUTED_TEXT_CLASS}`}>
            {REPORT_TARGET_TYPES[report.targetType] || report.targetType}
            {report.departmentName ? ` · ${report.departmentName}` : ''}
          </p>
          <h2 className={`text-lg font-semibold ${STRONG_TEXT_CLASS}`}>{report.reason}</h2>
          <p className={`text-xs ${MUTED_TEXT_CLASS}`}>
            Gửi lúc {formatDateTime(report.createdAt)}
            {report.reporterName ? ` · bởi ${report.reporterName}` : ''}
            {report.assignedToName ? ` · phụ trách: ${report.assignedToName}` : ''}
          </p>
        </div>
        <StatusBadge status={report.status} />
      </div>

      {report.description && <p className={`whitespace-pre-wrap text-sm ${STRONG_TEXT_CLASS}`}>{report.description}</p>}

      <div className="flex flex-col gap-2">
        <h3 className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>Bằng chứng gốc</h3>
        <div className="rounded-ulc-control border border-ulc-border p-3 dark:border-ulc-dark-border">
          <EvidenceView snapshot={report.evidenceSnapshot} />
        </div>
      </div>

      {report.resolutionNote && (
        <div className="flex flex-col gap-1">
          <h3 className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>Kết luận</h3>
          <p className={`whitespace-pre-wrap text-sm ${STRONG_TEXT_CLASS}`}>{report.resolutionNote}</p>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <h3 className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>Lịch sử xử lý</h3>
        {report.actions.length === 0 ? (
          <p className={`text-sm ${MUTED_TEXT_CLASS}`}>Chưa có thao tác nào.</p>
        ) : (
          <ol className="flex flex-col gap-2 border-l-2 border-ulc-border pl-4 dark:border-ulc-dark-border">
            {report.actions.map((action, index) => (
              <li key={index} className="text-sm">
                <p className={STRONG_TEXT_CLASS}>
                  <strong>{ACTION_LABELS[action.actionType] || action.actionType}</strong>
                  {action.actorName ? ` · ${action.actorName}` : ''}
                  <span className={`ml-2 text-xs ${MUTED_TEXT_CLASS}`}>{formatDateTime(action.createdAt)}</span>
                </p>
                {action.note && <p className={`whitespace-pre-wrap ${MUTED_TEXT_CLASS}`}>{action.note}</p>}
              </li>
            ))}
          </ol>
        )}
      </div>

      {actionError && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {actionError}
        </p>
      )}

      <div className="flex flex-wrap gap-2 border-t border-ulc-border pt-4 dark:border-ulc-dark-border">
        {report.status === REPORT_STATUS.NEW && (
          <button type="button" className="ulc-btn-primary" onClick={handleClaim} disabled={isClaiming}>
            {isClaiming ? 'Đang tiếp nhận...' : 'Tiếp nhận xử lý'}
          </button>
        )}
        {isOpen && (
          <>
            <button type="button" className={DANGER_BUTTON_CLASS} onClick={() => setDialogKind('resolve')}>
              Kết luận vi phạm
            </button>
            <button type="button" className="ulc-btn-secondary" onClick={() => setDialogKind('reject')}>
              Bác bỏ
            </button>
            {escalateTargets.length > 0 && (
              <button type="button" className="ulc-btn-secondary" onClick={() => setDialogKind('escalate')}>
                Chuyển cấp
              </button>
            )}
          </>
        )}
        {!isOpen && report.status !== REPORT_STATUS.NEW && (
          <p className={`text-sm ${MUTED_TEXT_CLASS}`}>Báo cáo đã đóng.</p>
        )}
      </div>

      {dialogKind && (
        <ActionDialog
          kind={dialogKind}
          report={report}
          escalateTargets={escalateTargets}
          onCancel={() => setDialogKind(null)}
          onDone={(message) => {
            setDialogKind(null)
            onChanged(message)
          }}
        />
      )}
    </section>
  )
}

export default function ModerationQueuePage() {
  const [session] = useState(getAuthSession)
  const systemRole = session?.user?.role
  const hasAccess = MODERATION_ROLES.includes(systemRole)

  const [status, setStatus] = useState(REPORT_STATUS.NEW)
  const [targetType, setTargetType] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [page, setPage] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)
  const [selectedId, setSelectedId] = useState(null)
  const [notice, setNotice] = useState('')
  const [response, setResponse] = useState({ key: null, data: null, error: null })
  const departments = useDepartments(hasAccess)

  const requestKey = JSON.stringify([status, targetType, departmentId, page, reloadKey])

  useEffect(() => {
    if (!hasAccess) return undefined
    let isCancelled = false
    fetchModerationReports({ status, targetType, departmentId, page })
      .then((data) => {
        if (!isCancelled) setResponse({ key: requestKey, data, error: null })
      })
      .catch((error) => {
        if (!isCancelled) setResponse({ key: requestKey, data: null, error })
      })
    return () => {
      isCancelled = true
    }
  }, [hasAccess, requestKey, status, targetType, departmentId, page])

  const handleChanged = useCallback((message) => {
    setNotice(message)
    setReloadKey((key) => key + 1)
  }, [])

  if (!session) {
    return (
      <div className="ulc-card mx-auto flex w-full max-w-xl flex-col items-start gap-3 p-6">
        <h1 className={`text-xl font-bold ${STRONG_TEXT_CLASS}`}>Hàng đợi kiểm duyệt</h1>
        <p className={`text-sm ${MUTED_TEXT_CLASS}`}>Bạn cần đăng nhập bằng tài khoản Người kiểm duyệt hoặc Admin.</p>
        <Link to="/login" className="ulc-btn-primary">
          Đăng nhập
        </Link>
      </div>
    )
  }

  // Chặn ở giao diện; server vẫn kiểm tra quyền và phạm vi (AC-11)
  if (!hasAccess || response.error?.status === 403) {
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

  function changeFilter(setter) {
    return (event) => {
      setter(event.target.value)
      setPage(1)
      setSelectedId(null)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-ulc-primary dark:text-ulc-dark-accent">Kiểm duyệt / Báo cáo</p>
          <h1 className={`text-3xl font-bold leading-tight ${STRONG_TEXT_CLASS}`}>Hàng đợi kiểm duyệt</h1>
          <p className={`mt-1 text-sm ${MUTED_TEXT_CLASS}`}>Tiếp nhận, xem bằng chứng, kết luận hoặc chuyển cấp các báo cáo trong phạm vi của bạn.</p>
        </div>
        <button type="button" className="ulc-btn-secondary" onClick={() => setReloadKey((key) => key + 1)}>
          Tải lại
        </button>
      </header>

      {notice && (
        <div role="status" className="ulc-card flex items-center justify-between gap-3 border-emerald-500 px-4 py-3 text-sm dark:border-emerald-400">
          <span className={STRONG_TEXT_CLASS}>{notice}</span>
          <button type="button" className={MUTED_TEXT_CLASS} onClick={() => setNotice('')} aria-label="Đóng thông báo">
            ×
          </button>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <select className="ulc-input" value={status} onChange={changeFilter(setStatus)} aria-label="Lọc theo trạng thái">
          <option value="">Tất cả trạng thái</option>
          {Object.values(REPORT_STATUS).map((value) => (
            <option key={value} value={value}>
              {REPORT_STATUS_LABELS[value]}
            </option>
          ))}
        </select>
        <select className="ulc-input" value={targetType} onChange={changeFilter(setTargetType)} aria-label="Lọc theo loại đối tượng">
          <option value="">Tất cả loại đối tượng</option>
          {Object.entries(REPORT_TARGET_TYPES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select className="ulc-input" value={departmentId} onChange={changeFilter(setDepartmentId)} aria-label="Lọc theo khoa">
          <option value="">Tất cả khoa trong phạm vi</option>
          {departments.map((department) => (
            <option key={department.departmentId} value={department.departmentId}>
              {department.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex flex-col gap-3">
          {loadState === 'loading' &&
            [0, 1, 2].map((key) => <div key={key} className="ulc-card h-20 animate-pulse bg-ulc-muted dark:bg-ulc-dark-muted" />)}
          {loadState === 'error' && (
            <div role="alert" className="ulc-card flex flex-col items-start gap-3 p-6">
              <p className="text-sm text-red-600 dark:text-red-400">{response.error?.message || 'Không thể tải hàng đợi.'}</p>
              <button type="button" className={SMALL_BUTTON_CLASS} onClick={() => setReloadKey((key) => key + 1)}>
                Thử lại
              </button>
            </div>
          )}
          {loadState === 'ready' && result.items.length === 0 && (
            <div className="ulc-card p-6">
              <p className={`text-sm ${MUTED_TEXT_CLASS}`}>Không có báo cáo nào phù hợp bộ lọc.</p>
            </div>
          )}
          {loadState === 'ready' &&
            result.items.map((report) => (
              <button
                key={report.reportId}
                type="button"
                onClick={() => setSelectedId(report.reportId)}
                aria-pressed={selectedId === report.reportId}
                className={`ulc-card flex flex-col gap-1.5 p-4 text-left transition-colors hover:border-ulc-primary dark:hover:border-ulc-dark-accent ${
                  selectedId === report.reportId ? 'border-ulc-primary ring-2 ring-ulc-primary/20 dark:border-ulc-dark-accent' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-semibold uppercase tracking-wider ${MUTED_TEXT_CLASS}`}>
                    {REPORT_TARGET_TYPES[report.targetType] || report.targetType}
                  </span>
                  <StatusBadge status={report.status} />
                </div>
                <span className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>{report.reason}</span>
                <span className={`text-xs ${MUTED_TEXT_CLASS}`}>
                  {report.departmentName || 'Chưa gắn khoa'} · {formatDateTime(report.createdAt)}
                </span>
              </button>
            ))}
          {loadState === 'ready' && totalPages > 1 && (
            <div className="flex items-center justify-between gap-2">
              <button type="button" className={SMALL_BUTTON_CLASS} disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>
                Trang trước
              </button>
              <span className={`text-xs ${MUTED_TEXT_CLASS}`}>
                Trang {page}/{totalPages}
              </span>
              <button type="button" className={SMALL_BUTTON_CLASS} disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>
                Trang sau
              </button>
            </div>
          )}
        </div>

        <div>
          {selectedId ? (
            <ReportDetail key={selectedId} reportId={selectedId} reloadKey={reloadKey} systemRole={systemRole} onChanged={handleChanged} />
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
