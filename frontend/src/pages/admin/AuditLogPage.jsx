import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  Filter,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  UserCheck,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import {
  ANALYTICS_ROLES,
  AUDIT_ACTION_PRESETS,
  AUDIT_ENTITY_OPTIONS,
  AUDIT_PAGE_SIZE_OPTIONS,
  DEFAULT_AUDIT_LOG_LIMIT,
  MAX_ACTION_FILTER_LENGTH,
  fetchAnalyticsDepartments,
  fetchAuditLogs,
  getActionLabel,
  getActionTone,
  getEntityLabel,
  isValidUuid,
} from '../../services/adminAnalyticsApi'
import { buildLoginPath, getAuthSession } from '../../services/authApi'

const MUTED_TEXT = 'text-ulc-secondary dark:text-ulc-dark-secondary'
const STRONG_TEXT = 'text-ulc-text dark:text-ulc-dark-text'

function formatDateTime(isoString) {
  if (!isoString) return '—'
  const d = new Date(isoString)
  if (Number.isNaN(d.getTime())) return String(isoString)
  const datePart = d.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
  const timePart = d.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  return `${datePart} · ${timePart}`
}

function shortenUuid(uuid) {
  const raw = String(uuid || '').trim()
  if (raw.length <= 14) return raw || '—'
  return `${raw.slice(0, 8)}…${raw.slice(-4)}`
}

function toLocalIsoDate(dateObj) {
  const yyyy = dateObj.getFullYear()
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0')
  const dd = String(dateObj.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

function buildQuickDateRange(daysBack) {
  const end = new Date()
  const start = new Date()
  start.setDate(end.getDate() - daysBack)
  return {
    from: toLocalIsoDate(start),
    to: toLocalIsoDate(end),
  }
}

function summarizeMetadata(metadata) {
  if (!metadata || typeof metadata !== 'object') return []
  const badges = []
  const prevStatus =
    metadata.previousStatus ?? metadata.previous_status ?? metadata.oldStatus
  const nextStatus =
    metadata.newStatus ?? metadata.new_status ?? metadata.status
  if (prevStatus && nextStatus) {
    badges.push(`${prevStatus} → ${nextStatus}`)
  } else if (nextStatus) {
    badges.push(`Trạng thái: ${nextStatus}`)
  }
  const escalateTo = metadata.escalateTo ?? metadata.escalate_to
  if (escalateTo) {
    badges.push(`Chuyển lên: ${escalateTo}`)
  }
  const targetType = metadata.targetType ?? metadata.target_type
  if (targetType) {
    badges.push(`Mục tiêu: ${targetType}`)
  }
  const role = metadata.role ?? metadata.assignedRole
  if (role) {
    badges.push(`Vai trò: ${role}`)
  }
  return badges.slice(0, 3)
}

function readFiltersFromParams(searchParams) {
  const rawLimit = Number(searchParams.get('limit'))
  const limit = AUDIT_PAGE_SIZE_OPTIONS.includes(rawLimit)
    ? rawLimit
    : DEFAULT_AUDIT_LOG_LIMIT
  const rawPage = Number(searchParams.get('page'))
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1

  return {
    action: searchParams.get('action') || '',
    entityType: searchParams.get('entityType') || '',
    departmentId: searchParams.get('departmentId') || '',
    actorId: searchParams.get('actorId') || '',
    entityId: searchParams.get('entityId') || '',
    from: searchParams.get('from') || '',
    to: searchParams.get('to') || '',
    page,
    limit,
  }
}

function writeFiltersToParams(filters) {
  const params = new URLSearchParams()
  if (filters.action.trim()) params.set('action', filters.action.trim())
  if (filters.entityType) params.set('entityType', filters.entityType)
  if (filters.departmentId) params.set('departmentId', filters.departmentId)
  if (filters.actorId.trim()) params.set('actorId', filters.actorId.trim())
  if (filters.entityId.trim()) params.set('entityId', filters.entityId.trim())
  if (filters.from) params.set('from', filters.from)
  if (filters.to) params.set('to', filters.to)
  if (filters.page > 1) params.set('page', String(filters.page))
  if (filters.limit !== DEFAULT_AUDIT_LOG_LIMIT) {
    params.set('limit', String(filters.limit))
  }
  return params
}

function CopyTextButton({ value, label }) {
  const [copied, setCopied] = useState(false)

  if (!value) return null

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(String(value))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Bỏ qua nếu trình duyệt chặn clipboard
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`Sao chép ${label}`}
      aria-label={`Sao chép ${label}`}
      className="inline-flex items-center gap-1 rounded-ulc-sm border border-ulc-border bg-ulc-surface px-2 py-0.5 text-[11px] font-semibold text-ulc-secondary transition-colors hover:bg-ulc-muted hover:text-ulc-text dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted dark:hover:text-ulc-dark-text"
    >
      {copied ? (
        <>
          <Check className="h-3 w-3 text-ulc-success dark:text-ulc-dark-success" />
          <span>Đã chép</span>
        </>
      ) : (
        <>
          <Copy className="h-3 w-3" />
          <span>Chép mã</span>
        </>
      )}
    </button>
  )
}

