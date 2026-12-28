import {
  ADMIN_ROLE,
  LIFECYCLE_ROOM_STATUS,
} from '../../../services/adminRoomLifecycleApi'

export const ALL_VALUE = 'all'

export const TAB_IDS = {
  ALL: 'all',
  ARCHIVED: 'archived',
}

export const MOCK_ROLE_OPTIONS = [
  { value: 'session', label: 'Theo phiên đăng nhập' },
  { value: ADMIN_ROLE.SCHOOL_ADMIN, label: 'Admin trường (SchoolAdmin)' },
  { value: ADMIN_ROLE.DEPARTMENT_ADMIN, label: 'Admin khoa (DepartmentAdmin)' },
  { value: ADMIN_ROLE.STUDENT, label: 'Sinh viên (bị chặn 403)' },
]

export const STATUS_FILTER_OPTIONS = [
  { value: ALL_VALUE, label: 'Tất cả trạng thái' },
  { value: LIFECYCLE_ROOM_STATUS.ACTIVE, label: 'Đang hoạt động (Active)' },
  { value: LIFECYCLE_ROOM_STATUS.FULL, label: 'Đã đủ chỗ (Full)' },
  { value: LIFECYCLE_ROOM_STATUS.LOCKED, label: 'Đang khóa (Locked)' },
  { value: LIFECYCLE_ROOM_STATUS.ARCHIVED, label: 'Đã lưu trữ (Archived)' },
]

export const STRONG_TEXT_CLASS = 'text-ulc-text dark:text-ulc-dark-text'
export const MUTED_TEXT_CLASS =
  'text-ulc-secondary dark:text-ulc-dark-secondary'

export const STATUS_BADGE_CLASSES = {
  [LIFECYCLE_ROOM_STATUS.ACTIVE]:
    'bg-ulc-success-bg text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success',
  [LIFECYCLE_ROOM_STATUS.FULL]:
    'bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning',
  [LIFECYCLE_ROOM_STATUS.LOCKED]:
    'bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning',
  [LIFECYCLE_ROOM_STATUS.ARCHIVED]:
    'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
}

export const DANGER_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-2 rounded-ulc-control bg-ulc-danger-solid px-4 py-2.5 text-sm font-semibold leading-[19px] text-white transition-colors hover:bg-ulc-danger focus:outline-none focus:ring-2 focus:ring-ulc-danger/40 disabled:cursor-not-allowed disabled:opacity-60'

export const SMALL_OUTLINE_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-1.5 rounded-ulc-control border border-ulc-border bg-ulc-surface px-3 py-2 text-xs font-semibold leading-[17px] text-ulc-text transition-colors hover:bg-ulc-muted disabled:cursor-not-allowed disabled:opacity-60 dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-text dark:hover:bg-ulc-dark-muted'

export const SMALL_WARNING_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-1.5 rounded-ulc-control border border-ulc-warning/30 bg-ulc-warning-bg px-3 py-2 text-xs font-semibold leading-[17px] text-ulc-warning transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 dark:border-ulc-dark-warning/30 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning'

export const SMALL_DANGER_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-1.5 rounded-ulc-control border border-ulc-danger/30 bg-ulc-danger-bg px-3 py-2 text-xs font-semibold leading-[17px] text-ulc-danger transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 dark:border-ulc-dark-danger/30 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger'

export const SMALL_SUCCESS_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-1.5 rounded-ulc-control bg-ulc-primary px-3 py-2 text-xs font-semibold leading-[17px] text-white transition-colors hover:bg-ulc-primary-hover disabled:cursor-not-allowed disabled:opacity-60'

export function normalizeText(value) {
  return (value || '')
    .toString()
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

export function formatDate(value) {
  if (!value) return 'Chưa cập nhật'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Chưa cập nhật'
  return date.toLocaleDateString('vi-VN')
}

export function formatDateTime(value) {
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

export function formatMemberCapacity(currentMembers, maxMembers) {
  const safeMax = Number.isFinite(Number(maxMembers)) ? Number(maxMembers) : 0
  if (currentMembers === null || currentMembers === undefined) {
    return `Tối đa ${safeMax} thành viên`
  }
  return `${currentMembers}/${safeMax} thành viên`
}
