import { AlertTriangle, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  ARCHIVED_RETENTION_DAYS,
  MAX_REASON_LENGTH,
  MAX_RESTORE_REASON_LENGTH,
  MIN_REASON_LENGTH,
} from '../../../services/adminRoomLifecycleApi'
import {
  DANGER_BUTTON_CLASS,
  MUTED_TEXT_CLASS,
  STRONG_TEXT_CLASS,
  formatMemberCapacity,
} from './lifecycleUtils'

const CALLOUT_CLASS_BY_TONE = {
  danger:
    'border-ulc-danger/30 bg-ulc-danger-bg text-ulc-danger dark:border-ulc-dark-danger/30 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger',
  warning:
    'border-ulc-warning/30 bg-ulc-warning-bg text-ulc-warning dark:border-ulc-dark-warning/30 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning',
  success:
    'border-ulc-success/30 bg-ulc-success-bg text-ulc-success dark:border-ulc-dark-success/30 dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success',
  info: 'border-ulc-primary/25 bg-ulc-accent-soft text-ulc-primary dark:border-ulc-dark-accent/25 dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent',
}

/**
 * Modal xác nhận thao tác Khóa / Mở khóa / Giải tán -> Archived / Khôi phục phòng học (OPEN-12, AC-09, BR-13).
 */
export default function LifecycleActionModal({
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
        dialog.room.currentMembers == null
          ? 'Hệ thống sẽ tự khôi phục phòng về trạng thái Hoạt động (hoặc Đầy nếu đủ sĩ số) và thành viên có thể tiếp tục tương tác bình thường.'
          : `Phòng sẽ mở lại trạng thái ${
              dialog.room.currentMembers >= dialog.room.maxMembers
                ? 'Đầy (Full)'
                : 'Hoạt động (Active)'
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
        dialog.room.currentMembers == null
          ? 'Hệ thống sẽ tự khôi phục phòng từ Archived về trạng thái Hoạt động (hoặc Đầy nếu đủ sĩ số) để các thành viên tiếp tục học tập.'
          : `Phòng sẽ chuyển từ Archived trở lại trạng thái ${
              dialog.room.currentMembers >= dialog.room.maxMembers
                ? 'Đầy (Full)'
                : 'Hoạt động (Active)'
            } để các thành viên tiếp tục học tập.`,
        'Hệ thống sẽ đặt lại mốc tương tác hợp lệ (reset bộ đếm 14 ngày không hoạt động) và ghi nhận vào AuditLog.',
      ],
    },
  }

  const config = configByType[dialog.type]
  const maxReasonLength =
    dialog.type === 'restore' ? MAX_RESTORE_REASON_LENGTH : MAX_REASON_LENGTH
  const isTooShort =
    config.reasonRequired &&
    trimmed.length > 0 &&
    trimmed.length < MIN_REASON_LENGTH
  const isTooLong = trimmed.length > maxReasonLength
  const canSubmit =
    !isSubmitting &&
    !isTooLong &&
    (!config.reasonRequired || trimmed.length >= MIN_REASON_LENGTH)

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
          <div className="min-w-0 flex-1">
            <h2
              id="lifecycle-modal-title"
              className={`text-lg font-bold leading-6 ${STRONG_TEXT_CLASS}`}
            >
              {config.title}
            </h2>
            <p className={`mt-1 break-words text-sm ${MUTED_TEXT_CLASS}`}>
              Phòng:{' '}
              <strong className={STRONG_TEXT_CLASS}>{dialog.room.name}</strong>
              {' · '}
              {dialog.room.departmentName}
              {' · '}
              {formatMemberCapacity(
                dialog.room.currentMembers,
                dialog.room.maxMembers,
              )}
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
            CALLOUT_CLASS_BY_TONE[config.warningTone]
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
            <span className={`font-semibold ${STRONG_TEXT_CLASS}`}>
              Lý do khóa trước đó:{' '}
            </span>
            <span className={`break-words ${MUTED_TEXT_CLASS}`}>
              {dialog.room.lockReason}
            </span>
          </div>
        )}

        {dialog.type === 'restore' && dialog.room.archiveReason && (
          <div className="rounded-ulc-md border border-ulc-border bg-ulc-muted px-3.5 py-2.5 text-xs dark:border-ulc-dark-border dark:bg-ulc-dark-muted">
            <span className={`font-semibold ${STRONG_TEXT_CLASS}`}>
              Lý do lưu trữ trước đó:{' '}
            </span>
            <span className={`break-words ${MUTED_TEXT_CLASS}`}>
              {dialog.room.archiveReason}
            </span>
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
              {reason.length}/{maxReasonLength}
            </span>
          </div>
          <textarea
            id="lifecycle-action-reason"
            rows={4}
            maxLength={maxReasonLength}
            value={reason}
            disabled={isSubmitting}
            onChange={(event) => setReason(event.target.value)}
            placeholder={config.placeholder}
            className="ulc-input resize-y"
          />
          {isTooShort && (
            <p className="text-xs text-ulc-danger dark:text-ulc-dark-danger">
              Vui lòng nhập tối thiểu {MIN_REASON_LENGTH} ký tự để ghi nhận đầy
              đủ vào AuditLog.
            </p>
          )}
          {isTooLong && (
            <p className="text-xs text-ulc-danger dark:text-ulc-dark-danger">
              Lý do không được vượt quá {maxReasonLength} ký tự.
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
