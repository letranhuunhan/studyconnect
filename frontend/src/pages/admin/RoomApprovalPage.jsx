import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import useAuthSession from '../../hooks/useAuthSession'
import {
  approveAdminRoom,
  fetchAdminRooms,
  rejectAdminRoom,
} from '../../services/adminRoomApi'
import { buildLoginPath } from '../../services/authApi'
import {
  ROOM_PRIVACY,
  ROOM_STATUS,
  ROOM_TYPE_FILTER_OPTIONS,
} from '../../services/roomApi'

const ALL_VALUE = 'all'
// Giới hạn độ dài khớp backend/app/modules/admin_groups/schemas.py
const MAX_NOTE_LENGTH = 500
const MAX_REASON_LENGTH = 1000

const STATUS_OPTIONS = [
  { value: ROOM_STATUS.PENDING_APPROVAL, label: 'Chờ duyệt' },
  { value: ROOM_STATUS.ACTIVE, label: 'Đang hoạt động' },
  { value: 'Rejected', label: 'Đã từ chối' },
  { value: ROOM_STATUS.FULL, label: 'Đã đủ chỗ' },
  { value: 'Locked', label: 'Đã khóa' },
  { value: 'Archived', label: 'Đã lưu trữ' },
]

const BADGE_CLASS =
  'inline-flex rounded-ulc-badge bg-ulc-accent-soft px-2.5 py-1 text-xs font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
const DANGER_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-2 rounded-ulc-control bg-red-600 px-[18px] py-3 text-sm font-semibold leading-[19px] text-white transition-colors hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500/40 disabled:cursor-not-allowed disabled:opacity-60'
const MUTED_TEXT_CLASS = 'text-ulc-secondary dark:text-ulc-dark-secondary'
const STRONG_TEXT_CLASS = 'text-ulc-text dark:text-ulc-dark-text'

