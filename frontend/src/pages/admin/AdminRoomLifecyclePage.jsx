import {
  AlertTriangle,
  Archive,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Info,
  Lock,
  LockOpen,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ADMIN_ROLE,
  ARCHIVED_RETENTION_DAYS,
  ARCHIVE_SOURCE,
  DEFAULT_MOCK_DEPARTMENT,
  LIFECYCLE_ROOM_STATUS,
  LIFECYCLE_STATUS_LABELS,
  MAX_REASON_LENGTH,
  MIN_REASON_LENGTH,
  MOCK_DEPARTMENTS,
  archiveAdminRoom,
  fetchLifecycleRooms,
  getArchiveRetentionInfo,
  lockAdminRoom,
  probeBackendAvailable,
  resetMockLifecycleRooms,
  restoreAdminRoom,
  unlockAdminRoom,
} from '../../services/adminRoomLifecycleApi'
import { USE_MOCK_API, getAuthSession } from '../../services/authApi'

const ALL_VALUE = 'all'

const TAB_IDS = {
  ALL: 'all',
  ARCHIVED: 'archived',
}

const MOCK_ROLE_OPTIONS = [
  { value: 'session', label: 'Theo phiên đăng nhập' },
  { value: ADMIN_ROLE.SCHOOL_ADMIN, label: 'Admin trường (SchoolAdmin)' },
  { value: ADMIN_ROLE.DEPARTMENT_ADMIN, label: 'Admin khoa (DepartmentAdmin)' },
  { value: ADMIN_ROLE.STUDENT, label: 'Sinh viên (bị chặn 403)' },
]

const STATUS_FILTER_OPTIONS = [
  { value: ALL_VALUE, label: 'Tất cả trạng thái' },
  { value: LIFECYCLE_ROOM_STATUS.ACTIVE, label: 'Đang hoạt động (Active)' },
  { value: LIFECYCLE_ROOM_STATUS.FULL, label: 'Đã đủ chỗ (Full)' },
  { value: LIFECYCLE_ROOM_STATUS.LOCKED, label: 'Đang khóa (Locked)' },
  { value: LIFECYCLE_ROOM_STATUS.ARCHIVED, label: 'Đã lưu trữ (Archived)' },
]

const STRONG_TEXT_CLASS = 'text-ulc-text dark:text-ulc-dark-text'
const MUTED_TEXT_CLASS = 'text-ulc-secondary dark:text-ulc-dark-secondary'

const STATUS_BADGE_CLASSES = {
  [LIFECYCLE_ROOM_STATUS.ACTIVE]:
    'bg-ulc-success-bg text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success',
  [LIFECYCLE_ROOM_STATUS.FULL]:
    'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent',
  [LIFECYCLE_ROOM_STATUS.LOCKED]:
    'bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning',
  [LIFECYCLE_ROOM_STATUS.ARCHIVED]:
    'bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger',
}

const DANGER_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-2 rounded-ulc-control bg-ulc-danger-solid px-4 py-2.5 text-sm font-semibold leading-[19px] text-white transition-colors hover:bg-ulc-danger focus:outline-none focus:ring-2 focus:ring-ulc-danger/40 disabled:cursor-not-allowed disabled:opacity-60'

const SMALL_OUTLINE_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-1.5 rounded-ulc-control border border-ulc-border bg-ulc-surface px-3 py-2 text-xs font-semibold leading-[17px] text-ulc-text transition-colors hover:bg-ulc-muted disabled:cursor-not-allowed disabled:opacity-60 dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-text dark:hover:bg-ulc-dark-muted'

const SMALL_WARNING_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-1.5 rounded-ulc-control border border-ulc-warning/30 bg-ulc-warning-bg px-3 py-2 text-xs font-semibold leading-[17px] text-ulc-warning transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 dark:border-ulc-dark-warning/30 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning'

const SMALL_DANGER_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-1.5 rounded-ulc-control border border-ulc-danger/30 bg-ulc-danger-bg px-3 py-2 text-xs font-semibold leading-[17px] text-ulc-danger transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 dark:border-ulc-dark-danger/30 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger'

const SMALL_SUCCESS_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-1.5 rounded-ulc-control bg-ulc-primary px-3 py-2 text-xs font-semibold leading-[17px] text-white transition-colors hover:bg-ulc-primary-hover disabled:cursor-not-allowed disabled:opacity-60'

