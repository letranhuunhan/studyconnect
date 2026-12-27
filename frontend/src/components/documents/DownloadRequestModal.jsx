import { AlertCircle, Loader2, Send } from 'lucide-react'
import { OUTLINE_NEUTRAL_BTN_CLASS } from './documentUtils'

/**
 * [FR-FILE-04 / BR-14 / AC-08] Modal gửi yêu cầu xin tải tệp gốc tới Chủ sở hữu tệp.
 */
export default function DownloadRequestModal({
  targetDoc,
  reason,
  error,
  busyKey,
  onReasonChange,
  onClose,
  onSubmit,
}) {
  if (!targetDoc) return null

  const isSubmitting = busyKey === 'request'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="request-download-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(17,29,53,0.5)] p-4 backdrop-blur-[1px] dark:bg-[rgba(5,9,18,0.76)]"
      onClick={() => {
        if (!isSubmitting) onClose()
      }}
    >
      <div
        className="w-full max-w-md rounded-ulc-lg border border-ulc-border bg-ulc-surface p-6 shadow-2xl dark:border-ulc-dark-border dark:bg-ulc-dark-surface"
        onClick={(event) => event.stopPropagation()}
      >
        <h2
          id="request-download-modal-title"
          className="text-lg font-bold text-ulc-text dark:text-ulc-dark-text"
        >
          Gửi yêu cầu tải tài liệu gốc
        </h2>
        <p className="mt-1.5 text-xs leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
          Tài liệu:{' '}
          <strong className="font-semibold text-ulc-text dark:text-ulc-dark-text">
            {targetDoc.title || targetDoc.fileName}
          </strong>{' '}
          (Chủ sở hữu: {targetDoc.ownerName}).
        </p>

        <form onSubmit={onSubmit} className="mt-4 flex flex-col gap-3.5">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="download-request-reason"
              className="text-xs font-semibold text-ulc-text dark:text-ulc-dark-text"
            >
              Lý do xin tải (không bắt buộc)
            </label>
            <textarea
              id="download-request-reason"
              rows={3}
              maxLength={300}
              value={reason}
              onChange={(event) => onReasonChange(event.target.value)}
              placeholder="VD: Em cần tải về để in ôn tập trước buổi thảo luận cuối tuần..."
              className="ulc-input resize-none py-2.5 text-xs"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-ulc-sm border border-ulc-danger/45 bg-ulc-danger-bg px-3 py-2 text-xs text-ulc-danger dark:border-ulc-dark-danger/45 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <p className="text-[11px] leading-[16px] text-ulc-secondary dark:text-ulc-dark-secondary">
            Sau khi <strong>Chủ sở hữu tài liệu</strong> chấp thuận, nút{' '}
            <strong>Tải xuống</strong> sẽ xuất hiện ngay trên mục tài liệu này
            (BR-14 / FR-FILE-05).
          </p>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className={OUTLINE_NEUTRAL_BTN_CLASS}
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={Boolean(busyKey)}
              className="ulc-btn-primary py-2 text-xs"
            >
              {isSubmitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>Gửi yêu cầu</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