function AuditLogDetailModal({ item, onClose, onQuickFilter }) {
  useEffect(() => {
    if (!item) return undefined
    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [item, onClose])

  if (!item) return null

  const metadataEntries =
    item.metadata && typeof item.metadata === 'object'
      ? Object.entries(item.metadata)
      : []
  const isStudyGroupEntity = ['study_group', 'study_groups'].includes(
    item.entityType.toLowerCase(),
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="audit-detail-title"
    >
      <div
        className="fixed inset-0 bg-[rgba(5,9,18,0.52)] dark:bg-[rgba(5,9,18,0.75)]"
        onClick={onClose}
      />
      <div className="ulc-card relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col gap-4 overflow-y-auto p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-ulc-border pb-3 dark:border-ulc-dark-border">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-bold uppercase tracking-wider text-ulc-primary dark:text-ulc-dark-accent">
              Chi tiết bản ghi kiểm toán (NFR-AUD-01)
            </span>
            <h2
              id="audit-detail-title"
              className={`text-lg font-bold ${STRONG_TEXT}`}
            >
              {getActionLabel(item.action)}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại chi tiết"
            className="rounded-ulc-sm p-1.5 text-ulc-secondary hover:bg-ulc-muted hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted dark:hover:text-ulc-dark-text"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
          <div className="rounded-ulc-md border border-ulc-border bg-ulc-muted/60 p-3 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/60">
            <dt className={`font-semibold ${MUTED_TEXT}`}>Mã nhật ký (logId)</dt>
            <dd className="mt-1 flex flex-wrap items-center justify-between gap-2">
              <code className={`break-all font-mono text-[11px] ${STRONG_TEXT}`}>
                {item.logId}
              </code>
              <CopyTextButton value={item.logId} label="mã nhật ký" />
            </dd>
          </div>

          <div className="rounded-ulc-md border border-ulc-border bg-ulc-muted/60 p-3 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/60">
            <dt className={`font-semibold ${MUTED_TEXT}`}>Thời điểm ghi nhận</dt>
            <dd className={`mt-1 text-sm font-semibold ${STRONG_TEXT}`}>
              {formatDateTime(item.createdAt)}
            </dd>
          </div>

          <div className="rounded-ulc-md border border-ulc-border bg-ulc-muted/60 p-3 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/60">
            <dt className={`font-semibold ${MUTED_TEXT}`}>Người thực hiện</dt>
            <dd className="mt-1 flex flex-col gap-1">
              <span className={`text-sm font-semibold ${STRONG_TEXT}`}>
                {item.actorName ||
                  (item.actorId ? 'Người dùng hệ thống' : 'Hệ thống tự động (Cron)')}
              </span>
              {item.actorEmail && (
                <span className={MUTED_TEXT}>{item.actorEmail}</span>
              )}
              {item.actorId && (
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <code
                    className={`break-all font-mono text-[11px] ${MUTED_TEXT}`}
                  >
                    {item.actorId}
                  </code>
                  <CopyTextButton
                    value={item.actorId}
                    label="mã người thực hiện"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onQuickFilter({ actorId: item.actorId })
                      onClose()
                    }}
                    className="rounded-ulc-sm bg-ulc-accent-soft px-2 py-0.5 text-[11px] font-semibold text-ulc-primary hover:opacity-90 dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent"
                  >
                    Lọc theo người này
                  </button>
                </div>
              )}
            </dd>
          </div>

          <div className="rounded-ulc-md border border-ulc-border bg-ulc-muted/60 p-3 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/60">
            <dt className={`font-semibold ${MUTED_TEXT}`}>
              Đối tượng tác động
            </dt>
            <dd className="mt-1 flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`text-sm font-semibold ${STRONG_TEXT}`}>
                  {getEntityLabel(item.entityType)}
                </span>
                <code
                  className={`rounded bg-ulc-surface px-1.5 py-0.5 font-mono text-[11px] dark:bg-ulc-dark-surface ${MUTED_TEXT}`}
                >
                  {item.entityType}
                </code>
              </div>
              {item.entityId ? (
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <code
                    className={`break-all font-mono text-[11px] ${MUTED_TEXT}`}
                  >
                    {item.entityId}
                  </code>
                  <CopyTextButton value={item.entityId} label="mã đối tượng" />
                  <button
                    type="button"
                    onClick={() => {
                      onQuickFilter({ entityId: item.entityId })
                      onClose()
                    }}
                    className="rounded-ulc-sm bg-ulc-accent-soft px-2 py-0.5 text-[11px] font-semibold text-ulc-primary hover:opacity-90 dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent"
                  >
                    Lọc đối tượng này
                  </button>
                  {isStudyGroupEntity && (
                    <Link
                      to={`/rooms/${encodeURIComponent(item.entityId)}`}
                      className="rounded-ulc-sm border border-ulc-border bg-ulc-surface px-2 py-0.5 text-[11px] font-semibold text-ulc-primary hover:underline dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-accent"
                    >
                      Mở phòng
                    </Link>
                  )}
                </div>
              ) : (
                <span className={MUTED_TEXT}>Không gắn mã định danh riêng</span>
              )}
            </dd>
          </div>
        </dl>

        {/* Mã hành động & Lý do */}
        <div className="flex flex-col gap-2 rounded-ulc-md border border-ulc-border bg-ulc-surface p-3.5 text-xs dark:border-ulc-dark-border dark:bg-ulc-dark-surface">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`font-semibold ${MUTED_TEXT}`}>Mã hành động:</span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-ulc-badge px-2.5 py-0.5 font-semibold ${getActionTone(item.action)}`}
            >
              <span>{getActionLabel(item.action)}</span>
              <code className="font-mono text-[11px] opacity-85">
                ({item.action})
              </code>
            </span>
          </div>
          <div>
            <span className={`font-semibold ${MUTED_TEXT}`}>
              Lý do / Ghi chú kiểm toán:
            </span>
            <p className={`mt-1 whitespace-pre-wrap text-sm ${STRONG_TEXT}`}>
              {item.reason || 'Không có ghi chú lý do kèm theo.'}
            </p>
          </div>
        </div>

        {/* Dữ liệu thay đổi (Metadata) */}
        <div className="flex flex-col gap-2">
          <h3 className={`text-xs font-bold uppercase tracking-wider ${MUTED_TEXT}`}>
            Dữ liệu thay đổi chi tiết (Metadata)
          </h3>
          {metadataEntries.length === 0 ? (
            <p
              className={`rounded-ulc-md border border-dashed border-ulc-border p-3 text-xs dark:border-ulc-dark-border ${MUTED_TEXT}`}
            >
              Bản ghi này không đính kèm trường metadata bổ sung.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {metadataEntries.map(([key, val]) => (
                  <div
                    key={key}
                    className="rounded-ulc-sm border border-ulc-border bg-ulc-muted/50 px-3 py-2 text-xs dark:border-ulc-dark-border dark:bg-ulc-dark-muted/50"
                  >
                    <div className={`font-mono text-[11px] ${MUTED_TEXT}`}>
                      {key}
                    </div>
                    <div
                      className={`mt-0.5 break-words font-semibold ${STRONG_TEXT}`}
                    >
                      {val === null || val === undefined
                        ? 'null'
                        : typeof val === 'object'
                          ? JSON.stringify(val)
                          : String(val)}
                    </div>
                  </div>
                ))}
              </div>
              <pre className="max-h-48 overflow-auto rounded-ulc-md border border-ulc-border bg-ulc-muted p-3 font-mono text-xs text-ulc-text dark:border-ulc-dark-border dark:bg-ulc-dark-muted dark:text-ulc-dark-text">
                {JSON.stringify(item.metadata, null, 2)}
              </pre>
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-ulc-border pt-3 dark:border-ulc-dark-border">
          <button
            type="button"
            onClick={onClose}
            className="ulc-btn-secondary px-4 py-2 text-xs"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  )
}

export default function AuditLogPage() {
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()

  const session = getAuthSession()
  const role = session?.user?.role || ''
  const isSchoolAdmin = role === 'SchoolAdmin'
  const hasRoleAccess = ANALYTICS_ROLES.includes(role)
  const loginPath = buildLoginPath(location.pathname + location.search)

  const initialFilters = useMemo(
    () => readFiltersFromParams(searchParams),
    // Khởi tạo từ URL ở lần mount đầu tiên
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const [draft, setDraft] = useState(initialFilters)
  const [applied, setApplied] = useState(initialFilters)
  const [showAdvancedUuid, setShowAdvancedUuid] = useState(
    Boolean(initialFilters.actorId || initialFilters.entityId),
  )
  const [validationError, setValidationError] = useState('')

  const [departments, setDepartments] = useState([])
  const [logsData, setLogsData] = useState({
    items: [],
    pagination: {
      page: 1,
      limit: DEFAULT_AUDIT_LOG_LIMIT,
      total: 0,
      totalPages: 0,
    },
  })
  const [loadState, setLoadState] = useState('loading')
  const [loadError, setLoadError] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [selectedLog, setSelectedLog] = useState(null)

  useEffect(() => {
    if (!session || !hasRoleAccess || !isSchoolAdmin) return undefined
    const controller = new AbortController()
    fetchAnalyticsDepartments({ signal: controller.signal })
      .then((list) => setDepartments(list))
      .catch(() => {})
    return () => controller.abort()
  }, [session, hasRoleAccess, isSchoolAdmin])

  useEffect(() => {
    if (!session || !hasRoleAccess) return undefined
    const controller = new AbortController()

    fetchAuditLogs(
      {
        actorId: applied.actorId,
        departmentId: isSchoolAdmin ? applied.departmentId : '',
        action: applied.action,
        entityType: applied.entityType,
        entityId: applied.entityId,
        from: applied.from,
        to: applied.to,
        page: applied.page,
        limit: applied.limit,
      },
      { signal: controller.signal },
    )
      .then((result) => {
        setLogsData(result)
        setLoadError(null)
        setLoadState('ready')
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return
        setLoadError(err)
        setLoadState('error')
      })

    return () => controller.abort()
  }, [session, hasRoleAccess, isSchoolAdmin, applied, reloadKey])

  const activeFilterCount = useMemo(() => {
    let count = 0
    if (applied.action.trim()) count += 1
    if (applied.entityType) count += 1
    if (isSchoolAdmin && applied.departmentId) count += 1
    if (applied.actorId.trim()) count += 1
    if (applied.entityId.trim()) count += 1
    if (applied.from) count += 1
    if (applied.to) count += 1
    return count
  }, [applied, isSchoolAdmin])

  function commitFilters(nextFilters) {
    const cleanActor = nextFilters.actorId.trim()
    const cleanEntity = nextFilters.entityId.trim()
    if (cleanActor && !isValidUuid(cleanActor)) {
      setValidationError(
        'Mã người thực hiện (actorId) phải đúng định dạng UUID 36 ký tự.',
      )
      setShowAdvancedUuid(true)
      return
    }
    if (cleanEntity && !isValidUuid(cleanEntity)) {
      setValidationError(
        'Mã đối tượng (entityId) phải đúng định dạng UUID 36 ký tự.',
      )
      setShowAdvancedUuid(true)
      return
    }
    if (nextFilters.from && nextFilters.to && nextFilters.from > nextFilters.to) {
      setValidationError(
        'Ngày bắt đầu (Từ ngày) không được lớn hơn ngày kết thúc (Đến ngày).',
      )
      return
    }

    setValidationError('')
    setDraft(nextFilters)
    setApplied(nextFilters)
    setLoadState('loading')
    setSearchParams(writeFiltersToParams(nextFilters), { replace: true })
  }

  function handleSubmitSearch(event) {
    event.preventDefault()
    commitFilters({ ...draft, page: 1 })
  }

  function handleResetFilters() {
    const empty = {
      action: '',
      entityType: '',
      departmentId: '',
      actorId: '',
      entityId: '',
      from: '',
      to: '',
      page: 1,
      limit: applied.limit,
    }
    commitFilters(empty)
  }

  function handleQuickFilter(patch) {
    if (patch.actorId || patch.entityId) {
      setShowAdvancedUuid(true)
    }
    commitFilters({
      ...applied,
      ...draft,
      ...patch,
      page: 1,
    })
  }

  function handleApplyDatePreset(daysBack) {
    const range = daysBack === null ? { from: '', to: '' } : buildQuickDateRange(daysBack)
    commitFilters({
      ...draft,
      ...range,
      page: 1,
    })
  }

  function handlePageChange(nextPage) {
    commitFilters({
      ...applied,
      page: Math.max(1, nextPage),
    })
  }

  function handleLimitChange(nextLimit) {
    commitFilters({
      ...applied,
      limit: Number(nextLimit) || DEFAULT_AUDIT_LOG_LIMIT,
      page: 1,
    })
  }

  function handleRefresh() {
    setLoadState('loading')
    setReloadKey((k) => k + 1)
  }

  if (!session) {
    return (
      <div className="ulc-card mx-auto flex w-full max-w-xl flex-col items-start gap-4 p-6">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="h-5 w-5 text-ulc-warning dark:text-ulc-dark-warning" />
          <h1 className={`text-xl font-bold ${STRONG_TEXT}`}>
            Yêu cầu đăng nhập quản trị
          </h1>
        </div>
        <p className={`text-sm ${MUTED_TEXT}`}>
          Vui lòng đăng nhập bằng tài khoản Admin trường hoặc Admin khoa để tra
          cứu Nhật ký hệ thống (AuditLog).
        </p>
        <Link to={loginPath} className="ulc-btn-primary">
          Đăng nhập ngay
        </Link>
      </div>
    )
  }

  if (!hasRoleAccess) {
    return (
      <div
        role="alert"
        className="ulc-card mx-auto flex w-full max-w-xl flex-col items-start gap-4 p-6"
      >
        <div className="flex items-center gap-2.5 text-ulc-danger dark:text-ulc-dark-danger">
          <ShieldAlert className="h-5 w-5" />
          <h1 className="text-xl font-bold">Không đủ quyền truy cập</h1>
        </div>
        <p className={`text-sm ${MUTED_TEXT}`}>
          Trang tra cứu Nhật ký hệ thống chỉ dành cho{' '}
          <strong>Admin trường</strong> và <strong>Admin khoa</strong> (AC-10).
        </p>
        <Link to="/rooms" className="ulc-btn-secondary">
          Quay về Khám phá phòng học
        </Link>
      </div>
    )
  }

  const { items, pagination } = logsData
  const presetValues = AUDIT_ACTION_PRESETS.map((p) => p.value)
  const selectedPresetAction = presetValues.includes(draft.action)
    ? draft.action
    : ''
  const dashboardBackLink =
    isSchoolAdmin && applied.departmentId
      ? `/admin/dashboard?departmentId=${encodeURIComponent(applied.departmentId)}`
      : '/admin/dashboard'

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
      {/* Header trang AuditLog */}
      <header className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ulc-primary dark:text-ulc-dark-accent">
              <ScrollText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Quản trị / Nhật ký hệ thống</span>
            </span>
            <span className="rounded-ulc-badge bg-ulc-accent-soft px-2.5 py-0.5 text-xs font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
              {isSchoolAdmin
                ? 'Phạm vi: Toàn trường'
                : 'Phạm vi: Khoa được phân công'}
            </span>
          </div>
          <h1
            className={`text-2xl font-bold tracking-tight sm:text-3xl ${STRONG_TEXT}`}
          >
            Nhật ký kiểm toán hệ thống (AuditLog)
          </h1>
          <p className={`text-sm ${MUTED_TEXT}`}>
            Tra cứu lịch sử bất biến của mọi thao tác quản trị, kiểm duyệt, phân
            quyền và vòng đời phòng học (FR-ADMIN-09, NFR-AUD-01).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loadState === 'loading'}
            className="ulc-btn-secondary px-3.5 py-2.5 text-xs"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadState === 'loading' ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Làm mới</span>
          </button>

          <Link
            to={dashboardBackLink}
            className="ulc-btn-secondary px-3.5 py-2.5 text-xs"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Về Dashboard thống kê</span>
          </Link>
        </div>
      </header>

      {/* Bộ lọc tra cứu AuditLog */}
      <form
        onSubmit={handleSubmitSearch}
        className="ulc-card flex flex-col gap-4 p-5"
        aria-label="Bộ lọc tra cứu Nhật ký hệ thống"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Filter
              className="h-4 w-4 text-ulc-primary dark:text-ulc-dark-accent"
              aria-hidden="true"
            />
            <h2 className={`text-sm font-bold ${STRONG_TEXT}`}>
              Bộ lọc tra cứu nhật ký
            </h2>
            {activeFilterCount > 0 && (
              <span className="rounded-ulc-badge bg-ulc-accent-soft px-2 py-0.5 text-[11px] font-bold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                Đang áp dụng {activeFilterCount} bộ lọc
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className={`mr-1 hidden sm:inline ${MUTED_TEXT}`}>
              Chọn nhanh thời gian:
            </span>
            <button
              type="button"
              onClick={() => handleApplyDatePreset(0)}
              className="rounded-ulc-sm border border-ulc-border bg-ulc-muted px-2.5 py-1 font-semibold text-ulc-text hover:bg-ulc-accent-soft hover:text-ulc-primary dark:border-ulc-dark-border dark:bg-ulc-dark-muted dark:text-ulc-dark-text dark:hover:bg-ulc-dark-accent-soft dark:hover:text-ulc-dark-accent"
            >
              Hôm nay
            </button>
            <button
              type="button"
              onClick={() => handleApplyDatePreset(6)}
              className="rounded-ulc-sm border border-ulc-border bg-ulc-muted px-2.5 py-1 font-semibold text-ulc-text hover:bg-ulc-accent-soft hover:text-ulc-primary dark:border-ulc-dark-border dark:bg-ulc-dark-muted dark:text-ulc-dark-text dark:hover:bg-ulc-dark-accent-soft dark:hover:text-ulc-dark-accent"
            >
              7 ngày qua
            </button>
            <button
              type="button"
              onClick={() => handleApplyDatePreset(29)}
              className="rounded-ulc-sm border border-ulc-border bg-ulc-muted px-2.5 py-1 font-semibold text-ulc-text hover:bg-ulc-accent-soft hover:text-ulc-primary dark:border-ulc-dark-border dark:bg-ulc-dark-muted dark:text-ulc-dark-text dark:hover:bg-ulc-dark-accent-soft dark:hover:text-ulc-dark-accent"
            >
              30 ngày qua
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {/* Chọn nhanh hành động */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="audit-action-preset"
              className={`text-xs font-semibold ${MUTED_TEXT}`}
            >
              Nhóm hành động mẫu
            </label>
            <select
              id="audit-action-preset"
              value={selectedPresetAction}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, action: e.target.value }))
              }
              className="ulc-select py-2.5 text-xs"
            >
              {AUDIT_ACTION_PRESETS.map((opt) => (
                <option key={opt.value || 'all'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Từ khóa mã hành động tùy chỉnh */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="audit-action-input"
              className={`text-xs font-semibold ${MUTED_TEXT}`}
            >
              Từ khóa mã hành động
            </label>
            <input
              id="audit-action-input"
              type="text"
              maxLength={MAX_ACTION_FILTER_LENGTH}
              value={draft.action}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, action: e.target.value }))
              }
              placeholder="VD: APPROVE_GROUP, REPORT..."
              className="ulc-input py-2.5 text-xs"
            />
          </div>

          {/* Loại đối tượng */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="audit-entity-type"
              className={`text-xs font-semibold ${MUTED_TEXT}`}
            >
              Loại đối tượng
            </label>
            <select
              id="audit-entity-type"
              value={draft.entityType}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, entityType: e.target.value }))
              }
              className="ulc-select py-2.5 text-xs"
            >
              {AUDIT_ENTITY_OPTIONS.map((opt) => (
                <option key={opt.value || 'all'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Khoa (chỉ SchoolAdmin) */}
          {isSchoolAdmin ? (
            <div className="flex flex-col gap-1">
              <label
                htmlFor="audit-department"
                className={`text-xs font-semibold ${MUTED_TEXT}`}
              >
                Phạm vi Khoa
              </label>
              <select
                id="audit-department"
                value={draft.departmentId}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    departmentId: e.target.value,
                  }))
                }
                className="ulc-select py-2.5 text-xs"
              >
                <option value="">Toàn trường (Tất cả khoa)</option>
                {departments.map((dept) => (
                  <option key={dept.departmentId} value={dept.departmentId}>
                    {dept.code ? `${dept.code} — ${dept.name}` : dept.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              <span className={`text-xs font-semibold ${MUTED_TEXT}`}>
                Phạm vi dữ liệu
              </span>
              <div className="flex h-[39px] items-center rounded-ulc-control border border-ulc-border bg-ulc-muted px-3 text-xs font-medium text-ulc-secondary dark:border-ulc-dark-border dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
                Giới hạn theo Khoa được giao (AC-10)
              </div>
            </div>
          )}

          {/* Từ ngày */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="audit-date-from"
              className={`inline-flex items-center gap-1 text-xs font-semibold ${MUTED_TEXT}`}
            >
              <Calendar className="h-3 w-3" aria-hidden="true" />
              <span>Từ ngày</span>
            </label>
            <input
              id="audit-date-from"
              type="date"
              value={draft.from}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, from: e.target.value }))
              }
              className="ulc-input py-2 text-xs"
            />
          </div>

          {/* Đến ngày */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="audit-date-to"
              className={`inline-flex items-center gap-1 text-xs font-semibold ${MUTED_TEXT}`}
            >
              <Calendar className="h-3 w-3" aria-hidden="true" />
              <span>Đến ngày</span>
            </label>
            <input
              id="audit-date-to"
              type="date"
              value={draft.to}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, to: e.target.value }))
              }
              className="ulc-input py-2 text-xs"
            />
          </div>

          {/* Nút bật lọc nâng cao theo UUID + Nút Tìm kiếm / Đặt lại */}
          <div className="flex flex-wrap items-end gap-2 sm:col-span-2">
            <button
              type="submit"
              disabled={loadState === 'loading'}
              className="ulc-btn-primary px-4 py-2.5 text-xs"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tra cứu</span>
            </button>

            <button
              type="button"
              onClick={handleResetFilters}
              disabled={activeFilterCount === 0 && !validationError}
              className="ulc-btn-secondary px-3.5 py-2.5 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Đặt lại</span>
            </button>

            <button
              type="button"
              aria-expanded={showAdvancedUuid}
              onClick={() => setShowAdvancedUuid((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-ulc-control border border-ulc-border bg-ulc-surface px-3 py-2.5 text-xs font-semibold text-ulc-secondary transition-colors hover:bg-ulc-muted hover:text-ulc-text dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted dark:hover:text-ulc-dark-text"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {showAdvancedUuid ? 'Ẩn lọc mã UUID' : 'Lọc theo mã UUID'}
              </span>
            </button>
          </div>
        </div>

        {/* Hàng lọc nâng cao theo UUID người thực hiện / đối tượng */}
        {showAdvancedUuid && (
          <div className="grid grid-cols-1 gap-3 border-t border-ulc-border pt-3 dark:border-ulc-dark-border sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="audit-actor-id"
                className={`text-xs font-semibold ${MUTED_TEXT}`}
              >
                Mã UUID người thực hiện (actorId)
              </label>
              <input
                id="audit-actor-id"
                type="text"
                value={draft.actorId}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, actorId: e.target.value }))
                }
                placeholder="VD: 550e8400-e29b-41d4-a716-446655440001"
                className="ulc-input py-2 font-mono text-xs"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label
                htmlFor="audit-entity-id"
                className={`text-xs font-semibold ${MUTED_TEXT}`}
              >
                Mã UUID đối tượng (entityId)
              </label>
              <input
                id="audit-entity-id"
                type="text"
                value={draft.entityId}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, entityId: e.target.value }))
                }
                placeholder="VD: 770e8400-e29b-41d4-a716-446655440011"
                className="ulc-input py-2 font-mono text-xs"
              />
            </div>
          </div>
        )}

        {validationError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-ulc-md border border-ulc-danger/45 bg-ulc-danger-bg px-3.5 py-2 text-xs font-medium text-ulc-danger dark:border-ulc-dark-danger/45 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger"
          >
            <span>{validationError}</span>
            <button
              type="button"
              onClick={() => setValidationError('')}
              className="underline"
            >
              Đóng
            </button>
          </div>
        )}
      </form>

      {/* Trạng thái tải / lỗi / danh sách */}
      {loadState === 'loading' && (
        <div
          className="ulc-card flex flex-col gap-3 p-6"
          aria-busy="true"
          aria-label="Đang tải nhật ký hệ thống"
        >
          {[1, 2, 3, 4, 5].map((idx) => (
            <div
              key={idx}
              className="h-12 animate-pulse rounded-ulc-sm bg-ulc-muted dark:bg-ulc-dark-muted"
            />
          ))}
        </div>
      )}

      {loadState === 'error' && (
        <div
          role="alert"
          className="ulc-card flex flex-col items-start gap-3 border-ulc-danger/45 bg-ulc-danger-bg/60 p-6 dark:border-ulc-dark-danger/40 dark:bg-ulc-dark-danger-bg/45"
        >
          <div className="flex items-center gap-2 text-ulc-danger dark:text-ulc-dark-danger">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <h2 className="text-base font-bold">
              Không thể tải danh sách Nhật ký hệ thống
            </h2>
          </div>
          <p className={`text-sm ${STRONG_TEXT}`}>
            {loadError?.message ||
              'Đã xảy ra lỗi khi truy vấn dữ liệu AuditLog.'}
          </p>
          <div className="flex flex-wrap gap-2">
            {loadError?.status === 401 ? (
              <Link to={loginPath} className="ulc-btn-primary text-xs">
                Đăng nhập lại
              </Link>
            ) : (
              <button
                type="button"
                onClick={handleRefresh}
                className="ulc-btn-primary text-xs"
              >
                Thử lại
              </button>
            )}
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="ulc-btn-secondary text-xs"
              >
                Xóa bộ lọc
              </button>
            )}
          </div>
        </div>
      )}

      {loadState === 'ready' && (
        <section className="ulc-card flex flex-col overflow-hidden">
          {/* Thanh thông tin tổng quan kết quả */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ulc-border px-5 py-3.5 text-xs dark:border-ulc-dark-border">
            <div className={MUTED_TEXT}>
              Tổng cộng{' '}
              <strong className={STRONG_TEXT}>
                {pagination.total.toLocaleString('vi-VN')}
              </strong>{' '}
              bản ghi nhật ký
              {pagination.totalPages > 0 && (
                <span>
                  {' '}
                  · Trang{' '}
                  <strong className={STRONG_TEXT}>{pagination.page}</strong>/
                  {pagination.totalPages}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="audit-page-size" className={MUTED_TEXT}>
                Hiển thị:
              </label>
              <select
                id="audit-page-size"
                value={applied.limit}
                onChange={(e) => handleLimitChange(e.target.value)}
                className="rounded-ulc-sm border border-ulc-border bg-ulc-surface px-2 py-1 text-xs font-semibold text-ulc-text dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-text"
              >
                {AUDIT_PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>
                    {size} dòng / trang
                  </option>
                ))}
              </select>
            </div>
          </div>

          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
              <ScrollText
                className={`h-9 w-9 opacity-45 ${MUTED_TEXT}`}
                aria-hidden="true"
              />
              <div className="flex flex-col gap-1">
                <p className={`text-sm font-semibold ${STRONG_TEXT}`}>
                  Không tìm thấy bản ghi nhật ký phù hợp
                </p>
                <p className={`text-xs ${MUTED_TEXT}`}>
                  Hãy thử mở rộng khoảng thời gian hoặc đặt lại các điều kiện
                  lọc hiện tại.
                </p>
              </div>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="ulc-btn-secondary px-3.5 py-2 text-xs"
                >
                  Xóa toàn bộ bộ lọc
                </button>
              )}
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <table className="w-full min-w-[880px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-ulc-border bg-ulc-muted/75 text-[11px] font-bold uppercase tracking-wider text-ulc-secondary dark:border-ulc-dark-border dark:bg-ulc-dark-muted/75 dark:text-ulc-dark-secondary">
                    <th scope="col" className="px-4 py-3">
                      Thời gian
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Người thực hiện
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Hành động
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Đối tượng
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Lý do &amp; Thay đổi
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Chi tiết
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ulc-border dark:divide-ulc-dark-border">
                  {items.map((item) => {
                    const metaBadges = summarizeMetadata(item.metadata)
                    return (
                      <tr
                        key={item.logId}
                        className="transition-colors hover:bg-ulc-muted/45 dark:hover:bg-ulc-dark-muted/45"
                      >
                        {/* Thời gian */}
                        <td
                          className={`whitespace-nowrap px-4 py-3.5 font-medium tabular-nums ${STRONG_TEXT}`}
                        >
                          {formatDateTime(item.createdAt)}
                        </td>

                        {/* Người thực hiện */}
                        <td className="px-4 py-3.5">
                          <div className="flex flex-col gap-0.5">
                            <span className={`font-semibold ${STRONG_TEXT}`}>
                              {item.actorName ||
                                (item.actorId
                                  ? 'Người dùng hệ thống'
                                  : 'Hệ thống (Tự động)')}
                            </span>
                            {item.actorEmail && (
                              <span className={`text-[11px] ${MUTED_TEXT}`}>
                                {item.actorEmail}
                              </span>
                            )}
                            {item.actorId && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleQuickFilter({ actorId: item.actorId })
                                }
                                title={`Lọc các hành động của ${item.actorName || item.actorId}`}
                                className="mt-0.5 inline-flex w-fit items-center gap-1 text-[11px] font-semibold text-ulc-primary hover:underline dark:text-ulc-dark-accent"
                              >
                                <UserCheck
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                                <span>{shortenUuid(item.actorId)}</span>
                              </button>
                            )}
                          </div>
                        </td>

                        {/* Hành động */}
                        <td className="px-4 py-3.5">
                          <div className="flex flex-col items-start gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickFilter({ action: item.action })
                              }
                              title={`Lọc theo mã hành động ${item.action}`}
                              className={`inline-flex rounded-ulc-badge px-2.5 py-0.5 font-semibold transition-opacity hover:opacity-85 ${getActionTone(item.action)}`}
                            >
                              {getActionLabel(item.action)}
                            </button>
                            <code
                              className={`font-mono text-[10px] ${MUTED_TEXT}`}
                            >
                              {item.action}
                            </code>
                          </div>
                        </td>

                        {/* Đối tượng */}
                        <td className="px-4 py-3.5">
                          <div className="flex flex-col items-start gap-0.5">
                            <span className={`font-semibold ${STRONG_TEXT}`}>
                              {getEntityLabel(item.entityType)}
                            </span>
                            {item.entityId ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleQuickFilter({ entityId: item.entityId })
                                }
                                title={`Lọc lịch sử của đối tượng ${item.entityId}`}
                                className="font-mono text-[11px] text-ulc-primary hover:underline dark:text-ulc-dark-accent"
                              >
                                {shortenUuid(item.entityId)}
                              </button>
                            ) : (
                              <span className={`text-[11px] ${MUTED_TEXT}`}>
                                —
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Lý do & Thay đổi */}
                        <td className="max-w-xs px-4 py-3.5">
                          <div className="flex flex-col gap-1">
                            <p
                              className={`line-clamp-2 break-words ${item.reason ? STRONG_TEXT : MUTED_TEXT}`}
                            >
                              {item.reason || '—'}
                            </p>
                            {metaBadges.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {metaBadges.map((badge) => (
                                  <span
                                    key={badge}
                                    className="rounded border border-ulc-border bg-ulc-muted px-1.5 py-0.5 text-[10px] font-medium text-ulc-secondary dark:border-ulc-dark-border dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary"
                                  >
                                    {badge}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Chi tiết */}
                        <td className="whitespace-nowrap px-4 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedLog(item)}
                            className="inline-flex items-center gap-1 rounded-ulc-control border border-ulc-border bg-ulc-surface px-2.5 py-1.5 text-xs font-semibold text-ulc-text transition-colors hover:bg-ulc-accent-soft hover:text-ulc-primary dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-text dark:hover:bg-ulc-dark-accent-soft dark:hover:text-ulc-dark-accent"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Chi tiết</span>
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Phân trang */}
          {pagination.totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ulc-border px-5 py-3.5 text-xs dark:border-ulc-dark-border">
              <span className={MUTED_TEXT}>
                Hiển thị {(pagination.page - 1) * pagination.limit + 1}–
                {Math.min(
                  pagination.page * pagination.limit,
                  pagination.total,
                )}{' '}
                trong {pagination.total.toLocaleString('vi-VN')} bản ghi
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => handlePageChange(pagination.page - 1)}
                  className="inline-flex items-center gap-1 rounded-ulc-control border border-ulc-border bg-ulc-surface px-3 py-1.5 font-semibold text-ulc-text transition-colors hover:bg-ulc-muted disabled:cursor-not-allowed disabled:opacity-50 dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-text dark:hover:bg-ulc-dark-muted"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Trước</span>
                </button>
                <span className={`px-2 font-semibold ${STRONG_TEXT}`}>
                  Trang {pagination.page} / {pagination.totalPages}
                </span>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => handlePageChange(pagination.page + 1)}
                  className="inline-flex items-center gap-1 rounded-ulc-control border border-ulc-border bg-ulc-surface px-3 py-1.5 font-semibold text-ulc-text transition-colors hover:bg-ulc-muted disabled:cursor-not-allowed disabled:opacity-50 dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-text dark:hover:bg-ulc-dark-muted"
                >
                  <span>Sau</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      <AuditLogDetailModal
        item={selectedLog}
        onClose={() => setSelectedLog(null)}
        onQuickFilter={handleQuickFilter}
      />
    </div>
  )
}