function normalizeText(value) {
  return (value || '')
    .toString()
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function formatDate(value) {
  if (!value) return 'Chưa cập nhật'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Chưa cập nhật'
  return date.toLocaleDateString('vi-VN')
}

function formatDateTime(value) {
  if (!value) return 'Chưa cập nhật'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Chưa cập nhật'
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function resolveEffectiveActor(session, isMockMode, mockRoleOverride) {
  if (isMockMode && mockRoleOverride !== 'session') {
    if (mockRoleOverride === ADMIN_ROLE.SCHOOL_ADMIN) {
      return {
        isAuthenticated: true,
        role: ADMIN_ROLE.SCHOOL_ADMIN,
        fullName: 'Admin Trường (Giả lập)',
        email: 'school.admin@hcmus.edu.vn',
        departmentId: null,
        departmentName: 'Toàn trường',
        departmentCode: 'ALL',
        isSimulated: true,
      }
    }
    if (mockRoleOverride === ADMIN_ROLE.DEPARTMENT_ADMIN) {
      return {
        isAuthenticated: true,
        role: ADMIN_ROLE.DEPARTMENT_ADMIN,
        fullName: 'Admin Khoa CNTT (Giả lập)',
        email: 'cntt.admin@hcmus.edu.vn',
        departmentId: DEFAULT_MOCK_DEPARTMENT.departmentId,
        departmentName: DEFAULT_MOCK_DEPARTMENT.name,
        departmentCode: DEFAULT_MOCK_DEPARTMENT.code,
        isSimulated: true,
      }
    }
    return {
      isAuthenticated: true,
      role: ADMIN_ROLE.STUDENT,
      fullName: 'Sinh viên HCMUS (Giả lập)',
      email: '24120001@student.hcmus.edu.vn',
      departmentId: DEFAULT_MOCK_DEPARTMENT.departmentId,
      departmentName: DEFAULT_MOCK_DEPARTMENT.name,
      departmentCode: DEFAULT_MOCK_DEPARTMENT.code,
      isSimulated: true,
    }
  }

  if (!session) {
    return {
      isAuthenticated: false,
      role: null,
      fullName: '',
      email: '',
      departmentId: null,
      departmentName: '',
      departmentCode: '',
      isSimulated: false,
    }
  }

  const user = session.user || {}
  const facultyId = user.facultyId || user.faculty_id || user.departmentId || null
  const matchedMockDept = MOCK_DEPARTMENTS.find(
    (dept) => dept.departmentId === facultyId,
  )

  return {
    isAuthenticated: true,
    role: user.role || ADMIN_ROLE.STUDENT,
    fullName: user.fullName || user.full_name || 'Quản trị viên',
    email: user.email || '',
    departmentId: facultyId,
    departmentName:
      user.departmentName ||
      user.department_name ||
      matchedMockDept?.name ||
      '',
    departmentCode:
      user.departmentCode ||
      user.department_code ||
      matchedMockDept?.code ||
      '',
    isSimulated: false,
  }
}

function MockRoleToolbar({
  mockRoleOverride,
  fallbackReason,
  onRoleChange,
  onResetMockData,
}) {
  const modeHint =
    fallbackReason === 'BACKEND_T35_NOT_MOUNTED'
      ? 'Backend T-35 chưa mount — tự động chuyển sang dữ liệu mẫu (localStorage)'
      : fallbackReason === 'BACKEND_OFFLINE'
        ? 'Không kết nối được Backend — đang chạy dữ liệu mẫu (localStorage)'
        : 'Chế độ Mock đang bật — dữ liệu lưu tại localStorage'

  return (
    <section
      aria-label="Thanh giả lập kiểm thử chế độ Mock"
      className="ulc-card flex flex-col gap-3 border-dashed border-ulc-primary/40 bg-ulc-muted p-4 dark:border-ulc-dark-accent/40 dark:bg-ulc-dark-muted"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-accent-soft px-2.5 py-1 text-xs font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
            <Info className="h-3.5 w-3.5" />
            Chế độ Mock (T-36)
          </span>
          <span className={`text-xs ${MUTED_TEXT_CLASS}`}>{modeHint}</span>
        </div>
        <button
          type="button"
          onClick={onResetMockData}
          className={SMALL_OUTLINE_BUTTON_CLASS}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Đặt lại dữ liệu mẫu
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className={`text-xs font-semibold ${STRONG_TEXT_CLASS}`}>
          Giả lập vai trò:
        </span>
        <div
          role="group"
          aria-label="Chọn vai trò giả lập"
          className="flex flex-wrap gap-1.5"
        >
          {MOCK_ROLE_OPTIONS.map((option) => {
            const isSelected = mockRoleOverride === option.value
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onRoleChange(option.value)}
                className={[
                  'rounded-ulc-sm px-2.5 py-1.5 text-xs font-semibold transition-colors',
                  isSelected
                    ? 'bg-ulc-primary text-white dark:bg-ulc-dark-accent dark:text-ulc-dark-bg'
                    : 'border border-ulc-border bg-ulc-surface text-ulc-text hover:bg-ulc-accent-soft dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-text dark:hover:bg-ulc-dark-accent-soft',
                ].join(' ')}
              >
                {option.label}
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}

function StatCard({ label, value, hint, icon: IconComponent, toneClass, isActive, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        'ulc-card flex flex-col gap-2 p-4 text-left transition-colors',
        isActive
          ? 'border-ulc-primary ring-2 ring-ulc-primary/20 dark:border-ulc-dark-accent dark:ring-ulc-dark-accent/25'
          : 'hover:border-ulc-primary/50 dark:hover:border-ulc-dark-accent/50',
      ].join(' ')}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`text-xs font-semibold ${MUTED_TEXT_CLASS}`}>{label}</span>
        <span className={`flex h-8 w-8 items-center justify-center rounded-ulc-sm ${toneClass}`}>
          <IconComponent className="h-4 w-4" />
        </span>
      </div>
      <div className={`text-2xl font-bold leading-tight ${STRONG_TEXT_CLASS}`}>
        {value}
      </div>
      {hint && <span className={`text-xs ${MUTED_TEXT_CLASS}`}>{hint}</span>}
    </button>
  )
}

function RoomStatusBadge({ status }) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-ulc-badge px-2.5 py-1 text-xs font-semibold ${
        STATUS_BADGE_CLASSES[status] ||
        'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
      }`}
    >
      {LIFECYCLE_STATUS_LABELS[status] || status}
    </span>
  )
}

function ArchivedRetentionPanel({ room, referenceTimeMs }) {
  const retention = getArchiveRetentionInfo(room.archivedAt, referenceTimeMs)
  const sourceLabel =
    room.archiveSource === ARCHIVE_SOURCE.AUTO_INACTIVE
      ? 'Tự động lưu trữ (không hoạt động 14 + 7 ngày)'
      : 'Giải tán bởi quản trị viên'

  return (
    <div className="flex flex-col gap-3 rounded-ulc-md border border-ulc-danger/25 bg-ulc-danger-bg/60 p-3.5 dark:border-ulc-dark-danger/25 dark:bg-ulc-dark-danger-bg/50">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-danger-solid px-2.5 py-1 text-xs font-semibold text-white">
            <ShieldBan className="h-3.5 w-3.5" />
            Chặn thành viên truy cập
          </span>
          <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-surface px-2.5 py-1 text-xs font-medium text-ulc-text dark:bg-ulc-dark-surface dark:text-ulc-dark-text">
            {sourceLabel}
          </span>
        </div>
        <span className={`inline-flex items-center gap-1 text-xs font-medium ${MUTED_TEXT_CLASS}`}>
          <Calendar className="h-3.5 w-3.5" />
          Ngày giải tán/lưu trữ: <strong className={STRONG_TEXT_CLASS}>{formatDateTime(room.archivedAt)}</strong>
        </span>
      </div>

      <p className={`text-sm ${STRONG_TEXT_CLASS}`}>
        <span className="font-semibold">Lý do giải tán / lưu trữ: </span>
        {room.archiveReason || 'Không có ghi chú lý do chi tiết.'}
      </p>

      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className={`inline-flex items-center gap-1 font-semibold ${STRONG_TEXT_CLASS}`}>
            <Clock className="h-3.5 w-3.5 text-ulc-primary dark:text-ulc-dark-accent" />
            Chính sách lưu trữ tối thiểu {ARCHIVED_RETENTION_DAYS} ngày (OPEN-12)
          </span>
          <span className={`font-semibold ${STRONG_TEXT_CLASS}`}>
            {retention.hasReachedMinimum
              ? `Đã lưu ${retention.elapsedDays} ngày · Đã đạt mốc tối thiểu ${ARCHIVED_RETENTION_DAYS} ngày`
              : `Đã lưu ${retention.elapsedDays}/${ARCHIVED_RETENTION_DAYS} ngày · Còn ${retention.remainingDays} ngày`}
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={Math.min(retention.elapsedDays, ARCHIVED_RETENTION_DAYS)}
          aria-valuemin={0}
          aria-valuemax={ARCHIVED_RETENTION_DAYS}
          aria-label="Tiến độ thời gian lưu trữ tối thiểu 90 ngày"
          className="h-2 w-full overflow-hidden rounded-full bg-ulc-surface dark:bg-ulc-dark-surface"
        >
          <div
            className={[
              'h-full rounded-full transition-all',
              retention.hasReachedMinimum
                ? 'bg-ulc-success dark:bg-ulc-dark-success'
                : 'bg-ulc-primary dark:bg-ulc-dark-accent',
            ].join(' ')}
            style={{ width: `${retention.progressPercent}%` }}
          />
        </div>
        {retention.retentionUntil && (
          <span className={`text-xs ${MUTED_TEXT_CLASS}`}>
            Mốc bảo toàn dữ liệu tối thiểu đến hết ngày{' '}
            <strong className={STRONG_TEXT_CLASS}>
              {formatDate(retention.retentionUntil.toISOString())}
            </strong>
            . Dữ liệu chỉ mở cho quản trị viên tra cứu theo thẩm quyền.
          </span>
        )}
      </div>
    </div>
  )
}

function LifecycleRoomCard({
  room,
  isSchoolAdmin,
  referenceTimeMs,
  onLock,
  onUnlock,
  onArchive,
  onRestore,
}) {
  const isActiveOrFull =
    room.status === LIFECYCLE_ROOM_STATUS.ACTIVE ||
    room.status === LIFECYCLE_ROOM_STATUS.FULL
  const isLocked = room.status === LIFECYCLE_ROOM_STATUS.LOCKED
  const isArchived = room.status === LIFECYCLE_ROOM_STATUS.ARCHIVED

  return (
    <article className="ulc-card flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className={`break-words text-lg font-semibold leading-6 ${STRONG_TEXT_CLASS}`}>
              {room.name}
            </h2>
          </div>
          <p className={`mt-1 text-sm ${MUTED_TEXT_CLASS}`}>
            {room.subjectName}
            {room.groupType ? ` · ${room.groupType}` : ''}
            {room.major ? ` · ${room.major}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <RoomStatusBadge status={room.status} />
          <span className="inline-flex rounded-ulc-badge bg-ulc-muted px-2.5 py-1 text-xs font-medium text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
            {room.privacy === 'Private' ? 'Riêng tư' : 'Công khai'}
          </span>
          {room.inactivityWarnedAt && isActiveOrFull && (
            <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-warning-bg px-2.5 py-1 text-xs font-semibold text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
              <AlertTriangle className="h-3.5 w-3.5" />
              Cảnh báo 14 ngày không tương tác
            </span>
          )}
        </div>
      </div>

      <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div className="min-w-0">
          <dt className={`text-xs font-semibold ${MUTED_TEXT_CLASS}`}>Khoa phụ trách</dt>
          <dd className={`mt-0.5 break-words font-medium ${STRONG_TEXT_CLASS}`}>
            {room.departmentName}
            {room.departmentCode ? ` (${room.departmentCode})` : ''}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className={`text-xs font-semibold ${MUTED_TEXT_CLASS}`}>Trưởng nhóm</dt>
          <dd className={`mt-0.5 break-words font-medium ${STRONG_TEXT_CLASS}`}>
            {room.leaderName}
          </dd>
          {room.leaderEmail && (
            <dd className={`truncate text-xs ${MUTED_TEXT_CLASS}`}>{room.leaderEmail}</dd>
          )}
        </div>
        <div className="min-w-0">
          <dt className={`text-xs font-semibold ${MUTED_TEXT_CLASS}`}>Sĩ số hiện tại</dt>
          <dd className={`mt-0.5 inline-flex items-center gap-1.5 font-medium ${STRONG_TEXT_CLASS}`}>
            <Users className="h-4 w-4 text-ulc-secondary dark:text-ulc-dark-secondary" />
            {room.currentMembers}/{room.maxMembers} thành viên
          </dd>
        </div>
        <div className="min-w-0">
          <dt className={`text-xs font-semibold ${MUTED_TEXT_CLASS}`}>Tương tác hợp lệ gần nhất</dt>
          <dd className={`mt-0.5 font-medium ${STRONG_TEXT_CLASS}`}>
            {formatDate(room.lastActivityAt)}
          </dd>
        </div>
      </dl>

      {isLocked && (
        <div className="flex flex-col gap-1 rounded-ulc-md border border-ulc-warning/30 bg-ulc-warning-bg/70 px-3.5 py-3 text-sm dark:border-ulc-dark-warning/30 dark:bg-ulc-dark-warning-bg/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ulc-warning dark:text-ulc-dark-warning">
              <Lock className="h-4 w-4" />
              Phòng đang tạm khóa — tạm ngưng tương tác thành viên
            </span>
            {room.lockedAt && (
              <span className={`text-xs ${MUTED_TEXT_CLASS}`}>
                Khóa lúc {formatDateTime(room.lockedAt)}
              </span>
            )}
          </div>
          {room.lockReason && (
            <p className={STRONG_TEXT_CLASS}>
              <span className="font-semibold">Lý do khóa: </span>
              {room.lockReason}
            </p>
          )}
        </div>
      )}

      {isArchived && (
        <ArchivedRetentionPanel room={room} referenceTimeMs={referenceTimeMs} />
      )}

      {!isArchived && room.restoredAt && (
        <div className="flex flex-wrap items-center gap-2 rounded-ulc-md border border-ulc-success/30 bg-ulc-success-bg/70 px-3.5 py-2.5 text-xs dark:border-ulc-dark-success/30 dark:bg-ulc-dark-success-bg/50">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-ulc-success dark:text-ulc-dark-success" />
          <span className={STRONG_TEXT_CLASS}>
            Đã được Admin trường khôi phục ngày{' '}
            <strong>{formatDateTime(room.restoredAt)}</strong>
            {room.restoreReason ? ` — Ghi chú: ${room.restoreReason}` : ''}
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ulc-border pt-3 dark:border-ulc-dark-border">
        <span className={`text-xs ${MUTED_TEXT_CLASS}`}>
          Mã phòng:{' '}
          <code className="font-mono">{String(room.groupId || '').slice(0, 13)}…</code>
        </span>

        <div className="flex flex-wrap items-center gap-2">
          {isActiveOrFull && (
            <>
              <button
                type="button"
                onClick={() => onLock(room)}
                className={SMALL_WARNING_BUTTON_CLASS}
              >
                <Lock className="h-3.5 w-3.5" />
                Khóa phòng
              </button>
              <button
                type="button"
                onClick={() => onArchive(room)}
                className={SMALL_DANGER_BUTTON_CLASS}
              >
                <Archive className="h-3.5 w-3.5" />
                Giải tán → Archived
              </button>
            </>
          )}

          {isLocked && (
            <>
              <button
                type="button"
                onClick={() => onUnlock(room)}
                className={SMALL_SUCCESS_BUTTON_CLASS}
              >
                <LockOpen className="h-3.5 w-3.5" />
                Mở khóa phòng
              </button>
              <button
                type="button"
                onClick={() => onArchive(room)}
                className={SMALL_DANGER_BUTTON_CLASS}
              >
                <Archive className="h-3.5 w-3.5" />
                Giải tán → Archived
              </button>
            </>
          )}

          {isArchived && isSchoolAdmin && (
            <button
              type="button"
              onClick={() => onRestore(room)}
              className={SMALL_SUCCESS_BUTTON_CLASS}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Khôi phục phòng
            </button>
          )}

          {isArchived && !isSchoolAdmin && (
            <span className="inline-flex items-center gap-1.5 rounded-ulc-sm bg-ulc-muted px-3 py-1.5 text-xs font-medium text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              Chỉ Admin trường mới có quyền khôi phục phòng đã lưu trữ
            </span>
          )}
        </div>
      </div>
    </article>
  )
}

function LifecycleActionModal({
  dialog,
  isSubmitting,
  errorMessage,
  onCancel,
  onConfirm,
}) {
  const [reason, setReason] = useState('')
  const trimmed = reason.trim()

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape' && !isSubmitting) {
        onCancel()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isSubmitting, onCancel])

  const configByType = {
    lock: {
      title: 'Khóa phòng học (Locked)',
      confirmLabel: 'Xác nhận khóa phòng',
      reasonLabel: 'Lý do khóa phòng (bắt buộc)',
      placeholder:
        'Ví dụ: Tạm khóa để kiểm tra báo cáo vi phạm chia sẻ tài liệu không hợp lệ...',
      reasonRequired: true,
      danger: false,
      warningTone: 'warning',
      consequences: [
        'Tạm ngưng mọi hoạt động trong phòng (chat, tải tài liệu, tham gia mới) cho tới khi được mở khóa.',
        'Lý do khóa và thông tin quản trị viên sẽ được lưu vào nhật ký kiểm toán (AuditLog) và thông báo cho nhóm.',
      ],
    },
    unlock: {
      title: 'Mở khóa phòng học',
      confirmLabel: 'Xác nhận mở khóa',
      reasonLabel: 'Ghi chú mở khóa (không bắt buộc)',
      placeholder:
        'Ví dụ: Đã hoàn tất xác minh, phòng đủ điều kiện hoạt động trở lại...',
      reasonRequired: false,
      danger: false,
      warningTone: 'info',
      consequences: [
        `Phòng sẽ mở lại trạng thái ${
          dialog.room.currentMembers >= dialog.room.maxMembers ? 'Full' : 'Active'
        } và thành viên có thể tiếp tục tương tác bình thường.`,
      ],
    },
    archive: {
      title: 'Giải tán & Lưu trữ phòng học (Archived)',
      confirmLabel: 'Xác nhận giải tán phòng',
      reasonLabel: 'Lý do giải tán phòng (bắt buộc)',
      placeholder:
        'Ví dụ: Giải tán theo kết quả kiểm duyệt vi phạm nghiêm trọng quy chế phòng học...',
      reasonRequired: true,
      danger: true,
      warningTone: 'danger',
      consequences: [
        'Chặn toàn bộ thành viên truy cập vào không gian phòng, lịch sử chat và tài liệu ngay lập tức.',
        `Chuyển phòng sang trạng thái Archived và bảo toàn dữ liệu lưu trữ tối thiểu ${ARCHIVED_RETENTION_DAYS} ngày (AC-09, BR-13).`,
        'Sau khi lưu trữ, chỉ Admin trường (SchoolAdmin) mới có quyền khôi phục phòng hoạt động trở lại (OPEN-12).',
      ],
    },
    restore: {
      title: 'Khôi phục phòng đã lưu trữ (SchoolAdmin)',
      confirmLabel: 'Xác nhận khôi phục phòng',
      reasonLabel: 'Ghi chú / Lý do khôi phục (bắt buộc)',
      placeholder:
        'Ví dụ: Chấp thuận khiếu nại chính đáng của Trưởng nhóm sau khi đối chiếu lịch sử...',
      reasonRequired: true,
      danger: false,
      warningTone: 'success',
      consequences: [
        `Phòng sẽ chuyển từ Archived trở lại trạng thái ${
          dialog.room.currentMembers >= dialog.room.maxMembers ? 'Full' : 'Active'
        } để các thành viên tiếp tục học tập.`,
        'Hệ thống sẽ đặt lại mốc tương tác hợp lệ (reset bộ đếm 14 ngày không hoạt động) và ghi nhận vào AuditLog.',
      ],
    },
  }

  const config = configByType[dialog.type]
  const isTooShort = config.reasonRequired && trimmed.length > 0 && trimmed.length < MIN_REASON_LENGTH
  const canSubmit =
    !isSubmitting &&
    (!config.reasonRequired || trimmed.length >= MIN_REASON_LENGTH)

  const calloutClassByTone = {
    danger:
      'border-ulc-danger/30 bg-ulc-danger-bg text-ulc-danger dark:border-ulc-dark-danger/30 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger',
    warning:
      'border-ulc-warning/30 bg-ulc-warning-bg text-ulc-warning dark:border-ulc-dark-warning/30 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning',
    success:
      'border-ulc-success/30 bg-ulc-success-bg text-ulc-success dark:border-ulc-dark-success/30 dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success',
    info: 'border-ulc-primary/25 bg-ulc-accent-soft text-ulc-primary dark:border-ulc-dark-accent/25 dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent',
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lifecycle-modal-title"
    >
      <div
        className="absolute inset-0 bg-[rgba(5,9,18,0.52)] dark:bg-[rgba(5,9,18,0.75)]"
        onClick={isSubmitting ? undefined : onCancel}
      />

      <div className="ulc-card relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col gap-4 overflow-y-auto p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="lifecycle-modal-title"
              className={`text-lg font-bold leading-6 ${STRONG_TEXT_CLASS}`}
            >
              {config.title}
            </h2>
            <p className={`mt-1 text-sm ${MUTED_TEXT_CLASS}`}>
              Phòng: <strong className={STRONG_TEXT_CLASS}>{dialog.room.name}</strong>
              {' · '}
              {dialog.room.departmentName}
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng hộp thoại"
            disabled={isSubmitting}
            onClick={onCancel}
            className="rounded-ulc-sm p-1 text-ulc-secondary hover:bg-ulc-muted hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted dark:hover:text-ulc-dark-text"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div
          className={`flex flex-col gap-1.5 rounded-ulc-md border p-3.5 text-xs leading-5 ${
            calloutClassByTone[config.warningTone]
          }`}
        >
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Lưu ý tác động nghiệp vụ
          </div>
          <ul className="list-disc space-y-1 pl-5">
            {config.consequences.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>

        {dialog.type === 'unlock' && dialog.room.lockReason && (
          <div className="rounded-ulc-md border border-ulc-border bg-ulc-muted px-3.5 py-2.5 text-xs dark:border-ulc-dark-border dark:bg-ulc-dark-muted">
            <span className={`font-semibold ${STRONG_TEXT_CLASS}`}>Lý do khóa trước đó: </span>
            <span className={MUTED_TEXT_CLASS}>{dialog.room.lockReason}</span>
          </div>
        )}

        {dialog.type === 'restore' && dialog.room.archiveReason && (
          <div className="rounded-ulc-md border border-ulc-border bg-ulc-muted px-3.5 py-2.5 text-xs dark:border-ulc-dark-border dark:bg-ulc-dark-muted">
            <span className={`font-semibold ${STRONG_TEXT_CLASS}`}>Lý do lưu trữ trước đó: </span>
            <span className={MUTED_TEXT_CLASS}>{dialog.room.archiveReason}</span>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="lifecycle-action-reason"
              className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}
            >
              {config.reasonLabel}
            </label>
            <span className={`text-xs ${MUTED_TEXT_CLASS}`}>
              {reason.length}/{MAX_REASON_LENGTH}
            </span>
          </div>
          <textarea
            id="lifecycle-action-reason"
            rows={4}
            maxLength={MAX_REASON_LENGTH}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={config.placeholder}
            className="ulc-input resize-y"
          />
          {isTooShort && (
            <p className="text-xs text-ulc-danger dark:text-ulc-dark-danger">
              Vui lòng nhập tối thiểu {MIN_REASON_LENGTH} ký tự để ghi nhận đầy đủ vào AuditLog.
            </p>
          )}
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="rounded-ulc-md border border-ulc-danger/30 bg-ulc-danger-bg px-3.5 py-2.5 text-sm text-ulc-danger dark:border-ulc-dark-danger/30 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger"
          >
            {errorMessage}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button
            type="button"
            className="ulc-btn-secondary"
            onClick={onCancel}
            disabled={isSubmitting}
          >
            Hủy
          </button>
          <button
            type="button"
            className={config.danger ? DANGER_BUTTON_CLASS : 'ulc-btn-primary'}
            onClick={() => onConfirm(trimmed)}
            disabled={!canSubmit}
          >
            {isSubmitting ? 'Đang xử lý...' : config.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

function ListSkeleton() {
  return (
    <div
      className="flex flex-col gap-4"
      aria-busy="true"
      aria-label="Đang tải danh sách phòng quản trị"
    >
      {[0, 1, 2].map((item) => (
        <div
          key={item}
          className="ulc-card h-44 animate-pulse bg-ulc-muted dark:bg-ulc-dark-muted"
        />
      ))}
    </div>
  )
}

export default function AdminRoomLifecyclePage() {
  const [session] = useState(getAuthSession)
  const [isMockMode, setIsMockMode] = useState(USE_MOCK_API)
  const [fallbackReason, setFallbackReason] = useState(
    USE_MOCK_API ? 'ENV_MOCK_ENABLED' : null,
  )
  const [mockRoleOverride, setMockRoleOverride] = useState('session')
  const [activeTab, setActiveTab] = useState(TAB_IDS.ALL)
  const [keyword, setKeyword] = useState('')
  const [statusFilter, setStatusFilter] = useState(ALL_VALUE)
  const [departmentFilter, setDepartmentFilter] = useState(ALL_VALUE)
  const [reloadKey, setReloadKey] = useState(0)
  const [referenceTimeMs, setReferenceTimeMs] = useState(() => Date.now())

  const [response, setResponse] = useState({
    key: null,
    rooms: [],
    departments: [],
    error: null,
  })

  const [dialog, setDialog] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')
  const [scopeWarning, setScopeWarning] = useState('')

  const effectiveActor = useMemo(
    () => resolveEffectiveActor(session, isMockMode, mockRoleOverride),
    [session, isMockMode, mockRoleOverride],
  )

  const isSchoolAdmin = effectiveActor.role === ADMIN_ROLE.SCHOOL_ADMIN
  const isDepartmentAdmin = effectiveActor.role === ADMIN_ROLE.DEPARTMENT_ADMIN
  const canAccessPage = effectiveActor.isAuthenticated && (isSchoolAdmin || isDepartmentAdmin)

  // Khi chưa đăng nhập hoặc role bị chặn ở chế độ real, kiểm tra nhanh /health để tự bật thanh Mock nếu Backend offline
  useEffect(() => {
    if (USE_MOCK_API || isMockMode || canAccessPage) return undefined
    let isCancelled = false

    probeBackendAvailable().then((isAvailable) => {
      if (!isCancelled && !isAvailable) {
        setIsMockMode(true)
        setFallbackReason('BACKEND_OFFLINE')
      }
    })

    return () => {
      isCancelled = true
    }
  }, [isMockMode, canAccessPage])

  const requestKey = canAccessPage
    ? JSON.stringify([
        isMockMode,
        effectiveActor.role,
        effectiveActor.departmentId,
        reloadKey,
      ])
    : null

  useEffect(() => {
    if (!canAccessPage || !requestKey) return undefined
    let isCancelled = false

    fetchLifecycleRooms({
      useMock: isMockMode,
      actor: effectiveActor,
    })
      .then((result) => {
        if (isCancelled) return
        if (result.source === 'mock' && !isMockMode) {
          setIsMockMode(true)
          setFallbackReason(result.fallbackReason || 'BACKEND_T35_NOT_MOUNTED')
        }
        setResponse({
          key: requestKey,
          rooms: result.rooms,
          departments: result.departments,
          error: null,
        })
      })
      .catch((error) => {
        if (isCancelled) return
        setResponse({
          key: requestKey,
          rooms: [],
          departments: [],
          error,
        })
      })

    return () => {
      isCancelled = true
    }
  }, [canAccessPage, requestKey, isMockMode, effectiveActor])

  const isLoading = Boolean(requestKey) && response.key !== requestKey
  const loadError = response.key === requestKey ? response.error : null
  const rooms = useMemo(
    () => (response.key === requestKey ? response.rooms : []),
    [response.key, response.rooms, requestKey],
  )

  // Tổng hợp danh sách khoa từ API + phòng hiện có (phục vụ lọc cho Admin trường)
  const departmentOptions = useMemo(() => {
    const map = new Map()
    ;(response.departments || []).forEach((dept) => {
      if (dept.departmentId) {
        map.set(dept.departmentId, {
          departmentId: dept.departmentId,
          code: dept.code || '',
          name: dept.name || dept.departmentId,
        })
      }
    })
    rooms.forEach((room) => {
      if (room.departmentId && !map.has(room.departmentId)) {
        map.set(room.departmentId, {
          departmentId: room.departmentId,
          code: room.departmentCode || '',
          name: room.departmentName || room.departmentId,
        })
      }
    })
    return Array.from(map.values())
  }, [response.departments, rooms])

  // Xác định nhãn phạm vi khoa rõ ràng cho DepartmentAdmin
  const departmentScopeLabel = useMemo(() => {
    if (!isDepartmentAdmin) return ''
    if (effectiveActor.departmentName) {
      return effectiveActor.departmentCode
        ? `${effectiveActor.departmentName} (${effectiveActor.departmentCode})`
        : effectiveActor.departmentName
    }
    const fromRooms = rooms.find((room) => room.departmentName)
    if (fromRooms) {
      return fromRooms.departmentCode
        ? `${fromRooms.departmentName} (${fromRooms.departmentCode})`
        : fromRooms.departmentName
    }
    return 'Khoa được phân công'
  }, [isDepartmentAdmin, effectiveActor, rooms])

  // Phòng theo đúng phạm vi quản lý (lọc thêm tầng client cho chắc chắn khi DepartmentAdmin có departmentId)
  const scopedRooms = useMemo(() => {
    if (isDepartmentAdmin && effectiveActor.departmentId) {
      return rooms.filter((room) => room.departmentId === effectiveActor.departmentId)
    }
    return rooms
  }, [rooms, isDepartmentAdmin, effectiveActor.departmentId])

  const stats = useMemo(() => {
    let activeCount = 0
    let fullCount = 0
    let lockedCount = 0
    let archivedCount = 0

    scopedRooms.forEach((room) => {
      if (room.status === LIFECYCLE_ROOM_STATUS.ACTIVE) activeCount += 1
      else if (room.status === LIFECYCLE_ROOM_STATUS.FULL) fullCount += 1
      else if (room.status === LIFECYCLE_ROOM_STATUS.LOCKED) lockedCount += 1
      else if (room.status === LIFECYCLE_ROOM_STATUS.ARCHIVED) archivedCount += 1
    })

    return {
      total: scopedRooms.length,
      operational: activeCount + fullCount,
      activeCount,
      fullCount,
      locked: lockedCount,
      archived: archivedCount,
    }
  }, [scopedRooms])

  const visibleRooms = useMemo(() => {
    const normalizedKeyword = normalizeText(keyword)
    return scopedRooms.filter((room) => {
      if (activeTab === TAB_IDS.ARCHIVED) {
        if (room.status !== LIFECYCLE_ROOM_STATUS.ARCHIVED) return false
      } else if (statusFilter !== ALL_VALUE && room.status !== statusFilter) {
        return false
      }

      if (
        isSchoolAdmin &&
        departmentFilter !== ALL_VALUE &&
        room.departmentId !== departmentFilter
      ) {
        return false
      }

      if (!normalizedKeyword) return true
      const searchable = normalizeText(
        `${room.name} ${room.subjectName} ${room.leaderName} ${room.leaderEmail} ${room.departmentName} ${room.major}`,
      )
      return searchable.includes(normalizedKeyword)
    })
  }, [
    scopedRooms,
    activeTab,
    statusFilter,
    isSchoolAdmin,
    departmentFilter,
    keyword,
  ])

  const hasActiveFilters =
    Boolean(keyword.trim()) ||
    (activeTab === TAB_IDS.ALL && statusFilter !== ALL_VALUE) ||
    (isSchoolAdmin && departmentFilter !== ALL_VALUE)

  function handleReload() {
    setScopeWarning('')
    setReferenceTimeMs(Date.now())
    setReloadKey((key) => key + 1)
  }

  function handleResetMockData() {
    resetMockLifecycleRooms()
    setNotice('Đã đặt lại toàn bộ dữ liệu phòng mẫu về trạng thái ban đầu.')
    setScopeWarning('')
    setReferenceTimeMs(Date.now())
    setReloadKey((key) => key + 1)
  }

  function handleMockRoleChange(nextRole) {
    setMockRoleOverride(nextRole)
    setDepartmentFilter(ALL_VALUE)
    setScopeWarning('')
    setNotice('')
    setDialog(null)
  }

  function clearFilters() {
    setKeyword('')
    setStatusFilter(ALL_VALUE)
    setDepartmentFilter(ALL_VALUE)
  }

  function openActionDialog(type, room) {
    setActionError('')
    setScopeWarning('')
    setDialog({ type, room })
  }

  async function handleConfirmDialog(reasonText) {
    if (!dialog) return
    const { type, room } = dialog
    setIsSubmitting(true)
    setActionError('')

    try {
      let result
      let successMessage = ''

      if (type === 'lock') {
        result = await lockAdminRoom({
          groupId: room.groupId,
          reason: reasonText,
          useMock: isMockMode,
          actor: effectiveActor,
          roomSnapshot: room,
        })
        successMessage = `Đã khóa phòng "${room.name}" (chuyển sang trạng thái Locked).`
      } else if (type === 'unlock') {
        result = await unlockAdminRoom({
          groupId: room.groupId,
          reason: reasonText,
          useMock: isMockMode,
          actor: effectiveActor,
          roomSnapshot: room,
        })
        successMessage = `Đã mở khóa phòng "${room.name}" (trạng thái ${result.room.status}).`
      } else if (type === 'archive') {
        result = await archiveAdminRoom({
          groupId: room.groupId,
          reason: reasonText,
          useMock: isMockMode,
          actor: effectiveActor,
          roomSnapshot: room,
        })
        successMessage = `Đã giải tán phòng "${room.name}" và chuyển sang lưu trữ Archived (tối thiểu ${ARCHIVED_RETENTION_DAYS} ngày).`
      } else if (type === 'restore') {
        result = await restoreAdminRoom({
          groupId: room.groupId,
          reason: reasonText,
          useMock: isMockMode,
          actor: effectiveActor,
          roomSnapshot: room,
        })
        successMessage = `Đã khôi phục phòng "${room.name}" hoạt động trở lại (${result.room.status}).`
      }

      if (result?.source === 'mock' && !isMockMode) {
        setIsMockMode(true)
        setFallbackReason(result.fallbackReason || 'BACKEND_T35_NOT_MOUNTED')
        successMessage += ' (Backend T-35 chưa mount — đã lưu tạm trên chế độ Mock).'
      }

      if (result?.room) {
        setResponse((prev) => ({
          ...prev,
          rooms: prev.rooms.map((item) =>
            item.groupId === result.room.groupId ? result.room : item,
          ),
        }))
      }

      setReferenceTimeMs(Date.now())
      setNotice(successMessage)
      setDialog(null)
    } catch (error) {
      if (error?.status === 403 && error?.errorCode === 'DEPARTMENT_SCOPE_FORBIDDEN') {
        const friendlyMessage =
          error.message ||
          'Bạn không có quyền thao tác phòng học thuộc khoa khác ngoài phạm vi được phân công.'
        setScopeWarning(friendlyMessage)
        setActionError(friendlyMessage)
      } else {
        setActionError(error?.message || 'Thao tác thất bại. Vui lòng thử lại.')
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  // Trường hợp 1: Chưa đăng nhập
  if (!effectiveActor.isAuthenticated) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        {isMockMode && (
          <MockRoleToolbar
            mockRoleOverride={mockRoleOverride}
            fallbackReason={fallbackReason}
            onRoleChange={handleMockRoleChange}
            onResetMockData={handleResetMockData}
          />
        )}

        <div className="ulc-card flex flex-col items-start gap-3 p-6">
          <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-accent-soft px-2.5 py-1 text-xs font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
            <ShieldCheck className="h-3.5 w-3.5" />
            Khu vực Quản trị
          </span>
          <h1 className={`text-xl font-bold ${STRONG_TEXT_CLASS}`}>
            Quản lý & Lưu trữ phòng học
          </h1>
          <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
            Bạn cần đăng nhập bằng tài khoản <strong>Admin khoa</strong> hoặc{' '}
            <strong>Admin trường</strong> để quản lý khóa, giải tán và lưu trữ phòng học.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Link to="/login" className="ulc-btn-primary">
              Đăng nhập ngay
            </Link>
            <Link to="/rooms" className="ulc-btn-secondary">
              Về danh sách phòng học
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const isGlobalForbidden =
    !canAccessPage ||
    (loadError?.status === 403 &&
      loadError?.errorCode !== 'DEPARTMENT_SCOPE_FORBIDDEN')

  // Trường hợp 2: Sai role (Sinh viên / Moderator) hoặc Server trả 403 FORBIDDEN
  if (isGlobalForbidden) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        {isMockMode && (
          <MockRoleToolbar
            mockRoleOverride={mockRoleOverride}
            fallbackReason={fallbackReason}
            onRoleChange={handleMockRoleChange}
            onResetMockData={handleResetMockData}
          />
        )}

        <div
          role="alert"
          className="ulc-card flex flex-col items-start gap-3 border-ulc-danger/30 p-6 dark:border-ulc-dark-danger/30"
        >
          <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-danger-bg px-2.5 py-1 text-xs font-semibold text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger">
            <ShieldBan className="h-3.5 w-3.5" />
            403 · Không có quyền truy cập
          </span>
          <h1 className={`text-xl font-bold ${STRONG_TEXT_CLASS}`}>
            Không có quyền truy cập
          </h1>
          <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
            Trang Quản lý & Lưu trữ phòng học chỉ dành cho{' '}
            <strong className={STRONG_TEXT_CLASS}>Admin khoa (DepartmentAdmin)</strong> và{' '}
            <strong className={STRONG_TEXT_CLASS}>Admin trường (SchoolAdmin)</strong>.
            {loadError?.message ? ` (${loadError.message})` : ''}
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Link to="/rooms" className="ulc-btn-secondary">
              Về trang phòng học
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      {isMockMode && (
        <MockRoleToolbar
          mockRoleOverride={mockRoleOverride}
          fallbackReason={fallbackReason}
          onRoleChange={handleMockRoleChange}
          onResetMockData={handleResetMockData}
        />
      )}

      {/* Tiêu đề trang & Badge phạm vi quản trị */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-ulc-primary dark:text-ulc-dark-accent">
            Quản trị / Quản lý & Lưu trữ phòng
          </p>
          <h1 className={`text-2xl font-bold leading-tight sm:text-3xl ${STRONG_TEXT_CLASS}`}>
            Quản lý vòng đời & Lưu trữ phòng học
          </h1>
          <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
            Khóa / mở khóa phòng vi phạm, giải tán sang trạng thái Archived (lưu trữ ≥{' '}
            {ARCHIVED_RETENTION_DAYS} ngày) và khôi phục phòng khi giải quyết khiếu nại.
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {isSchoolAdmin ? (
              <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-accent-soft px-3 py-1 text-xs font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                <ShieldCheck className="h-3.5 w-3.5" />
                Phạm vi: Toàn trường (Admin trường · Có quyền khôi phục)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-warning-bg px-3 py-1 text-xs font-semibold text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                <Building2 className="h-3.5 w-3.5" />
                Phạm vi Khoa: {departmentScopeLabel} (Admin khoa)
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleReload}
          disabled={isLoading}
          className="ulc-btn-secondary"
        >
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          Tải lại
        </button>
      </header>

      {/* Thông báo thành công */}
      {notice && (
        <div
          role="status"
          className="ulc-card flex items-center justify-between gap-3 border-ulc-success/40 bg-ulc-success-bg/60 px-4 py-3 text-sm dark:border-ulc-dark-success/40 dark:bg-ulc-dark-success-bg/50"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-ulc-success dark:text-ulc-dark-success" />
            <span className={STRONG_TEXT_CLASS}>{notice}</span>
          </div>
          <button
            type="button"
            aria-label="Đóng thông báo"
            onClick={() => setNotice('')}
            className={`rounded-ulc-sm p-1 ${MUTED_TEXT_CLASS} hover:text-ulc-text dark:hover:text-ulc-dark-text`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Cảnh báo 403 ngoài phạm vi khoa thân thiện (AC-10) */}
      {(scopeWarning ||
        (loadError?.status === 403 &&
          loadError?.errorCode === 'DEPARTMENT_SCOPE_FORBIDDEN')) && (
        <div
          role="alert"
          className="ulc-card flex items-start justify-between gap-3 border-ulc-warning/40 bg-ulc-warning-bg/70 px-4 py-3 text-sm dark:border-ulc-dark-warning/40 dark:bg-ulc-dark-warning-bg/50"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-ulc-warning dark:text-ulc-dark-warning" />
            <div>
              <p className="font-semibold text-ulc-warning dark:text-ulc-dark-warning">
                Giới hạn phạm vi quản trị cấp Khoa (403)
              </p>
              <p className={`mt-0.5 text-xs ${STRONG_TEXT_CLASS}`}>
                {scopeWarning ||
                  loadError?.message ||
                  'Tài khoản Admin khoa chỉ được phép xem và thao tác phòng học thuộc đúng Khoa được phân công.'}
              </p>
            </div>
          </div>
          {scopeWarning && (
            <button
              type="button"
              aria-label="Đóng cảnh báo phạm vi"
              onClick={() => setScopeWarning('')}
              className={`rounded-ulc-sm p-1 ${MUTED_TEXT_CLASS}`}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {/* Thẻ thống kê nhanh */}
      <section aria-label="Thống kê nhanh vòng đời phòng" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Tổng phòng quản lý"
          value={stats.total}
          hint={isSchoolAdmin ? 'Toàn trường' : departmentScopeLabel}
          icon={Users}
          toneClass="bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent"
          isActive={activeTab === TAB_IDS.ALL && statusFilter === ALL_VALUE}
          onClick={() => {
            setActiveTab(TAB_IDS.ALL)
            setStatusFilter(ALL_VALUE)
          }}
        />
        <StatCard
          label="Đang hoạt động"
          value={stats.operational}
          hint={`${stats.activeCount} Active · ${stats.fullCount} Full`}
          icon={CheckCircle2}
          toneClass="bg-ulc-success-bg text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success"
          isActive={
            activeTab === TAB_IDS.ALL &&
            statusFilter === LIFECYCLE_ROOM_STATUS.ACTIVE
          }
          onClick={() => {
            setActiveTab(TAB_IDS.ALL)
            setStatusFilter(LIFECYCLE_ROOM_STATUS.ACTIVE)
          }}
        />
        <StatCard
          label="Đang khóa (Locked)"
          value={stats.locked}
          hint="Tạm ngưng tương tác"
          icon={Lock}
          toneClass="bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning"
          isActive={
            activeTab === TAB_IDS.ALL &&
            statusFilter === LIFECYCLE_ROOM_STATUS.LOCKED
          }
          onClick={() => {
            setActiveTab(TAB_IDS.ALL)
            setStatusFilter(LIFECYCLE_ROOM_STATUS.LOCKED)
          }}
        />
        <StatCard
          label="Đã lưu trữ (Archived)"
          value={stats.archived}
          hint={`Lưu trữ tối thiểu ${ARCHIVED_RETENTION_DAYS} ngày`}
          icon={Archive}
          toneClass="bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger"
          isActive={activeTab === TAB_IDS.ARCHIVED}
          onClick={() => setActiveTab(TAB_IDS.ARCHIVED)}
        />
      </section>

      {/* Tabs chuyển giữa Quản lý tất cả vòng đời & Danh sách phòng Archived */}
      <div
        role="tablist"
        aria-label="Chế độ xem vòng đời phòng học"
        className="flex flex-wrap gap-2 border-b border-ulc-border dark:border-ulc-dark-border"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === TAB_IDS.ALL}
          onClick={() => setActiveTab(TAB_IDS.ALL)}
          className={[
            '-mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors',
            activeTab === TAB_IDS.ALL
              ? 'border-ulc-primary text-ulc-primary dark:border-ulc-dark-accent dark:text-ulc-dark-accent'
              : `border-transparent ${MUTED_TEXT_CLASS} hover:text-ulc-text dark:hover:text-ulc-dark-text`,
          ].join(' ')}
        >
          Quản lý vòng đời phòng
          <span className="rounded-ulc-badge bg-ulc-muted px-2 py-0.5 text-xs dark:bg-ulc-dark-muted">
            {stats.total}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === TAB_IDS.ARCHIVED}
          onClick={() => setActiveTab(TAB_IDS.ARCHIVED)}
          className={[
            '-mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors',
            activeTab === TAB_IDS.ARCHIVED
              ? 'border-ulc-primary text-ulc-primary dark:border-ulc-dark-accent dark:text-ulc-dark-accent'
              : `border-transparent ${MUTED_TEXT_CLASS} hover:text-ulc-text dark:hover:text-ulc-dark-text`,
          ].join(' ')}
        >
          <Archive className="h-4 w-4" />
          Phòng đã lưu trữ (Archived)
          <span className="rounded-ulc-badge bg-ulc-danger-bg px-2 py-0.5 text-xs text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger">
            {stats.archived}
          </span>
        </button>
      </div>

      {/* Ghi chú chính sách lưu trữ >= 90 ngày & phân quyền Khôi phục trên tab Archived */}
      {activeTab === TAB_IDS.ARCHIVED && (
        <div className="ulc-card flex flex-col gap-1.5 bg-ulc-muted p-4 text-sm dark:bg-ulc-dark-muted">
          <div className="flex flex-wrap items-center gap-2 font-semibold">
            <ShieldBan className="h-4 w-4 text-ulc-danger dark:text-ulc-dark-danger" />
            <span className={STRONG_TEXT_CLASS}>
              Chính sách phòng đã lưu trữ (Archived · OPEN-12, AC-09)
            </span>
          </div>
          <p className={`text-xs leading-5 ${MUTED_TEXT_CLASS}`}>
            Thành viên thông thường bị chặn truy cập toàn bộ phòng{' '}
            <strong className={STRONG_TEXT_CLASS}>Archived</strong>. Dữ liệu được bảo toàn tối
            thiểu <strong className={STRONG_TEXT_CLASS}>{ARCHIVED_RETENTION_DAYS} ngày</strong> để
            phục vụ tra cứu lịch sử và giải quyết khiếu nại.{' '}
            {isSchoolAdmin ? (
              <strong className="text-ulc-primary dark:text-ulc-dark-accent">
                Với vai trò Admin trường, bạn có thể nhấn &quot;Khôi phục phòng&quot; để đưa phòng
                hoạt động trở lại.
              </strong>
            ) : (
              <strong className="text-ulc-warning dark:text-ulc-dark-warning">
                Chỉ Admin trường mới có quyền khôi phục phòng đã lưu trữ. Admin khoa chỉ có quyền
                xem danh sách lưu trữ trong khoa phụ trách.
              </strong>
            )}
          </p>
        </div>
      )}

      {/* Thanh tìm kiếm & Bộ lọc */}
      <section aria-label="Tìm kiếm và bộ lọc phòng học" className="flex flex-col gap-3">
        <div
          className={[
            'grid gap-3',
            activeTab === TAB_IDS.ALL && isSchoolAdmin
              ? 'md:grid-cols-[2fr_1fr_1fr]'
              : activeTab === TAB_IDS.ALL || isSchoolAdmin
                ? 'md:grid-cols-[2fr_1fr]'
                : 'grid-cols-1',
          ].join(' ')}
        >
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ulc-secondary dark:text-ulc-dark-secondary"
            />
            <input
              type="search"
              aria-label="Tìm theo tên phòng, môn học, trưởng nhóm"
              placeholder="Tìm theo tên phòng, môn học, trưởng nhóm..."
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              className="ulc-input pl-10"
            />
          </div>

          {activeTab === TAB_IDS.ALL && (
            <select
              aria-label="Lọc theo trạng thái phòng"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="ulc-select"
            >
              {STATUS_FILTER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          )}

          {isSchoolAdmin && (
            <select
              aria-label="Lọc theo Khoa"
              value={departmentFilter}
              onChange={(event) => setDepartmentFilter(event.target.value)}
              className="ulc-select"
            >
              <option value={ALL_VALUE}>Tất cả các khoa</option>
              {departmentOptions.map((dept) => (
                <option key={dept.departmentId} value={dept.departmentId}>
                  {dept.name}
                  {dept.code ? ` (${dept.code})` : ''}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className={MUTED_TEXT_CLASS}>
            Đang hiển thị <strong className={STRONG_TEXT_CLASS}>{visibleRooms.length}</strong>{' '}
            phòng
            {activeTab === TAB_IDS.ARCHIVED ? ' đã lưu trữ (Archived)' : ''}
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="font-semibold text-ulc-primary hover:underline dark:text-ulc-dark-accent"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
      </section>

      {/* Nội dung danh sách */}
      {isLoading && <ListSkeleton />}

      {!isLoading &&
        loadError &&
        loadError.errorCode !== 'DEPARTMENT_SCOPE_FORBIDDEN' && (
          <div role="alert" className="ulc-card flex flex-col items-start gap-3 p-6">
            <p className="text-sm text-ulc-danger dark:text-ulc-dark-danger">
              {loadError.message || 'Không thể tải danh sách phòng học.'}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="ulc-btn-primary"
                onClick={handleReload}
              >
                Thử lại
              </button>
              {loadError.status === 401 && (
                <Link to="/login" className="ulc-btn-secondary">
                  Đăng nhập lại
                </Link>
              )}
            </div>
          </div>
        )}

      {!isLoading && !loadError && visibleRooms.length === 0 && (
        <div className="ulc-card flex flex-col items-center gap-2 p-8 text-center">
          <Archive className="h-8 w-8 text-ulc-secondary dark:text-ulc-dark-secondary" />
          <p className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>
            {activeTab === TAB_IDS.ARCHIVED
              ? 'Không có phòng học nào ở trạng thái đã lưu trữ (Archived).'
              : 'Không tìm thấy phòng học phù hợp với bộ lọc hiện tại.'}
          </p>
          <p className={`text-xs ${MUTED_TEXT_CLASS}`}>
            Thử thay đổi từ khóa tìm kiếm hoặc đặt lại bộ lọc trạng thái / khoa.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="ulc-btn-secondary mt-2"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
      )}

      {!isLoading && !loadError && visibleRooms.length > 0 && (
        <div className="flex flex-col gap-4">
          {visibleRooms.map((room) => (
            <LifecycleRoomCard
              key={room.groupId}
              room={room}
              isSchoolAdmin={isSchoolAdmin}
              referenceTimeMs={referenceTimeMs}
              onLock={(target) => openActionDialog('lock', target)}
              onUnlock={(target) => openActionDialog('unlock', target)}
              onArchive={(target) => openActionDialog('archive', target)}
              onRestore={(target) => openActionDialog('restore', target)}
            />
          ))}
        </div>
      )}

      {/* Modal thao tác Khóa / Mở khóa / Giải tán / Khôi phục */}
      {dialog && (
        <LifecycleActionModal
          key={`${dialog.type}-${dialog.room.groupId}`}
          dialog={dialog}
          isSubmitting={isSubmitting}
          errorMessage={actionError}
          onCancel={() => setDialog(null)}
          onConfirm={handleConfirmDialog}
        />
      )}
    </div>
  )
}
