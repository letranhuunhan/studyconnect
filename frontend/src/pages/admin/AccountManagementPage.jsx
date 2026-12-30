import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { buildLoginPath, getAuthSession } from '../../services/authApi'
import {
  ACCOUNT_STATUS,
  ACCOUNT_STATUS_LABELS,
  ASSIGNABLE_ROLES,
  MAX_PAGE_LIMIT,
  MAX_REASON_LENGTH,
  MODERATOR_CATEGORIES,
  PAGE_LIMIT,
  SYSTEM_ROLE,
  SYSTEM_ROLE_LABELS,
  createStaffAccount,
  fetchAdminUsers,
  fetchDepartments,
  revokeUserRole,
  updateUserRoleScope,
  updateUserStatus,
} from '../../services/adminAccountApi'

// [T-14] Admin trường: khóa/mở khóa tài khoản (FR-AUTH-06) và phân công phạm vi (FR-ADMIN-01)
// Gọi API T-13 theo docs/api-t13.md

const MUTED_TEXT_CLASS = 'text-ulc-secondary dark:text-ulc-dark-secondary'
const STRONG_TEXT_CLASS = 'text-ulc-text dark:text-ulc-dark-text'
const BADGE_CLASS =
  'inline-flex rounded-ulc-badge bg-ulc-accent-soft px-2.5 py-1 text-xs font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
const DANGER_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-2 rounded-ulc-control bg-red-600 px-[18px] py-3 text-sm font-semibold leading-[19px] text-white transition-colors hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500/40 disabled:cursor-not-allowed disabled:opacity-60'
const SMALL_BUTTON_CLASS =
  'inline-flex items-center justify-center rounded-ulc-control border border-ulc-border px-3 py-1.5 text-xs font-semibold text-ulc-text transition-colors hover:bg-ulc-muted disabled:cursor-not-allowed disabled:opacity-60 dark:border-ulc-dark-border dark:text-ulc-dark-text dark:hover:bg-ulc-dark-muted'
const SMALL_DANGER_BUTTON_CLASS =
  'inline-flex items-center justify-center rounded-ulc-control border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-red-500/50 dark:text-red-300 dark:hover:bg-red-500/10'

const STATUS_BADGE_CLASS = {
  [ACCOUNT_STATUS.ACTIVE]: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  [ACCOUNT_STATUS.PENDING]: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200',
  [ACCOUNT_STATUS.SUSPENDED]: 'bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300',
  [ACCOUNT_STATUS.DISABLED]: 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300',
}

// docs/api-t13.md 3.3: khóa/vô hiệu hóa bắt buộc lý do; mở khóa lý do tùy chọn
const STATUS_ACTIONS = {
  suspend: {
    status: ACCOUNT_STATUS.SUSPENDED,
    label: 'Khóa tạm thời',
    title: 'Khóa tạm thời tài khoản',
    hint: 'Người dùng bị chặn ngay ở mọi API cho tới khi được mở khóa.',
    danger: true,
    reasonRequired: true,
  },
  disable: {
    status: ACCOUNT_STATUS.DISABLED,
    label: 'Vô hiệu hóa',
    title: 'Vô hiệu hóa tài khoản',
    hint: 'Dùng cho vi phạm nghiêm trọng. Có thể mở khóa lại sau.',
    danger: true,
    reasonRequired: true,
  },
  unlock: {
    status: ACCOUNT_STATUS.ACTIVE,
    label: 'Mở khóa',
    title: 'Mở khóa tài khoản',
    hint: 'Tài khoản trở lại trạng thái Đang hoạt động.',
    danger: false,
    reasonRequired: false,
  },
}

const TABS = [
  { id: 'accounts', label: 'Tài khoản' },
  { id: 'scopes', label: 'Phân công phạm vi' },
]

function formatDate(value) {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('vi-VN')
}

function categoryLabel(value) {
  return MODERATOR_CATEGORIES.find((item) => item.value === value)?.label || value
}

function staffRoles(user) {
  return (user?.roles || []).filter((item) => ASSIGNABLE_ROLES.includes(item.role))
}

function isSchoolAdmin(user) {
  return (user?.roles || []).some((item) => item.role === SYSTEM_ROLE.SCHOOL_ADMIN)
}

function useDebouncedValue(value, delay = 350) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}

