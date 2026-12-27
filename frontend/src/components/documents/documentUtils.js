import { File, FileImage, FileText } from 'lucide-react'
import {
  DOWNLOAD_REQUEST_STATUS,
  MOCK_VIEWER_ROLES,
  getDocumentKind,
} from '../../services/documentApi'

export const FILE_TYPE_FILTERS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'pdf', label: 'PDF' },
  { value: 'docx', label: 'DOCX' },
  { value: 'image', label: 'Ảnh' },
]

export const ROLE_SIMULATOR_OPTIONS = [
  { value: MOCK_VIEWER_ROLES.ACTUAL, label: 'Thực tế theo phòng' },
  { value: MOCK_VIEWER_ROLES.LEADER_OWNER, label: 'Chủ tài liệu (Trưởng nhóm)' },
  { value: MOCK_VIEWER_ROLES.VICE_LEADER, label: 'Chủ tài liệu khác (Phó nhóm)' },
  { value: MOCK_VIEWER_ROLES.MEMBER, label: 'Thành viên thường' },
  { value: MOCK_VIEWER_ROLES.LEFT_MEMBER, label: 'Đã rời phòng' },
]

export const OUTLINE_NEUTRAL_BTN_CLASS =
  'inline-flex items-center justify-center gap-1.5 rounded-ulc-sm border border-ulc-border bg-ulc-surface px-3 py-1.5 text-xs font-semibold leading-4 text-ulc-text transition-colors hover:bg-ulc-muted focus:outline-none focus:ring-2 focus:ring-ulc-primary/20 disabled:cursor-not-allowed disabled:opacity-55 dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-text dark:hover:bg-ulc-dark-muted dark:focus:ring-ulc-dark-accent/20'

export const OUTLINE_SUCCESS_BTN_CLASS =
  'inline-flex items-center justify-center gap-1.5 rounded-ulc-sm border border-ulc-success/55 bg-ulc-success-bg px-3 py-1.5 text-xs font-semibold leading-4 text-ulc-success transition-colors hover:bg-ulc-success/15 focus:outline-none focus:ring-2 focus:ring-ulc-success/25 disabled:cursor-not-allowed disabled:opacity-55 dark:border-ulc-dark-success/45 dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success dark:hover:bg-ulc-dark-success/20'

export const OUTLINE_DANGER_BTN_CLASS =
  'inline-flex items-center justify-center gap-1.5 rounded-ulc-sm border border-ulc-danger/70 bg-ulc-surface px-3 py-1.5 text-xs font-semibold leading-4 text-ulc-danger transition-colors hover:bg-ulc-danger-bg focus:outline-none focus:ring-2 focus:ring-ulc-danger/25 disabled:cursor-not-allowed disabled:opacity-50 dark:border-ulc-dark-danger/60 dark:bg-transparent dark:text-ulc-dark-danger dark:hover:bg-ulc-dark-danger-bg/55'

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

export function getInitials(fullName) {
  const parts = (fullName || 'SV').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export function getFileTypeMeta(mimeType, fileName) {
  const kind = getDocumentKind(mimeType, fileName)
  if (kind === 'pdf') {
    return {
      kind,
      label: 'PDF',
      Icon: FileText,
      tileClass:
        'bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger',
    }
  }
  if (kind === 'docx') {
    return {
      kind,
      label: 'DOCX',
      Icon: FileText,
      tileClass:
        'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent',
    }
  }
  if (kind === 'image') {
    return {
      kind,
      label: 'Ảnh',
      Icon: FileImage,
      tileClass:
        'bg-ulc-success-bg text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success',
    }
  }
  return {
    kind: 'other',
    label: 'Tệp',
    Icon: File,
    tileClass:
      'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
  }
}

export function getDownloadStatusBadge(status) {
  switch (status) {
    case DOWNLOAD_REQUEST_STATUS.OWNER:
      return {
        label: 'Chủ sở hữu',
        className:
          'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent',
      }
    case DOWNLOAD_REQUEST_STATUS.APPROVED:
      return {
        label: 'Đã duyệt tải',
        className:
          'bg-ulc-success-bg text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success',
      }
    case DOWNLOAD_REQUEST_STATUS.PENDING:
      return {
        label: 'Chờ duyệt tải',
        className:
          'bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning',
      }
    case DOWNLOAD_REQUEST_STATUS.REJECTED:
      return {
        label: 'Bị từ chối',
        className:
          'bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger',
      }
    case DOWNLOAD_REQUEST_STATUS.REVOKED:
      return {
        label: 'Đã thu hồi quyền',
        className:
          'bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger',
      }
    case DOWNLOAD_REQUEST_STATUS.EXPIRED:
      return {
        label: 'Hết hạn quyền tải',
        className:
          'bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning',
      }
    default:
      return {
        label: 'Chỉ xem trước',
        className:
          'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
      }
  }
}
