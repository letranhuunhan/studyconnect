import { ROOM_STATUS } from '../../services/roomApi'

export const OUTLINE_DANGER_BTN_CLASS =
  'inline-flex items-center justify-center gap-1.5 rounded-ulc-control border border-ulc-danger/75 bg-ulc-surface px-3.5 py-2 text-xs font-semibold leading-4 text-ulc-danger transition-colors hover:bg-ulc-danger-bg focus:outline-none focus:ring-2 focus:ring-ulc-danger/25 disabled:cursor-not-allowed disabled:opacity-60 dark:border-ulc-dark-danger/60 dark:bg-transparent dark:text-ulc-dark-danger dark:hover:bg-ulc-dark-danger-bg/55 dark:focus:ring-ulc-dark-danger/25'

export const OUTLINE_NEUTRAL_BTN_CLASS =
  'inline-flex items-center justify-center gap-1.5 rounded-ulc-control border border-ulc-border bg-ulc-surface px-3.5 py-2 text-xs font-semibold leading-4 text-ulc-text transition-colors hover:bg-ulc-muted focus:outline-none focus:ring-2 focus:ring-ulc-primary/20 disabled:cursor-not-allowed disabled:opacity-60 dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-text dark:hover:bg-ulc-dark-muted dark:focus:ring-ulc-dark-accent/20'

// Thông điệp hiển thị rõ ràng cho các trạng thái phòng không thể tham gia (AC-09, OPEN-12)
export const BLOCKED_ROOM_STATUS_META = {
  [ROOM_STATUS.LOCKED]: {
    badge: 'Phòng đang tạm khóa',
    title: 'Phòng học này đang bị tạm khóa',
    description:
      'Quản trị viên đã tạm khóa phòng học này để kiểm tra nội quy. Các thao tác tham gia phòng và đăng ký danh sách chờ hiện tạm ngừng.',
    tone: 'warning',
  },
  [ROOM_STATUS.ARCHIVED]: {
    badge: 'Phòng đã lưu trữ',
    title: 'Phòng học đã được lưu trữ',
    description:
      'Phòng học đã kết thúc hoạt động hoặc không còn thành viên nên đã chuyển sang trạng thái Lưu trữ (Archived) và không còn nhận thành viên mới.',
    tone: 'neutral',
  },
  [ROOM_STATUS.REJECTED]: {
    badge: 'Yêu cầu bị từ chối',
    title: 'Phòng học không được phê duyệt',
    description:
      'Yêu cầu mở phòng học này đã bị quản trị viên từ chối nên phòng không hoạt động công khai và không thể tham gia.',
    tone: 'danger',
  },
}

export function formatDateTime(isoString) {
  if (!isoString) return '—'
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(isoString))
  } catch {
    return '—'
  }
}

export function formatCountdown(remainingMs) {
  const safeSeconds = Math.max(0, Math.floor(remainingMs / 1000))
  const hours = Math.floor(safeSeconds / 3600)
  const minutes = Math.floor((safeSeconds % 3600) / 60)
  const seconds = safeSeconds % 60
  return [hours, minutes, seconds]
    .map((unit) => String(unit).padStart(2, '0'))
    .join(':')
}

export function getInitials(fullName) {
  const parts = (fullName || 'SV').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export async function copyTextToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return true
  }
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  const ok = document.execCommand('copy')
  document.body.removeChild(textarea)
  return ok
}