function normalizeText(value) {
  return (value || '')
    .toString()
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function getStatusLabel(status) {
  return STATUS_OPTIONS.find((option) => option.value === status)?.label || status
}

function getPrivacyLabel(privacy) {
  return privacy === ROOM_PRIVACY.PRIVATE ? 'Riêng tư' : 'Công khai'
}

function formatDate(value) {
  if (!value) return 'Chưa cập nhật'
  return new Date(value).toLocaleDateString('vi-VN')
}

function collectOptions(rooms, valueKey, labelKey) {
  const options = new Map()
  rooms.forEach((room) => {
    if (room[valueKey]) options.set(room[valueKey], room[labelKey] || room[valueKey])
  })
  return Array.from(options, ([value, label]) => ({ value, label }))
}

function InfoItem({ label, value }) {
  return (
    <div className="min-w-0">
      <dt className={`text-xs font-semibold ${MUTED_TEXT_CLASS}`}>{label}</dt>
      <dd className={`break-words text-sm ${STRONG_TEXT_CLASS}`}>{value}</dd>
    </div>
  )
}

function RoomCard({ room, onApprove, onReject }) {
  const isPending = room.status === ROOM_STATUS.PENDING_APPROVAL

  return (
    <article className="ulc-card flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className={`break-words text-lg font-semibold leading-6 ${STRONG_TEXT_CLASS}`}>
            {room.name}
          </h2>
          <p className={`mt-1 text-sm ${MUTED_TEXT_CLASS}`}>
            {room.subjectName} · {room.groupType}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className={BADGE_CLASS}>{getStatusLabel(room.status)}</span>
          <span className={BADGE_CLASS}>{getPrivacyLabel(room.privacy)}</span>
        </div>
      </div>

      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <InfoItem label="Khoa" value={room.departmentName || 'Chưa gán khoa'} />
        <InfoItem label="Ngành" value={room.major || 'Chưa cập nhật'} />
        <InfoItem label="Sĩ số tối đa" value={`${room.maxMembers} người`} />
        <InfoItem
          label="Người tạo"
          value={`${room.creatorName || 'Chưa rõ'}${room.creatorEmail ? ` (${room.creatorEmail})` : ''}`}
        />
        <InfoItem label="Ngày gửi" value={formatDate(room.createdAt)} />
        <InfoItem
          label="Duyệt thành viên"
          value={room.requireApproval ? 'Có' : 'Không'}
        />
      </dl>

      <div className="flex flex-col gap-1.5 text-sm">
        <p className={STRONG_TEXT_CLASS}>
          <span className="font-semibold">Mục đích: </span>
          {room.purpose}
        </p>
        {room.description && (
          <p className={`break-words ${MUTED_TEXT_CLASS}`}>{room.description}</p>
        )}
        {room.rejectionReason && (
          <p className="text-red-600 dark:text-red-400">
            <span className="font-semibold">Lý do từ chối: </span>
            {room.rejectionReason}
          </p>
        )}
      </div>

      {isPending && (
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={DANGER_BUTTON_CLASS} onClick={() => onReject(room)}>
            Từ chối
          </button>
          <button type="button" className="ulc-btn-primary" onClick={() => onApprove(room)}>
            Duyệt
          </button>
        </div>
      )}
    </article>
  )
}

function DecisionDialog({ dialog, isSubmitting, errorMessage, onCancel, onConfirm }) {
  const [text, setText] = useState('')
  const isReject = dialog.type === 'reject'
  const trimmedText = text.trim()
  // [FR-GROUP-04] Từ chối bắt buộc nhập lý do; duyệt thì ghi chú không bắt buộc
  const canSubmit = !isSubmitting && (!isReject || trimmedText.length > 0)

  let confirmLabel = 'Xác nhận duyệt'
  if (isSubmitting) confirmLabel = 'Đang xử lý...'
  else if (isReject) confirmLabel = 'Xác nhận từ chối'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="decision-dialog-title"
    >
      <div
        className="absolute inset-0 bg-[rgba(5,9,18,0.48)] dark:bg-[rgba(5,9,18,0.72)]"
        onClick={isSubmitting ? undefined : onCancel}
      />
      <div className="ulc-card relative z-10 flex w-full max-w-md flex-col gap-4 p-6">
        <h2 id="decision-dialog-title" className={`text-lg font-semibold ${STRONG_TEXT_CLASS}`}>
          {isReject ? 'Từ chối phòng học' : 'Duyệt phòng học'}
        </h2>
        <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
          Phòng: <strong className={STRONG_TEXT_CLASS}>{dialog.room.name}</strong>
        </p>

        <label htmlFor="decision-text" className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>
          {isReject ? 'Lý do từ chối (bắt buộc)' : 'Ghi chú (không bắt buộc)'}
        </label>
        <textarea
          id="decision-text"
          rows={4}
          maxLength={isReject ? MAX_REASON_LENGTH : MAX_NOTE_LENGTH}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={
            isReject
              ? 'Ví dụ: Mô tả phòng chưa rõ mục đích học tập.'
              : 'Ghi chú gửi kèm quyết định duyệt'
          }
          className="ulc-input resize-y"
        />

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
            className={isReject ? DANGER_BUTTON_CLASS : 'ulc-btn-primary'}
            onClick={() => onConfirm(trimmedText)}
            disabled={!canSubmit}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

function RoomListSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Đang tải danh sách phòng">
      {[0, 1, 2].map((key) => (
        <div key={key} className="ulc-card h-40 animate-pulse bg-ulc-muted dark:bg-ulc-dark-muted" />
      ))}
    </div>
  )
}

const APPROVAL_ROLES = ['SchoolAdmin', 'DepartmentAdmin']

