import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Eye,
  Lock,
  RotateCcw,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react'
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import {
  ARCHIVED_RETENTION_DAYS,
  LIFECYCLE_ROOM_STATUS,
  LIFECYCLE_STATUS_LABELS,
  getArchiveRetentionInfo,
} from '../../../services/adminRoomLifecycleApi'
import ArchivedRetentionPanel from './ArchivedRetentionPanel'
import {
  MUTED_TEXT_CLASS,
  STATUS_BADGE_CLASSES,
  STRONG_TEXT_CLASS,
  formatDateTime,
  formatMemberCapacity,
} from './lifecycleUtils'

function DetailItem({ label, value, subValue, mono = false }) {
  return (
    <div className="min-w-0 rounded-ulc-sm border border-ulc-border/80 bg-ulc-muted/60 px-3.5 py-2.5 dark:border-ulc-dark-border/80 dark:bg-ulc-dark-muted/70">
      <dt className={`text-xs font-semibold ${MUTED_TEXT_CLASS}`}>{label}</dt>
      <dd
        className={[
          'mt-1 break-words text-sm font-medium',
          STRONG_TEXT_CLASS,
          mono ? 'break-all font-mono text-xs' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {value}
      </dd>
      {subValue && (
        <dd className={`mt-0.5 break-all text-xs ${MUTED_TEXT_CLASS}`}>
          {subValue}
        </dd>
      )}
    </div>
  )
}

/**
 * [AC-09] Modal xem chi tiết / đối chiếu dữ liệu lưu trữ phòng học cho Admin trước khi khôi phục hoặc thao tác.
 */
export default function RoomArchiveDetailModal({
  room,
  isSchoolAdmin,
  referenceTimeMs,
  onClose,
  onRestore,
}) {
  useEffect(() => {
    if (!room) return undefined

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [room, onClose])

  if (!room || typeof document === 'undefined') {
    return null
  }

  const isLocked = room.status === LIFECYCLE_ROOM_STATUS.LOCKED
  const isArchived = room.status === LIFECYCLE_ROOM_STATUS.ARCHIVED
  const isActiveOrFull =
    room.status === LIFECYCLE_ROOM_STATUS.ACTIVE ||
    room.status === LIFECYCLE_ROOM_STATUS.FULL

  const retention = isArchived
    ? getArchiveRetentionInfo(room.archivedAt, referenceTimeMs)
    : null
  const isRestoreExpired = Boolean(
    retention?.hasArchivedAt && retention?.hasReachedMinimum,
  )

  const departmentLabel = room.departmentCode
    ? `${room.departmentName} (${room.departmentCode})`
    : room.departmentName || 'Chưa gán khoa'
  const privacyLabel =
    room.privacy === 'Private' ? 'Riêng tư (Private)' : 'Công khai (Public)'
  const approvalLabel = room.requireApproval
    ? 'Có — Cần Trưởng nhóm duyệt'
    : 'Không — Tham gia tự do'

  const showLockInfo = isLocked || Boolean(room.lockedAt || room.lockReason)
  const showArchiveInfo =
    isArchived || Boolean(room.archivedAt || room.archiveReason)
  const showRestoreInfo = Boolean(room.restoredAt || room.restoreReason)

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="room-archive-detail-title"
    >
      <div
        className="absolute inset-0 bg-[rgba(5,9,18,0.52)] dark:bg-[rgba(5,9,18,0.75)]"
        onClick={onClose}
      />

      <div className="ulc-card relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col gap-5 overflow-y-auto p-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-ulc-border pb-4 dark:border-ulc-dark-border">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-accent-soft px-2.5 py-1 text-xs font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                {isArchived ? (
                  <Archive className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
                {isArchived
                  ? 'Dữ liệu lưu trữ phòng học (AC-09)'
                  : 'Chi tiết phòng học'}
              </span>
              <span
                className={`inline-flex items-center whitespace-nowrap rounded-ulc-badge px-2.5 py-1 text-xs font-semibold ${
                  STATUS_BADGE_CLASSES[room.status] ||
                  'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
                }`}
              >
                {LIFECYCLE_STATUS_LABELS[room.status] || room.status}
              </span>
            </div>

            <h2
              id="room-archive-detail-title"
              className={`mt-2.5 break-words text-xl font-bold leading-7 ${STRONG_TEXT_CLASS}`}
            >
              {room.name}
            </h2>

            {room.groupId && (
              <p className={`mt-1 break-all text-xs ${MUTED_TEXT_CLASS}`}>
                Mã phòng:{' '}
                <code className="font-mono text-ulc-text dark:text-ulc-dark-text">
                  {room.groupId}
                </code>
              </p>
            )}
          </div>

          <button
            type="button"
            aria-label="Đóng chi tiết phòng học"
            onClick={onClose}
            className="shrink-0 rounded-ulc-sm p-1.5 text-ulc-secondary transition-colors hover:bg-ulc-muted hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted dark:hover:text-ulc-dark-text"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Cảnh báo 14 ngày không tương tác (nếu có) */}
        {isActiveOrFull && room.inactivityWarnedAt && (
          <div className="flex items-start gap-2.5 rounded-ulc-md border border-ulc-warning/30 bg-ulc-warning-bg/70 px-3.5 py-3 text-xs dark:border-ulc-dark-warning/30 dark:bg-ulc-dark-warning-bg/50">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-ulc-warning dark:text-ulc-dark-warning" />
            <div className="min-w-0">
              <p className="font-semibold text-ulc-warning dark:text-ulc-dark-warning">
                Đã gửi cảnh báo 14 ngày không tương tác
              </p>
              <p className={`mt-0.5 break-words ${STRONG_TEXT_CLASS}`}>
                Thời điểm cảnh báo: {formatDateTime(room.inactivityWarnedAt)}
              </p>
            </div>
          </div>
        )}

        {/* Thông tin Khóa phòng (nếu có) */}
        {showLockInfo && (
          <section
            aria-label="Thông tin khóa phòng"
            className="flex flex-col gap-1.5 rounded-ulc-md border border-ulc-warning/30 bg-ulc-warning-bg/70 px-4 py-3 text-sm dark:border-ulc-dark-warning/30 dark:bg-ulc-dark-warning-bg/50"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-ulc-warning dark:text-ulc-dark-warning">
                <Lock className="h-4 w-4 shrink-0" />
                Thông tin tạm khóa phòng
              </span>
              {room.lockedAt && (
                <span className={`text-xs ${MUTED_TEXT_CLASS}`}>
                  Khóa lúc {formatDateTime(room.lockedAt)}
                </span>
              )}
            </div>
            <p className={`break-words text-sm ${STRONG_TEXT_CLASS}`}>
              <span className="font-semibold">Lý do khóa: </span>
              {room.lockReason || 'Chưa có ghi chú lý do chi tiết từ hệ thống.'}
            </p>
          </section>
        )}

        {/* Thông tin Lưu trữ Archived (nếu có) */}
        {showArchiveInfo && (
          <section aria-label="Thông tin lưu trữ phòng">
            <ArchivedRetentionPanel
              room={room}
              referenceTimeMs={referenceTimeMs}
            />
          </section>
        )}

        {/* Thông tin Khôi phục (nếu có) */}
        {showRestoreInfo && (
          <section
            aria-label="Thông tin khôi phục phòng"
            className="flex flex-col gap-1 rounded-ulc-md border border-ulc-success/30 bg-ulc-success-bg/70 px-4 py-3 text-sm dark:border-ulc-dark-success/30 dark:bg-ulc-dark-success-bg/50"
          >
            <div className="flex flex-wrap items-center gap-2 font-semibold text-ulc-success dark:text-ulc-dark-success">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Đã được Admin trường khôi phục
            </div>
            {room.restoredAt && (
              <p className={`text-xs ${MUTED_TEXT_CLASS}`}>
                Thời điểm khôi phục:{' '}
                <strong className={STRONG_TEXT_CLASS}>
                  {formatDateTime(room.restoredAt)}
                </strong>
              </p>
            )}
            {room.restoreReason && (
              <p className={`break-words text-sm ${STRONG_TEXT_CLASS}`}>
                <span className="font-semibold">Ghi chú khôi phục: </span>
                {room.restoreReason}
              </p>
            )}
          </section>
        )}

        {/* Thông tin cơ bản & học vụ */}
        <section aria-label="Thông tin chi tiết phòng học" className="flex flex-col gap-3">
          <h3 className={`text-sm font-bold ${STRONG_TEXT_CLASS}`}>
            Thông tin học vụ &amp; cấu hình phòng
          </h3>
          <dl className="grid gap-3 sm:grid-cols-2">
            <DetailItem label="Khoa" value={departmentLabel} />
            <DetailItem
              label="Ngành"
              value={room.major || 'Chưa cập nhật'}
            />
            <DetailItem
              label="Môn học"
              value={room.subjectName || 'Chưa cập nhật'}
            />
            <DetailItem
              label="Loại nhóm"
              value={room.groupType || 'Chưa cập nhật'}
            />
            <DetailItem label="Quyền riêng tư" value={privacyLabel} />
            <DetailItem label="Yêu cầu duyệt thành viên" value={approvalLabel} />
            <div className="min-w-0 rounded-ulc-sm border border-ulc-border/80 bg-ulc-muted/60 px-3.5 py-2.5 dark:border-ulc-dark-border/80 dark:bg-ulc-dark-muted/70">
              <dt className={`text-xs font-semibold ${MUTED_TEXT_CLASS}`}>
                Sĩ số
              </dt>
              <dd
                className={`mt-1 inline-flex items-center gap-1.5 break-words text-sm font-medium ${STRONG_TEXT_CLASS}`}
              >
                <Users className="h-4 w-4 shrink-0 text-ulc-secondary dark:text-ulc-dark-secondary" />
                {formatMemberCapacity(room.currentMembers, room.maxMembers)}
              </dd>
            </div>
            <DetailItem
              label="Trưởng nhóm"
              value={room.leaderName || 'Chưa rõ'}
              subValue={room.leaderEmail || 'Chưa có email liên hệ'}
            />
            <DetailItem
              label="Ngày tạo"
              value={formatDateTime(room.createdAt)}
            />
            <DetailItem
              label="Cập nhật gần nhất"
              value={formatDateTime(room.updatedAt)}
            />
          </dl>
        </section>

        {/* Mô tả & Mục tiêu học tập */}
        <section aria-label="Mô tả và mục tiêu học tập" className="flex flex-col gap-3">
          <div className="rounded-ulc-md border border-ulc-border bg-ulc-muted/50 p-4 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/60">
            <h3 className={`text-xs font-bold uppercase tracking-wide ${MUTED_TEXT_CLASS}`}>
              Mục tiêu học tập
            </h3>
            <p
              className={`mt-1.5 whitespace-pre-line break-words text-sm leading-6 ${STRONG_TEXT_CLASS}`}
            >
              {room.purpose || 'Chưa cập nhật mục tiêu học tập.'}
            </p>
          </div>

          <div className="rounded-ulc-md border border-ulc-border bg-ulc-muted/50 p-4 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/60">
            <h3 className={`text-xs font-bold uppercase tracking-wide ${MUTED_TEXT_CLASS}`}>
              Mô tả phòng học
            </h3>
            <p
              className={`mt-1.5 whitespace-pre-line break-words text-sm leading-6 ${STRONG_TEXT_CLASS}`}
            >
              {room.description || 'Chưa có mô tả chi tiết cho phòng học này.'}
            </p>
          </div>
        </section>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ulc-border pt-4 dark:border-ulc-dark-border">
          <div className="min-w-0 flex-1">
            {isArchived && !isSchoolAdmin && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                Chỉ Admin trường mới có quyền khôi phục phòng đã lưu trữ.
              </span>
            )}
            {isArchived && isSchoolAdmin && isRestoreExpired && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                Phòng đã quá thời hạn {ARCHIVED_RETENTION_DAYS} ngày, không thể
                khôi phục.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {isArchived && isSchoolAdmin && onRestore && (
              <button
                type="button"
                disabled={isRestoreExpired}
                onClick={() => onRestore(room)}
                className="ulc-btn-primary"
              >
                <RotateCcw className="h-4 w-4" />
                Khôi phục phòng
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="ulc-btn-secondary"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
