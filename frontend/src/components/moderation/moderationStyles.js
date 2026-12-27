import { REPORT_STATUS } from '../../services/reportApi'

// [T-34] Class & tiện ích dùng chung cho màn Báo cáo vi phạm / Hàng đợi kiểm duyệt (token ULC, Light/Dark)

export const MUTED_TEXT_CLASS = 'text-ulc-secondary dark:text-ulc-dark-secondary'
export const STRONG_TEXT_CLASS = 'text-ulc-text dark:text-ulc-dark-text'
export const ERROR_TEXT_CLASS = 'text-sm text-ulc-danger dark:text-ulc-dark-danger'
export const SMALL_BUTTON_CLASS =
  'inline-flex items-center justify-center rounded-ulc-control border border-ulc-border px-3 py-1.5 text-xs font-semibold text-ulc-text transition-colors hover:bg-ulc-muted disabled:cursor-not-allowed disabled:opacity-60 dark:border-ulc-dark-border dark:text-ulc-dark-text dark:hover:bg-ulc-dark-muted'
export const DANGER_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-2 rounded-ulc-control bg-ulc-danger-solid px-[18px] py-3 text-sm font-semibold leading-[19px] text-white transition-colors hover:bg-ulc-danger focus:outline-none focus:ring-2 focus:ring-ulc-danger/40 disabled:cursor-not-allowed disabled:opacity-60'
export const NOTICE_CLASS =
  'ulc-card flex items-center justify-between gap-3 border-ulc-success bg-ulc-success-bg px-4 py-3 text-sm text-ulc-success dark:border-ulc-dark-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success'

const NEUTRAL_BADGE = 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary'
export const STATUS_BADGE_CLASS = {
  [REPORT_STATUS.NEW]: 'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent',
  [REPORT_STATUS.IN_REVIEW]: 'bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning',
  [REPORT_STATUS.ESCALATED]: 'bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger',
  [REPORT_STATUS.RESOLVED]: 'bg-ulc-success-bg text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success',
  [REPORT_STATUS.REJECTED]: NEUTRAL_BADGE,
  neutral: NEUTRAL_BADGE,
}

export const ACTION_LABELS = {
  CLAIM: 'Tiếp nhận',
  ESCALATE: 'Chuyển cấp',
  RESOLVE: 'Kết luận vi phạm',
  REJECT: 'Bác bỏ',
}

export function formatDateTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('vi-VN')
}

export function formatBytes(value) {
  const bytes = Number(value)
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