export default function RoomApprovalPage() {
  const location = useLocation()
  const session = useAuthSession()
  const role = session?.user?.role || ''
  const hasRoleAccess = APPROVAL_ROLES.includes(role)
  const loginPath = buildLoginPath(`${location.pathname}${location.search}`)
  const [statusFilter, setStatusFilter] = useState(ROOM_STATUS.PENDING_APPROVAL)
  const [rooms, setRooms] = useState([])
  const [loadState, setLoadState] = useState('loading')
  const [loadError, setLoadError] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [filters, setFilters] = useState({
    keyword: '',
    department: ALL_VALUE,
    major: ALL_VALUE,
    privacy: ALL_VALUE,
  })
  const [dialog, setDialog] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!session || !hasRoleAccess) return undefined
    let isCancelled = false

    fetchAdminRooms({ status: statusFilter })
      .then((items) => {
        if (isCancelled) return
        setRooms(items)
        setLoadError(null)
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
  }, [session, hasRoleAccess, statusFilter, reloadKey])

  const departmentOptions = useMemo(
    () => collectOptions(rooms, 'departmentId', 'departmentName'),
    [rooms],
  )
  const majorOptions = useMemo(
    () => collectOptions(rooms, 'major', 'major'),
    [rooms],
  )

  const visibleRooms = useMemo(() => {
    const keyword = normalizeText(filters.keyword)
    return rooms.filter((room) => {
      if (filters.department !== ALL_VALUE && room.departmentId !== filters.department) return false
      if (filters.major !== ALL_VALUE && room.major !== filters.major) return false
      if (filters.privacy !== ALL_VALUE && room.privacy !== filters.privacy) return false
      if (!keyword) return true
      return normalizeText(
        `${room.name} ${room.subjectName} ${room.creatorName} ${room.major}`,
      ).includes(keyword)
    })
  }, [rooms, filters])

  function updateFilter(name, value) {
    setFilters((current) => ({ ...current, [name]: value }))
  }

  function reload() {
    setLoadState('loading')
    setReloadKey((key) => key + 1)
  }

  function handleStatusChange(event) {
    setLoadState('loading')
    setFilters((current) => ({ ...current, department: ALL_VALUE, major: ALL_VALUE }))
    setStatusFilter(event.target.value)
  }

  function openDialog(type, room) {
    setActionError('')
    setDialog({ type, room })
  }

  async function submitDecision({ request, successMessage }) {
    const decidedRoomId = dialog.room.groupId
    setIsSubmitting(true)
    setActionError('')
    try {
      await request()
      setRooms((current) => current.filter((room) => room.groupId !== decidedRoomId))
      setNotice(successMessage)
      setDialog(null)
    } catch (error) {
      // [AC-10] Server chặn Admin khoa thao tác ngoài khoa được giao (403); hiển thị đúng thông báo
      setActionError(error?.message || 'Có lỗi xảy ra, vui lòng thử lại.')
    } finally {
      setIsSubmitting(false)
    }
  }

  function handleConfirm(text) {
    const { type, room } = dialog
    if (type === 'approve') {
      return submitDecision({
        request: () => approveAdminRoom({ groupId: room.groupId, note: text }),
        successMessage: `Đã duyệt phòng "${room.name}".`,
      })
    }
    return submitDecision({
      request: () => rejectAdminRoom({ groupId: room.groupId, reason: text }),
      successMessage: `Đã từ chối phòng "${room.name}".`,
    })
  }

  // [AC-02] Chưa đăng nhập thì không dùng được chức năng quản trị
  if (!session) {
    return (
      <div className="ulc-card mx-auto flex w-full max-w-xl flex-col items-start gap-3 p-6">
        <h1 className={`text-xl font-bold ${STRONG_TEXT_CLASS}`}>Duyệt phòng học</h1>
        <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
          Bạn cần đăng nhập bằng tài khoản quản trị để duyệt phòng.
        </p>
        <Link to={loginPath} className="ulc-btn-primary">
          Đăng nhập
        </Link>
      </div>
    )
  }

  const isGlobalForbidden =
    !hasRoleAccess ||
    (loadError?.status === 403 &&
      loadError?.errorCode !== 'DEPARTMENT_SCOPE_FORBIDDEN')

  if (isGlobalForbidden) {
    return (
      <div
        role="alert"
        className="ulc-card mx-auto flex w-full max-w-xl flex-col items-start gap-3 p-6"
      >
        <h1 className={`text-xl font-bold ${STRONG_TEXT_CLASS}`}>
          Không có quyền truy cập
        </h1>
        <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
          Trang Duyệt phòng học chỉ dành cho <strong>Admin trường</strong> và{' '}
          <strong>Admin khoa</strong> (AC-10).
        </p>
        <Link to="/rooms" className="ulc-btn-secondary">
          Về trang phòng học
        </Link>
      </div>
    )
  }

  function renderContent() {
    if (loadState === 'loading') return <RoomListSkeleton />

    if (loadState === 'error') {
      return (
        <div role="alert" className="ulc-card flex flex-col items-start gap-3 p-6">
          <p className="text-sm text-red-600 dark:text-red-400">
            {loadError?.message || 'Không thể tải danh sách phòng.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="ulc-btn-primary" onClick={reload}>
              Thử lại
            </button>
            {loadError?.status === 401 && (
              <Link to="/login" className="ulc-btn-secondary">
                Đăng nhập lại
              </Link>
            )}
          </div>
        </div>
      )
    }

    if (rooms.length === 0) {
      return (
        <div className="ulc-card p-6 text-sm">
          <p className={MUTED_TEXT_CLASS}>
            Hiện không có phòng nào ở trạng thái &quot;{getStatusLabel(statusFilter)}&quot;.
          </p>
        </div>
      )
    }

    if (visibleRooms.length === 0) {
      return (
        <div className="ulc-card p-6 text-sm">
          <p className={MUTED_TEXT_CLASS}>Không có phòng nào phù hợp với bộ lọc.</p>
        </div>
      )
    }

    return (
      <div className="flex flex-col gap-4">
        {visibleRooms.map((room) => (
          <RoomCard
            key={room.groupId}
            room={room}
            onApprove={(target) => openDialog('approve', target)}
            onReject={(target) => openDialog('reject', target)}
          />
        ))}
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-ulc-primary dark:text-ulc-dark-accent">
            Quản trị / Duyệt phòng
          </p>
          <h1 className={`text-3xl font-bold leading-tight ${STRONG_TEXT_CLASS}`}>Duyệt phòng học</h1>
        </div>
        <button type="button" className="ulc-btn-secondary" onClick={reload} disabled={loadState === 'loading'}>
          Tải lại
        </button>
      </header>

      {notice && (
        <div
          role="status"
          className="ulc-card flex items-center justify-between gap-3 border-emerald-500 px-4 py-3 text-sm dark:border-emerald-400"
        >
          <span className={STRONG_TEXT_CLASS}>{notice}</span>
          <button
            type="button"
            aria-label="Đóng thông báo"
            className={`text-lg leading-none ${MUTED_TEXT_CLASS}`}
            onClick={() => setNotice('')}
          >
            ×
          </button>
        </div>
      )}

      <section aria-label="Bộ lọc" className="flex flex-col gap-3">
        <input
          type="search"
          aria-label="Tìm theo tên phòng, môn học, người tạo"
          placeholder="Tìm theo tên phòng, môn học, người tạo..."
          value={filters.keyword}
          onChange={(event) => updateFilter('keyword', event.target.value)}
          className="ulc-input"
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <select aria-label="Trạng thái" value={statusFilter} onChange={handleStatusChange} className="ulc-select">
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Khoa"
            value={filters.department}
            onChange={(event) => updateFilter('department', event.target.value)}
            className="ulc-select"
          >
            <option value={ALL_VALUE}>Tất cả khoa</option>
            {departmentOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Ngành"
            value={filters.major}
            onChange={(event) => updateFilter('major', event.target.value)}
            className="ulc-select"
          >
            <option value={ALL_VALUE}>Tất cả ngành</option>
            {majorOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Loại phòng"
            value={filters.privacy}
            onChange={(event) => updateFilter('privacy', event.target.value)}
            className="ulc-select"
          >
            {ROOM_TYPE_FILTER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      {renderContent()}

      {dialog && (
        <DecisionDialog
          dialog={dialog}
          isSubmitting={isSubmitting}
          errorMessage={actionError}
          onCancel={() => setDialog(null)}
          onConfirm={handleConfirm}
        />
      )}
    </div>
  )
}