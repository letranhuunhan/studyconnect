import { Loader2, Trash2, XCircle } from 'lucide-react'
import {
  OUTLINE_DANGER_BTN_CLASS,
  OUTLINE_NEUTRAL_BTN_CLASS,
} from './documentUtils'

/**
 * [OPEN-01 / BR-11 / FR-FILE-02] Modal xác nhận xóa mềm tài liệu (chủ sở hữu, trong 24 giờ, chưa ai được duyệt tải).
 */
export default function DeleteDocumentModal({
  targetDoc,
  busyKey,
  onClose,
  onConfirm,
}) {
  if (!targetDoc) return null

  const isDeleting = busyKey === 'delete'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-doc-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(17,29,53,0.45)] p-4 backdrop-blur-[1px] dark:bg-[rgba(5,9,18,0.72)]"
      onClick={() => {
        if (!isDeleting) onClose()
      }}
    >
      <div
        className="w-full max-w-[440px] rounded-ulc-lg border border-ulc-border bg-ulc-surface p-6 shadow-2xl dark:border-ulc-dark-border dark:bg-ulc-dark-surface"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 text-ulc-danger dark:text-ulc-dark-danger">
          <XCircle className="h-5 w-5 shrink-0" />
          <h2
            id="delete-doc-modal-title"
            className="text-lg font-bold leading-6 text-ulc-text dark:text-ulc-dark-text"
          >
            Xác nhận xóa tài liệu
          </h2>
        </div>

        <p className="mt-2.5 text-sm leading-[21px] text-ulc-secondary dark:text-ulc-dark-secondary">
          Bạn có chắc chắn muốn xóa tài liệu{' '}
          <strong className="font-semibold text-ulc-text dark:text-ulc-dark-text">
            {targetDoc.title || targetDoc.fileName}
          </strong>
          ?
        </p>

        <p className="mt-2 rounded-ulc-sm bg-ulc-muted/80 px-3 py-2 text-xs leading-[18px] text-ulc-secondary dark:bg-ulc-dark-muted/80 dark:text-ulc-dark-secondary">
          Tài liệu sẽ bị ẩn ngay khỏi danh sách tài liệu của phòng học
          (soft-delete), đồng thời hệ thống vẫn lưu lại thông tin lịch sử phục vụ
          kiểm duyệt khi cần (OPEN-01 / BR-11).
        </p>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            className={OUTLINE_NEUTRAL_BTN_CLASS}
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={Boolean(busyKey)}
            className={OUTLINE_DANGER_BTN_CLASS}
          >
            {isDeleting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" />
            )}
            <span>Xác nhận xóa tài liệu</span>
          </button>
        </div>
      </div>
    </div>
  )
}