function StatusBadge({ status }) {
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-ulc-badge px-2.5 py-1 text-xs font-semibold ${STATUS_BADGE_CLASS[status] || BADGE_CLASS}`}
    >
      {ACCOUNT_STATUS_LABELS[status] || status}
    </span>
  )
}

function RoleBadge({ assignment }) {
  const parts = [SYSTEM_ROLE_LABELS[assignment.role] || assignment.role]
  if (ASSIGNABLE_ROLES.includes(assignment.role)) {
    parts.push(assignment.departmentName || 'Toàn trường')
  }
  if (assignment.assignedCategory) parts.push(categoryLabel(assignment.assignedCategory))
  return <span className={BADGE_CLASS}>{parts.join(' · ')}</span>
}

// Hộp thoại tạo mới tài khoản quản trị (Admin khoa / Người kiểm duyệt - FR-ADMIN-01)
function CreateStaffDialog({ departments, onCancel, onCreated }) {
  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState(SYSTEM_ROLE.DEPARTMENT_ADMIN)
  const [departmentIds, setDepartmentIds] = useState([])
  const [assignedCategory, setAssignedCategory] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape' && !isSubmitting) onCancel()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isSubmitting, onCancel])

  function toggleDept(deptId) {
    setDepartmentIds((prev) =>
      prev.includes(deptId) ? prev.filter((id) => id !== deptId) : [...prev, deptId],
    )
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!email.trim() || !fullName.trim() || password.length < 8) {
      setError('Vui lòng nhập đầy đủ email trường, họ tên và mật khẩu tối thiểu 8 ký tự.')
      return
    }
    if (role === SYSTEM_ROLE.DEPARTMENT_ADMIN && departmentIds.length === 0) {
      setError('Admin khoa bắt buộc phải chọn ít nhất 1 khoa phụ trách.')
      return
    }
    setIsSubmitting(true)
    setError('')
    try {
      const created = await createStaffAccount({
        email,
        fullName,
        password,
        role,
        departmentIds,
        assignedCategory,
      })
      onCreated(created, `Đã tạo tài khoản ${SYSTEM_ROLE_LABELS[role]} cho ${email.trim().toLowerCase()}.`)
    } catch (err) {
      setError(err?.message || 'Không thể tạo tài khoản quản trị.')
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="create-staff-title">
      <div
        className="absolute inset-0 bg-[rgba(5,9,18,0.48)] dark:bg-[rgba(5,9,18,0.72)]"
        onClick={isSubmitting ? undefined : onCancel}
      />
      <form
        onSubmit={handleSubmit}
        className="ulc-card relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col gap-4 overflow-y-auto p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="create-staff-title" className={`text-lg font-semibold ${STRONG_TEXT_CLASS}`}>
            Tạo tài khoản quản trị (FR-ADMIN-01)
          </h2>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            aria-label="Đóng"
            className={`-mr-2 -mt-1 rounded-ulc-control px-2 text-xl leading-none ${MUTED_TEXT_CLASS} hover:text-ulc-text dark:hover:text-ulc-dark-text`}
          >
            ×
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
          <div className="flex flex-col gap-1 sm:col-span-2">
            <label htmlFor="staff-email" className={`font-semibold ${STRONG_TEXT_CLASS}`}>
              Email trường *
            </label>
            <input
              id="staff-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={isSubmitting}
              placeholder="VD: admin.cntt@hcmus.edu.vn"
              className="ulc-input py-2.5 text-xs"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="staff-fullname" className={`font-semibold ${STRONG_TEXT_CLASS}`}>
              Họ và tên *
            </label>
            <input
              id="staff-fullname"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={isSubmitting}
              placeholder="Nguyễn Văn A"
              className="ulc-input py-2.5 text-xs"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="staff-password" className={`font-semibold ${STRONG_TEXT_CLASS}`}>
              Mật khẩu tạm (≥ 8 ký tự) *
            </label>
            <input
              id="staff-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={isSubmitting}
              placeholder="Tối thiểu 8 ký tự"
              className="ulc-input py-2.5 text-xs"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="staff-role" className={`font-semibold ${STRONG_TEXT_CLASS}`}>
              Vai trò *
            </label>
            <select
              id="staff-role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              disabled={isSubmitting}
              className="ulc-select py-2.5 text-xs"
            >
              {ASSIGNABLE_ROLES.map((r) => (
                <option key={r} value={r}>
                  {SYSTEM_ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
          {role === SYSTEM_ROLE.MODERATOR && (
            <div className="flex flex-col gap-1">
              <label htmlFor="staff-category" className={`font-semibold ${STRONG_TEXT_CLASS}`}>
                Chuyên mục hàng đợi (tùy chọn)
              </label>
              <select
                id="staff-category"
                value={assignedCategory}
                onChange={(e) => setAssignedCategory(e.target.value)}
                disabled={isSubmitting}
                className="ulc-select py-2.5 text-xs"
              >
                <option value="">Tất cả chuyên mục</option>
                {MODERATOR_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1.5 text-xs">
          <span className={`font-semibold ${STRONG_TEXT_CLASS}`}>
            Phạm vi Khoa phụ trách {role === SYSTEM_ROLE.DEPARTMENT_ADMIN ? '*' : '(để trống = toàn trường)'}
          </span>
          <div className="grid max-h-36 grid-cols-1 gap-1.5 overflow-y-auto rounded-ulc-md border border-ulc-border bg-ulc-muted/50 p-2.5 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/50 sm:grid-cols-2">
            {departments.map((dept) => {
              const id = String(dept.departmentId || dept.id)
              return (
                <label key={id} className={`flex cursor-pointer items-center gap-2 ${STRONG_TEXT_CLASS}`}>
                  <input
                    type="checkbox"
                    checked={departmentIds.includes(id)}
                    onChange={() => toggleDept(id)}
                    disabled={isSubmitting}
                  />
                  <span className="truncate">{dept.name}</span>
                </label>
              )
            })}
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-ulc-sm border border-ulc-danger/40 bg-ulc-danger-bg px-3 py-2 text-xs font-medium text-ulc-danger dark:border-ulc-dark-danger/40 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 border-t border-ulc-border pt-3 dark:border-ulc-dark-border">
          <button type="button" onClick={onCancel} disabled={isSubmitting} className="ulc-btn-secondary py-2 text-xs">
            Hủy
          </button>
          <button type="submit" disabled={isSubmitting} className="ulc-btn-primary py-2 text-xs">
            {isSubmitting ? 'Đang tạo...' : 'Tạo tài khoản'}
          </button>
        </div>
      </form>
    </div>
  )
}

// Hộp thoại nhập lý do — bắt buộc hay không theo từng thao tác
function ReasonDialog({
  title,
  subject,
  hint,
  confirmLabel,
  danger,
  reasonRequired,
  isSubmitting,
  error,
  onCancel,
  onConfirm,
}) {
  const [reason, setReason] = useState('')
  const trimmed = reason.trim()

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape' && !isSubmitting) onCancel()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isSubmitting, onCancel])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="reason-dialog-title">
      <div
        className="absolute inset-0 bg-[rgba(5,9,18,0.48)] dark:bg-[rgba(5,9,18,0.72)]"
        onClick={isSubmitting ? undefined : onCancel}
      />
      <div className="ulc-card relative z-10 flex max-h-[90vh] w-full max-w-md flex-col gap-4 overflow-y-auto p-6">
        <div className="flex items-start justify-between gap-3">
          <h2 id="reason-dialog-title" className={`text-lg font-semibold ${STRONG_TEXT_CLASS}`}>
            {title}
          </h2>
          <button
            type="button"
            className={`-mr-2 -mt-1 rounded-ulc-control px-2 text-xl leading-none ${MUTED_TEXT_CLASS} hover:text-ulc-text disabled:opacity-50 dark:hover:text-ulc-dark-text`}
            onClick={onCancel}
            disabled={isSubmitting}
            aria-label="Đóng"
          >
            ×
          </button>
        </div>
        <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
          <strong className={STRONG_TEXT_CLASS}>{subject}</strong>
          {hint ? <><br />{hint}</> : null}
        </p>
        <label htmlFor="reason-text" className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>
          {reasonRequired ? 'Lý do (bắt buộc)' : 'Lý do (không bắt buộc)'}
        </label>
        <textarea
          id="reason-text"
          rows={4}
          maxLength={MAX_REASON_LENGTH}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Lý do được lưu vào nhật ký quản trị."
          className="ulc-input resize-y disabled:opacity-60"
          disabled={isSubmitting}
        />
        <span className={`-mt-2 self-end text-xs tabular-nums ${MUTED_TEXT_CLASS}`}>
          {reason.length}/{MAX_REASON_LENGTH}
        </span>
        <InlineError error={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className="ulc-btn-secondary" onClick={onCancel} disabled={isSubmitting}>
            Hủy
          </button>
          <button
            type="button"
            className={danger ? DANGER_BUTTON_CLASS : 'ulc-btn-primary'}
            onClick={() => onConfirm(trimmed)}
            disabled={isSubmitting || (reasonRequired && !trimmed)}
          >
            {isSubmitting ? 'Đang xử lý...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

// 401 ở bất kỳ đâu (dialog, form phân công, ô tìm tài khoản) → cùng một link đăng nhập lại kèm ?redirect
function LoginAgainLink({ className = 'ulc-btn-secondary' }) {
  return (
    <Link to={buildLoginPath('/admin/accounts')} className={className}>
      Đăng nhập lại
    </Link>
  )
}

function InlineError({ error }) {
  if (!error) return null
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-red-600 dark:text-red-400">
      <span>{error.message}</span>
      {error.status === 401 && <LoginAgainLink className="font-semibold underline" />}
    </div>
  )
}

function toUiError(error, fallback) {
  return { message: error?.message || fallback, status: error?.status }
}

function ListSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Đang tải dữ liệu">
      {[0, 1, 2, 3].map((key) => (
        <div key={key} className="ulc-card h-16 animate-pulse bg-ulc-muted dark:bg-ulc-dark-muted" />
      ))}
    </div>
  )
}

function ErrorCard({ error, onRetry }) {
  return (
    <div role="alert" className="ulc-card flex flex-col items-start gap-3 p-6">
      <p className="text-sm text-red-600 dark:text-red-400">{error?.message || 'Không thể tải dữ liệu.'}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="ulc-btn-primary" onClick={onRetry}>
          Thử lại
        </button>
        {error?.status === 401 && <LoginAgainLink />}
      </div>
    </div>
  )
}

function ForbiddenCard() {
  return (
    <div role="alert" className="ulc-card mx-auto flex w-full max-w-xl flex-col items-start gap-3 p-6">
      <h1 className={`text-xl font-bold ${STRONG_TEXT_CLASS}`}>Không có quyền truy cập</h1>
      <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
        Chỉ Admin trường mới được khóa/mở khóa tài khoản và phân công phạm vi quản trị.
      </p>
      <Link to="/rooms" className="ulc-btn-secondary">
        Về trang phòng học
      </Link>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Tab 1: Tài khoản (GET /api/admin/users có phân trang)
// ---------------------------------------------------------------------------

function AccountsTab({ currentEmail, reloadKey, onAction, onForbidden }) {
  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState('')
  const [role, setRole] = useState('')
  const [page, setPage] = useState(1)
  const [retryKey, setRetryKey] = useState(0)
  const [response, setResponse] = useState({ key: null, data: null, error: null })
  const q = useDebouncedValue(keyword)
  const requestKey = JSON.stringify([q, status, role, page, reloadKey, retryKey])

  useEffect(() => {
    let isCancelled = false
    fetchAdminUsers({ q, status, role, page })
      .then((data) => {
        if (isCancelled) return
        const lastPage = Math.max(1, Math.ceil((data.total || 0) / (data.limit || PAGE_LIMIT)))
        // Trang hiện tại rỗng (vd. vừa khóa/lọc làm giảm tổng) → lùi về trang cuối còn dữ liệu
        if (data.items.length === 0 && page > lastPage) {
          setPage(lastPage)
          return
        }
        setResponse({ key: requestKey, data, error: null })
      })
      .catch((error) => {
        if (isCancelled) return
        if (error?.status === 403) onForbidden()
        setResponse({ key: requestKey, data: null, error })
      })
    return () => {
      isCancelled = true
    }
  }, [requestKey, q, status, role, page, onForbidden])

  const loadState = response.key !== requestKey ? 'loading' : response.error ? 'error' : 'ready'
  const loadError = response.error
  const result = response.data || { items: [], total: 0, page: 1, limit: PAGE_LIMIT }

  const totalPages = Math.max(1, Math.ceil(result.total / (result.limit || PAGE_LIMIT)))

  function changeFilter(setter) {
    return (event) => {
      setter(event.target.value)
      setPage(1)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 md:grid-cols-[2fr_1fr_1fr]">
        <input
          type="search"
          className="ulc-input"
          placeholder="Tìm theo họ tên, email hoặc MSSV..."
          value={keyword}
          onChange={changeFilter(setKeyword)}
          aria-label="Tìm tài khoản"
        />
        <select className="ulc-input" value={status} onChange={changeFilter(setStatus)} aria-label="Lọc theo trạng thái">
          <option value="">Tất cả trạng thái</option>
          {Object.values(ACCOUNT_STATUS).map((value) => (
            <option key={value} value={value}>
              {ACCOUNT_STATUS_LABELS[value]}
            </option>
          ))}
        </select>
        <select className="ulc-input" value={role} onChange={changeFilter(setRole)} aria-label="Lọc theo vai trò">
          <option value="">Tất cả vai trò</option>
          {Object.values(SYSTEM_ROLE).map((value) => (
            <option key={value} value={value}>
              {SYSTEM_ROLE_LABELS[value]}
            </option>
          ))}
        </select>
      </div>

      {loadState === 'loading' && <ListSkeleton />}
      {loadState === 'error' && <ErrorCard error={loadError} onRetry={() => setRetryKey((key) => key + 1)} />}

      {loadState === 'ready' && (
        <>
          <p className={`text-sm ${MUTED_TEXT_CLASS}`}>Tìm thấy {result.total} tài khoản</p>
          {result.items.length === 0 ? (
            <div className={`ulc-card p-6 text-sm ${MUTED_TEXT_CLASS}`}>Không có tài khoản nào phù hợp với bộ lọc.</div>
          ) : (
            <ul className="flex flex-col gap-3">
              {result.items.map((user) => {
                const isSelf = currentEmail && user.email?.toLowerCase() === currentEmail
                const schoolAdmin = isSchoolAdmin(user)
                const isPending = user.status === ACCOUNT_STATUS.PENDING
                const canChange = !isSelf && !schoolAdmin && !isPending
                let note = ''
                if (isSelf) note = 'Tài khoản của bạn'
                else if (schoolAdmin) note = 'Không thể khóa Admin trường'
                else if (isPending) note = 'Chờ người dùng xác thực OTP'

                return (
                  <li key={user.userId} className="ulc-card flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`font-semibold ${STRONG_TEXT_CLASS}`}>{user.fullName}</span>
                        <StatusBadge status={user.status} />
                      </div>
                      <span className={`break-all text-sm ${MUTED_TEXT_CLASS}`}>
                        {user.email}
                        {user.studentCode ? ` · MSSV ${user.studentCode}` : ''}
                        {user.departmentName ? ` · ${user.departmentName}` : ''}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {(user.roles || []).map((item) => (
                          <RoleBadge key={item.assignmentId || item.role} assignment={item} />
                        ))}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap gap-2">
                      {!canChange && <span className={`text-xs ${MUTED_TEXT_CLASS}`}>{note}</span>}
                      {canChange && user.status === ACCOUNT_STATUS.ACTIVE && (
                        <>
                          <button type="button" className={SMALL_BUTTON_CLASS} onClick={() => onAction('suspend', user)}>
                            Khóa tạm thời
                          </button>
                          <button type="button" className={SMALL_DANGER_BUTTON_CLASS} onClick={() => onAction('disable', user)}>
                            Vô hiệu hóa
                          </button>
                        </>
                      )}
                      {canChange && user.status !== ACCOUNT_STATUS.ACTIVE && (
                        <button
                          type="button"
                          className="ulc-btn-primary !px-3 !py-1.5 !text-xs"
                          onClick={() => onAction('unlock', user)}
                        >
                          Mở khóa
                        </button>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}

          {totalPages > 1 && (
            <nav className="flex items-center justify-between gap-3" aria-label="Phân trang">
              <button type="button" className={SMALL_BUTTON_CLASS} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Trang trước
              </button>
              <span className={`text-sm ${MUTED_TEXT_CLASS}`}>
                Trang {result.page}/{totalPages}
              </span>
              <button
                type="button"
                className={SMALL_BUTTON_CLASS}
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Trang sau
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Tab 2: Phân công phạm vi (PUT /roles thay thế cả bộ phạm vi của một vai trò)
// ---------------------------------------------------------------------------

function UserPicker({ selectedUser, onSelect, disabled }) {
  const [keyword, setKeyword] = useState('')
  const [response, setResponse] = useState({ q: '', items: [], error: null })
  const q = useDebouncedValue(keyword)

  useEffect(() => {
    if (!q.trim()) return undefined
    let isCancelled = false
    // Chỉ tài khoản Active mới được phân công (USER_NOT_ACTIVE)
    fetchAdminUsers({ q, status: ACCOUNT_STATUS.ACTIVE, limit: 10 })
      .then((data) => {
        if (!isCancelled) setResponse({ q, items: data.items, error: null })
      })
      .catch((searchError) => {
        if (!isCancelled) setResponse({ q, items: [], error: toUiError(searchError, 'Không tìm được tài khoản.') })
      })
    return () => {
      isCancelled = true
    }
  }, [q])

  const isCurrent = Boolean(q.trim()) && response.q === q
  const isSearching = Boolean(q.trim()) && !isCurrent
  const results = isCurrent ? response.items : []
  const error = isCurrent ? response.error : null

  if (selectedUser) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-ulc-control border border-ulc-border px-3 py-2 dark:border-ulc-dark-border">
        <span className={`text-sm ${STRONG_TEXT_CLASS}`}>
          <strong>{selectedUser.fullName}</strong> — {selectedUser.email}
        </span>
        <button type="button" className={SMALL_BUTTON_CLASS} onClick={() => onSelect(null)} disabled={disabled}>
          Đổi tài khoản
        </button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        type="search"
        className="ulc-input"
        placeholder="Tìm tài khoản đang hoạt động theo tên, email, MSSV..."
        value={keyword}
        onChange={(event) => setKeyword(event.target.value)}
        aria-label="Tìm tài khoản để phân công"
      />
      {isSearching && <span className={`text-xs ${MUTED_TEXT_CLASS}`}>Đang tìm...</span>}
      <InlineError error={error} />
      {results.length > 0 && (
        <ul className="flex max-h-56 flex-col overflow-auto rounded-ulc-control border border-ulc-border dark:border-ulc-dark-border">
          {results.map((user) => (
            <li key={user.userId}>
              <button
                type="button"
                className={`w-full px-3 py-2 text-left text-sm hover:bg-ulc-muted dark:hover:bg-ulc-dark-muted ${STRONG_TEXT_CLASS}`}
                onClick={() => onSelect(user)}
              >
                {user.fullName} — <span className={MUTED_TEXT_CLASS}>{user.email}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim() && !isSearching && !error && results.length === 0 && (
        <span className={`text-xs ${MUTED_TEXT_CLASS}`}>Không có tài khoản đang hoạt động nào khớp.</span>
      )}
    </div>
  )
}

function currentScope(user, role) {
  const assignments = (user?.roles || []).filter((item) => item.role === role)
  return {
    departmentIds: assignments.map((item) => item.departmentId).filter(Boolean),
    assignedCategory: assignments.find((item) => item.assignedCategory)?.assignedCategory || '',
    exists: assignments.length > 0,
  }
}

// Bấm "Sửa phạm vi" ở danh sách -> form được dựng lại (key) với tài khoản và phạm vi hiện tại
function ScopeForm({ departments, departmentsError, onRetryDepartments, editTarget, onSaved }) {
  const initialRole = editTarget?.role || SYSTEM_ROLE.DEPARTMENT_ADMIN
  const initialScope = currentScope(editTarget?.user, initialRole)
  const [user, setUser] = useState(editTarget?.user || null)
  const [role, setRole] = useState(initialRole)
  const [departmentIds, setDepartmentIds] = useState(initialScope.departmentIds)
  const [assignedCategory, setAssignedCategory] = useState(initialScope.assignedCategory)
  const [reason, setReason] = useState('')
  const [error, setError] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const loadScope = useCallback((nextUser, nextRole) => {
    const scope = currentScope(nextUser, nextRole)
    setDepartmentIds(scope.departmentIds)
    setAssignedCategory(scope.assignedCategory)
  }, [])

  const isModerator = role === SYSTEM_ROLE.MODERATOR
  const existing = currentScope(user, role).exists

  function selectUser(nextUser) {
    setUser(nextUser)
    setError(null)
    loadScope(nextUser, role)
  }

  function selectRole(nextRole) {
    setRole(nextRole)
    setError(null)
    loadScope(user, nextRole)
  }

  function toggleDepartment(departmentId) {
    setError(null)
    setDepartmentIds((current) =>
      current.includes(departmentId) ? current.filter((id) => id !== departmentId) : [...current, departmentId],
    )
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!user) return setError({ message: 'Vui lòng chọn tài khoản.' })
    if (role === SYSTEM_ROLE.DEPARTMENT_ADMIN && departmentIds.length === 0) {
      return setError({ message: 'Admin khoa bắt buộc phải chọn ít nhất một khoa phụ trách.' })
    }
    setIsSubmitting(true)
    setError(null)
    try {
      const updated = await updateUserRoleScope({
        userId: user.userId,
        role,
        departmentIds,
        assignedCategory,
        reason,
      })
      onSaved(updated, `Đã cập nhật phạm vi ${SYSTEM_ROLE_LABELS[role]} cho ${user.email}.`)
      setUser(null)
      setDepartmentIds([])
      setAssignedCategory('')
      setReason('')
    } catch (submitError) {
      setError(toUiError(submitError, 'Không thể phân công. Vui lòng thử lại.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="ulc-card flex flex-col gap-4 p-5" noValidate>
      <div>
        <h2 className={`text-lg font-semibold ${STRONG_TEXT_CLASS}`}>Gán / cập nhật phạm vi</h2>
        <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
          Lưu sẽ <strong>thay thế toàn bộ</strong> phạm vi của vai trò đã chọn cho tài khoản này. Các vai trò khác giữ nguyên.
        </p>
      </div>

      {/* Khóa toàn bộ ô nhập trong lúc đang lưu để không sửa dữ liệu giữa chừng */}
      <fieldset disabled={isSubmitting} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0 disabled:opacity-70">
        <div className="flex flex-col gap-1.5">
          <span className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>Tài khoản</span>
          <UserPicker selectedUser={user} onSelect={selectUser} disabled={isSubmitting} />
        </div>

        <label className="flex flex-col gap-1.5">
          <span className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>Vai trò</span>
          <select className="ulc-input" value={role} onChange={(event) => selectRole(event.target.value)}>
            {ASSIGNABLE_ROLES.map((value) => (
              <option key={value} value={value}>
                {SYSTEM_ROLE_LABELS[value]}
              </option>
            ))}
          </select>
        </label>

        <fieldset className="flex flex-col gap-2">
          <legend className={`mb-1 text-sm font-semibold ${STRONG_TEXT_CLASS}`}>
            Khoa phụ trách {isModerator ? '(bỏ trống = hàng đợi chung toàn trường)' : '(chọn ít nhất 1)'}
          </legend>
          {departmentsError ? (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-red-600 dark:text-red-400">
              <span>{departmentsError.message}</span>
              {departmentsError.status === 401 ? (
                <LoginAgainLink className="font-semibold underline" />
              ) : (
                <button type="button" className={SMALL_BUTTON_CLASS} onClick={onRetryDepartments}>
                  Thử lại
                </button>
              )}
            </div>
          ) : departments.length === 0 ? (
            <span className={`text-sm ${MUTED_TEXT_CLASS}`}>Đang tải danh sách khoa...</span>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {departments.map((item) => (
                <label key={item.departmentId} className={`flex items-center gap-2 text-sm ${STRONG_TEXT_CLASS}`}>
                  <input
                    type="checkbox"
                    checked={departmentIds.includes(item.departmentId)}
                    onChange={() => toggleDepartment(item.departmentId)}
                  />
                  {item.name}
                </label>
              ))}
            </div>
          )}
      </fieldset>

      {isModerator && (
        <label className="flex flex-col gap-1.5">
          <span className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>Loại báo cáo phụ trách (không bắt buộc)</span>
          <select className="ulc-input" value={assignedCategory} onChange={(event) => setAssignedCategory(event.target.value)}>
            <option value="">Tất cả loại báo cáo</option>
            {MODERATOR_CATEGORIES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="flex flex-col gap-1.5">
        <span className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>Lý do (không bắt buộc)</span>
        <textarea
          rows={2}
          maxLength={MAX_REASON_LENGTH}
          className="ulc-input resize-y"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Ví dụ: Phân công kiêm nhiệm quản trị Khoa Toán - Tin học."
        />
      </label>

      </fieldset>

      <InlineError error={error} />

      <div className="flex justify-end">
        <button type="submit" className="ulc-btn-primary" disabled={isSubmitting}>
          {isSubmitting ? 'Đang lưu...' : existing ? 'Cập nhật phạm vi' : 'Phân công'}
        </button>
      </div>
    </form>
  )
}

function ScopesTab({ departments, departmentsError, onRetryDepartments, reloadKey, onEdit, onRevoke, onSaved, editTarget, onForbidden }) {
  const [retryKey, setRetryKey] = useState(0)
  const [response, setResponse] = useState({ key: null, staff: [], error: null })
  const requestKey = `${reloadKey}-${retryKey}`

  useEffect(() => {
    let isCancelled = false
    Promise.all(ASSIGNABLE_ROLES.map((role) => fetchAdminUsers({ role, limit: MAX_PAGE_LIMIT })))
      .then((results) => {
        if (isCancelled) return
        const byId = new Map()
        results.forEach((result) => result.items.forEach((user) => byId.set(user.userId, user)))
        setResponse({ key: requestKey, staff: Array.from(byId.values()), error: null })
      })
      .catch((error) => {
        if (isCancelled) return
        if (error?.status === 403) onForbidden()
        setResponse({ key: requestKey, staff: [], error })
      })
    return () => {
      isCancelled = true
    }
  }, [requestKey, onForbidden])

  const loadState = response.key !== requestKey ? 'loading' : response.error ? 'error' : 'ready'
  const loadError = response.error
  const staff = response.staff

  const rows = useMemo(
    () => staff.flatMap((user) => staffRoles(user).map((assignment) => ({ user, assignment }))),
    [staff],
  )

  return (
    <div className="flex flex-col gap-4">
      <ScopeForm
        key={editTarget?.at || `new-${reloadKey}`}
        departments={departments}
        departmentsError={departmentsError}
        onRetryDepartments={onRetryDepartments}
        editTarget={editTarget}
        onSaved={onSaved}
      />

      <h2 className={`text-lg font-semibold ${STRONG_TEXT_CLASS}`}>Phân công hiện tại</h2>
      {loadState === 'loading' && <ListSkeleton />}
      {loadState === 'error' && <ErrorCard error={loadError} onRetry={() => setRetryKey((key) => key + 1)} />}
      {loadState === 'ready' &&
        (rows.length === 0 ? (
          <div className={`ulc-card p-6 text-sm ${MUTED_TEXT_CLASS}`}>Chưa có Admin khoa hay Người kiểm duyệt nào.</div>
        ) : (
          <ul className="flex flex-col gap-3">
            {rows.map(({ user, assignment }) => (
              <li
                key={assignment.assignmentId}
                className="ulc-card flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`font-semibold ${STRONG_TEXT_CLASS}`}>{user.fullName}</span>
                    <StatusBadge status={user.status} />
                  </div>
                  <span className={`break-all text-sm ${MUTED_TEXT_CLASS}`}>{user.email}</span>
                  <div>
                    <RoleBadge assignment={assignment} />
                  </div>
                  <span className={`text-xs ${MUTED_TEXT_CLASS}`}>Gán ngày {formatDate(assignment.createdAt)}</span>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {user.status === ACCOUNT_STATUS.ACTIVE && (
                    <button type="button" className={SMALL_BUTTON_CLASS} onClick={() => onEdit(user, assignment.role)}>
                      Sửa phạm vi
                    </button>
                  )}
                  <button type="button" className={SMALL_DANGER_BUTTON_CLASS} onClick={() => onRevoke(user, assignment)}>
                    Thu hồi
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Trang chính
// ---------------------------------------------------------------------------

export default function AccountManagementPage() {
  const [session] = useState(getAuthSession)
  const [activeTab, setActiveTab] = useState('accounts')
  const [departmentsRetry, setDepartmentsRetry] = useState(0)
  const [departmentsResponse, setDepartmentsResponse] = useState({ key: null, items: [], error: null })
  const [reloadKey, setReloadKey] = useState(0)
  const [isForbidden, setIsForbidden] = useState(false)
  const [dialog, setDialog] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [actionError, setActionError] = useState(null)
  const [notice, setNotice] = useState('')
  const [editTarget, setEditTarget] = useState(null)
  const [showCreateStaff, setShowCreateStaff] = useState(false)

  const currentRole = session?.user?.role
  const currentEmail = session?.user?.email?.toLowerCase()
  const markForbidden = useCallback(() => setIsForbidden(true), [])

  // Chỉ Admin trường mới cần (và được phép) tải danh sách khoa cho form phân công
  const canManage = Boolean(session) && currentRole === SYSTEM_ROLE.SCHOOL_ADMIN
  useEffect(() => {
    if (!canManage) return undefined
    let isCancelled = false
    fetchDepartments()
      .then((items) => {
        if (!isCancelled) setDepartmentsResponse({ key: departmentsRetry, items, error: null })
      })
      .catch((error) => {
        if (isCancelled) return
        if (error?.status === 403) markForbidden()
        setDepartmentsResponse({
          key: departmentsRetry,
          items: [],
          error: toUiError(error, 'Không tải được danh sách khoa.'),
        })
      })
    return () => {
      isCancelled = true
    }
  }, [canManage, departmentsRetry, markForbidden])
  const departments = departmentsResponse.key === departmentsRetry ? departmentsResponse.items : []
  const departmentsError = departmentsResponse.key === departmentsRetry ? departmentsResponse.error : null

  function refresh() {
    setReloadKey((key) => key + 1)
  }

  async function runDialogAction(reason) {
    setIsSubmitting(true)
    setActionError(null)
    try {
      if (dialog.kind === 'status') {
        const { action, user } = dialog
        await updateUserStatus({ userId: user.userId, status: action.status, reason })
        setNotice(`Đã ${action.label.toLowerCase()} tài khoản ${user.email}.`)
      } else {
        const { user, assignment } = dialog
        await revokeUserRole({ userId: user.userId, assignmentId: assignment.assignmentId, reason })
        setNotice(`Đã thu hồi quyền ${SYSTEM_ROLE_LABELS[assignment.role]} của ${user.email}.`)
      }
      setDialog(null)
      refresh()
    } catch (error) {
      setActionError(toUiError(error, 'Có lỗi xảy ra, vui lòng thử lại.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  const closeDialog = useCallback(() => setDialog(null), [])

  function handleScopeSaved(_updatedUser, message) {
    setNotice(message)
    setEditTarget(null)
    refresh()
  }

  if (!session) {
    return (
      <div className="ulc-card mx-auto flex w-full max-w-xl flex-col items-start gap-3 p-6">
        <h1 className={`text-xl font-bold ${STRONG_TEXT_CLASS}`}>Quản lý tài khoản</h1>
        <p className={`text-sm ${MUTED_TEXT_CLASS}`}>Bạn cần đăng nhập bằng tài khoản Admin trường.</p>
        <Link to={buildLoginPath('/admin/accounts')} className="ulc-btn-primary">
          Đăng nhập
        </Link>
      </div>
    )
  }

  // Chặn ở giao diện; server vẫn kiểm tra quyền và trả 403 (NFR-SEC-02)
  if (currentRole !== SYSTEM_ROLE.SCHOOL_ADMIN || isForbidden) return <ForbiddenCard />

  let dialogProps = null
  if (dialog?.kind === 'status') {
    dialogProps = {
      title: dialog.action.title,
      subject: `${dialog.user.fullName} (${dialog.user.email})`,
      hint: dialog.action.hint,
      confirmLabel: dialog.action.label,
      danger: dialog.action.danger,
      reasonRequired: dialog.action.reasonRequired,
    }
  } else if (dialog?.kind === 'revoke') {
    dialogProps = {
      title: 'Thu hồi phân công',
      subject: `${SYSTEM_ROLE_LABELS[dialog.assignment.role]} — ${dialog.user.email}`,
      hint: `Phạm vi: ${dialog.assignment.departmentName || 'Toàn trường'}`,
      confirmLabel: 'Thu hồi',
      danger: true,
      reasonRequired: false,
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-ulc-primary dark:text-ulc-dark-accent">
            Quản trị / Tài khoản
          </p>
          <h1 className={`text-3xl font-bold leading-tight ${STRONG_TEXT_CLASS}`}>Quản lý tài khoản</h1>
          <p className={`mt-1 text-sm ${MUTED_TEXT_CLASS}`}>
            Khóa/mở khóa tài khoản vi phạm và phân công Admin khoa, Người kiểm duyệt.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="ulc-btn-primary text-xs" onClick={() => setShowCreateStaff(true)}>
            + Tạo tài khoản quản trị
          </button>
          <button type="button" className="ulc-btn-secondary text-xs" onClick={refresh}>
            Tải lại
          </button>
        </div>
      </header>

      {notice && (
        <div role="status" className="ulc-card flex items-center justify-between gap-3 border-emerald-500 px-4 py-3 text-sm dark:border-emerald-400">
          <span className={STRONG_TEXT_CLASS}>{notice}</span>
          <button type="button" className={MUTED_TEXT_CLASS} onClick={() => setNotice('')} aria-label="Đóng thông báo">
            ×
          </button>
        </div>
      )}

      <div role="tablist" aria-label="Quản lý tài khoản" className="flex gap-2 border-b border-ulc-border dark:border-ulc-dark-border">
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold transition-colors ${
                isActive
                  ? 'border-ulc-primary text-ulc-primary dark:border-ulc-dark-accent dark:text-ulc-dark-accent'
                  : `border-transparent ${MUTED_TEXT_CLASS} hover:text-ulc-text dark:hover:text-ulc-dark-text`
              }`}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      {activeTab === 'accounts' ? (
        <AccountsTab
          currentEmail={currentEmail}
          reloadKey={reloadKey}
          onForbidden={markForbidden}
          onAction={(actionKey, user) => {
            setActionError(null)
            setDialog({ kind: 'status', action: STATUS_ACTIONS[actionKey], user })
          }}
        />
      ) : (
        <ScopesTab
          departments={departments}
          departmentsError={departmentsError}
          onRetryDepartments={() => setDepartmentsRetry((key) => key + 1)}
          reloadKey={reloadKey}
          editTarget={editTarget}
          onForbidden={markForbidden}
          onSaved={handleScopeSaved}
          onEdit={(user, role) => setEditTarget({ user, role, at: Date.now() })}
          onRevoke={(user, assignment) => {
            setActionError(null)
            setDialog({ kind: 'revoke', user, assignment })
          }}
        />
      )}

      {showCreateStaff && (
        <CreateStaffDialog
          departments={departments}
          onCancel={() => setShowCreateStaff(false)}
          onCreated={(_created, message) => {
            setShowCreateStaff(false)
            setNotice(message)
            refresh()
          }}
        />
      )}

      {dialogProps && (
        <ReasonDialog
          key={dialog.kind + dialog.user.userId + (dialog.assignment?.assignmentId || '')}
          {...dialogProps}
          isSubmitting={isSubmitting}
          error={actionError}
          onCancel={closeDialog}
          onConfirm={runDialogAction}
        />
      )}
    </div>
  )
}
