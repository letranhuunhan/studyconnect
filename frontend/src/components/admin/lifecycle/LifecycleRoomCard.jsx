import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Eye,
  Lock,
  LockOpen,
  RotateCcw,
  ShieldAlert,
  Users,
} from 'lucide-react'
import {
  ARCHIVED_RETENTION_DAYS,
  LIFECYCLE_ROOM_STATUS,
  LIFECYCLE_STATUS_LABELS,
  getArchiveRetentionInfo,
} from '../../../services/adminRoomLifecycleApi'
import ArchivedRetentionPanel from './ArchivedRetentionPanel'
import {
  MUTED_TEXT_CLASS,
  SMALL_DANGER_BUTTON_CLASS,
  SMALL_OUTLINE_BUTTON_CLASS,
  SMALL_SUCCESS_BUTTON_CLASS,
  SMALL_WARNING_BUTTON_CLASS,
  STATUS_BADGE_CLASSES,
  STRONG_TEXT_CLASS,
  formatDate,
  formatDateTime,
  formatMemberCapacity,
} from './lifecycleUtils'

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

/**
 * Thẻ hiển thị 1 phòng học quản trị kèm hành động Khóa / Mở khóa / Giải tán / Khôi phục.
 * Chỉ Admin trường (isSchoolAdmin) mới thấy nút Khôi phục phòng Archived (OPEN-12, AC-09).
 */
export default function LifecycleRoomCard({
  room,
  isSchoolAdmin,
  referenceTimeMs,
  onViewDetail,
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
  const retention = isArchived
    ? getArchiveRetentionInfo(room.archivedAt, referenceTimeMs)
    : null
  const isRestoreExpired = Boolean(
    retention?.hasArchivedAt && retention?.hasReachedMinimum,
  )

  return (
    <article className="ulc-card flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              className={`break-words text-lg font-semibold leading-6 ${STRONG_TEXT_CLASS}`}
            >
              {room.name}
            </h2>
          </div>
          <p className={`mt-1 break-words text-sm ${MUTED_TEXT_CLASS}`}>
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
          <dt className={`text-xs font-semibold ${MUTED_TEXT_CLASS}`}>
            Khoa phụ trách
          </dt>
          <dd className={`mt-0.5 break-words font-medium ${STRONG_TEXT_CLASS}`}>
            {room.departmentName}
            {room.departmentCode ? ` (${room.departmentCode})` : ''}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className={`text-xs font-semibold ${MUTED_TEXT_CLASS}`}>
            Trưởng nhóm
          </dt>
          <dd className={`mt-0.5 break-words font-medium ${STRONG_TEXT_CLASS}`}>
            {room.leaderName}
          </dd>
          {room.leaderEmail && (
            <dd className={`truncate text-xs ${MUTED_TEXT_CLASS}`}>
              {room.leaderEmail}
            </dd>
          )}
        </div>
        <div className="min-w-0">
          <dt className={`text-xs font-semibold ${MUTED_TEXT_CLASS}`}>
            {room.currentMembers == null ? 'Quy mô phòng' : 'Sĩ số hiện tại'}
          </dt>
          <dd
            className={`mt-0.5 inline-flex items-center gap-1.5 font-medium ${STRONG_TEXT_CLASS}`}
          >
            <Users className="h-4 w-4 shrink-0 text-ulc-secondary dark:text-ulc-dark-secondary" />
            {formatMemberCapacity(room.currentMembers, room.maxMembers)}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className={`text-xs font-semibold ${MUTED_TEXT_CLASS}`}>
            Tương tác hợp lệ gần nhất
          </dt>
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
            <p className={`break-words ${STRONG_TEXT_CLASS}`}>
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
          <span className={`break-words ${STRONG_TEXT_CLASS}`}>
            Đã được Admin trường khôi phục ngày{' '}
            <strong>{formatDateTime(room.restoredAt)}</strong>
            {room.restoreReason ? ` — Ghi chú: ${room.restoreReason}` : ''}
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ulc-border pt-3 dark:border-ulc-dark-border">
        <span className={`text-xs ${MUTED_TEXT_CLASS}`}>
          Mã phòng:{' '}
          <code className="font-mono">
            {String(room.groupId || '').slice(0, 13)}…
          </code>
        </span>

        <div className="flex flex-wrap items-center gap-2">
          {onViewDetail && (
            <button
              type="button"
              onClick={() => onViewDetail(room)}
              className={SMALL_OUTLINE_BUTTON_CLASS}
            >
              <Eye className="h-3.5 w-3.5" />
              {isArchived ? 'Xem dữ liệu lưu trữ' : 'Xem chi tiết'}
            </button>
          )}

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
            <div className="flex flex-wrap items-center justify-end gap-2">
              {isRestoreExpired && (
                <span className="inline-flex items-center gap-1.5 rounded-ulc-sm bg-ulc-muted px-3 py-1.5 text-xs font-medium text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                  Đã quá thời hạn {ARCHIVED_RETENTION_DAYS} ngày, không thể khôi phục
                </span>
              )}
              <button
                type="button"
                disabled={isRestoreExpired}
                title={
                  isRestoreExpired
                    ? `Phòng đã quá thời hạn lưu trữ ${ARCHIVED_RETENTION_DAYS} ngày, không thể khôi phục`
                    : 'Khôi phục phòng đã lưu trữ'
                }
                onClick={() => onRestore(room)}
                className={SMALL_SUCCESS_BUTTON_CLASS}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Khôi phục phòng
              </button>
            </div>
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
