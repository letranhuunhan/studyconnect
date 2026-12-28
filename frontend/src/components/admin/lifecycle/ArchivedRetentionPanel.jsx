import { Calendar, Clock, ShieldBan } from 'lucide-react'
import {
  ARCHIVED_RETENTION_DAYS,
  ARCHIVE_SOURCE,
  getArchiveRetentionInfo,
} from '../../../services/adminRoomLifecycleApi'
import {
  MUTED_TEXT_CLASS,
  STRONG_TEXT_CLASS,
  formatDate,
  formatDateTime,
} from './lifecycleUtils'

/**
 * [OPEN-12 / AC-09 / BR-13] Khối hiển thị thông tin lưu trữ tối thiểu 90 ngày cho phòng Archived.
 */
export default function ArchivedRetentionPanel({ room, referenceTimeMs }) {
  const retention = getArchiveRetentionInfo(room.archivedAt, referenceTimeMs)
  const sourceLabel =
    room.archiveSource === ARCHIVE_SOURCE.AUTO_INACTIVE
      ? 'Tự động lưu trữ (không hoạt động 14 + 7 ngày)'
      : room.archiveSource === ARCHIVE_SOURCE.ADMIN_DISSOLVED
        ? 'Giải tán bởi quản trị viên'
        : 'Đã chuyển lưu trữ'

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
        {retention.hasArchivedAt && (
          <span
            className={`inline-flex items-center gap-1 text-xs font-medium ${MUTED_TEXT_CLASS}`}
          >
            <Calendar className="h-3.5 w-3.5" />
            Ngày giải tán/lưu trữ:{' '}
            <strong className={STRONG_TEXT_CLASS}>
              {formatDateTime(room.archivedAt)}
            </strong>
          </span>
        )}
      </div>

      <p className={`break-words text-sm ${STRONG_TEXT_CLASS}`}>
        <span className="font-semibold">Lý do giải tán / lưu trữ: </span>
        {room.archiveReason || 'Không có ghi chú lý do chi tiết.'}
      </p>

      {retention.hasArchivedAt ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span
              className={`inline-flex items-center gap-1 font-semibold ${STRONG_TEXT_CLASS}`}
            >
              <Clock className="h-3.5 w-3.5 text-ulc-primary dark:text-ulc-dark-accent" />
              Chính sách lưu trữ tối thiểu {ARCHIVED_RETENTION_DAYS} ngày (OPEN-12)
            </span>
            <span className={`font-semibold ${STRONG_TEXT_CLASS}`}>
              {retention.hasReachedMinimum
                ? `Đã lưu ${retention.elapsedDays} ngày · Đã quá thời hạn khôi phục ${ARCHIVED_RETENTION_DAYS} ngày`
                : `Đã lưu ${retention.elapsedDays}/${ARCHIVED_RETENTION_DAYS} ngày · Còn ${retention.remainingDays} ngày`}
            </span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={Math.min(
              retention.elapsedDays,
              ARCHIVED_RETENTION_DAYS,
            )}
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
      ) : (
        <div className="flex flex-col gap-1 rounded-ulc-sm border border-ulc-border/70 bg-ulc-surface/80 px-3 py-2.5 text-xs dark:border-ulc-dark-border/70 dark:bg-ulc-dark-surface/80">
          <span
            className={`inline-flex items-center gap-1.5 font-semibold ${STRONG_TEXT_CLASS}`}
          >
            <Clock className="h-3.5 w-3.5 shrink-0 text-ulc-primary dark:text-ulc-dark-accent" />
            Chưa có mốc ngày lưu trữ từ hệ thống
          </span>
          <span className={MUTED_TEXT_CLASS}>
            Phòng áp dụng chính sách bảo toàn dữ liệu tối thiểu{' '}
            {ARCHIVED_RETENTION_DAYS} ngày (OPEN-12). Dữ liệu chỉ mở cho quản
            trị viên tra cứu theo thẩm quyền.
          </span>
        </div>
      )}
    </div>
  )
}
