import { AlertCircle, CheckCircle2, Loader2, Upload, X } from 'lucide-react'
import {
  DOCUMENT_ACCEPT_ATTR,
  MAX_DOCUMENT_SIZE_MB,
  formatFileSize,
} from '../../services/documentApi'
import { OUTLINE_NEUTRAL_BTN_CLASS } from './documentUtils'

/**
 * [FR-FILE-01 / NFR-SEC-03] Modal tải tài liệu học tập lên phòng học.
 */
export default function UploadDocumentModal({
  isOpen,
  busyKey,
  selectedFile,
  uploadTitle,
  uploadDescription,
  uploadError,
  isDragActive,
  fileInputRef,
  onDragActiveChange,
  onSelectFile,
  onClearSelectedFile,
  onTitleChange,
  onDescriptionChange,
  onClose,
  onSubmit,
}) {
  if (!isOpen) return null

  const isUploading = busyKey === 'upload'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-doc-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(17,29,53,0.5)] p-4 backdrop-blur-[1px] dark:bg-[rgba(5,9,18,0.76)]"
      onClick={() => {
        if (!isUploading) onClose()
      }}
    >
      <div
        className="w-full max-w-lg rounded-ulc-lg border border-ulc-border bg-ulc-surface p-6 shadow-2xl dark:border-ulc-dark-border dark:bg-ulc-dark-surface"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="upload-doc-modal-title"
              className="text-lg font-bold text-ulc-text dark:text-ulc-dark-text"
            >
              Tải tài liệu học tập lên phòng
            </h2>
            <p className="mt-0.5 text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
              Chấp nhận .pdf, .docx và ảnh (.png, .jpg, .jpeg, .webp) · Dung
              lượng tối đa {MAX_DOCUMENT_SIZE_MB}MB.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isUploading}
            aria-label="Đóng hộp thoại tải tài liệu"
            className="rounded-ulc-sm p-1 text-ulc-secondary hover:bg-ulc-muted hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted dark:hover:text-ulc-dark-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="mt-4 flex flex-col gap-4">
          {/* Vùng kéo thả & chọn tệp */}
          <div
            onDragOver={(event) => {
              event.preventDefault()
              onDragActiveChange(true)
            }}
            onDragLeave={() => onDragActiveChange(false)}
            onDrop={(event) => {
              event.preventDefault()
              onDragActiveChange(false)
              const droppedFile = event.dataTransfer.files?.[0]
              if (droppedFile) onSelectFile(droppedFile)
            }}
            className={[
              'flex flex-col items-center justify-center gap-2 rounded-ulc-md border-2 border-dashed px-4 py-6 text-center transition-colors',
              isDragActive
                ? 'border-ulc-primary bg-ulc-accent-soft/50 dark:border-ulc-dark-accent dark:bg-ulc-dark-accent-soft/40'
                : 'border-ulc-border bg-ulc-muted/60 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/60',
            ].join(' ')}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={DOCUMENT_ACCEPT_ATTR}
              onChange={(event) =>
                onSelectFile(event.target.files?.[0] || null)
              }
              className="hidden"
              id="room-doc-file-input"
            />

            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
              <Upload className="h-5 w-5" />
            </div>

            <p className="text-xs font-semibold text-ulc-text dark:text-ulc-dark-text">
              Kéo thả tệp vào đây hoặc{' '}
              <label
                htmlFor="room-doc-file-input"
                className="cursor-pointer text-ulc-primary underline hover:text-ulc-primary-hover dark:text-ulc-dark-accent"
              >
                chọn từ thiết bị
              </label>
            </p>
            <p className="text-[11px] text-ulc-secondary dark:text-ulc-dark-secondary">
              PDF, DOCX, PNG, JPG, JPEG, WEBP · Tối đa {MAX_DOCUMENT_SIZE_MB}MB
            </p>
          </div>

          {/* Thông tin tệp đã chọn */}
          {selectedFile && (
            <div className="flex items-center justify-between gap-3 rounded-ulc-sm border border-ulc-success/35 bg-ulc-success-bg px-3.5 py-2.5 text-ulc-success dark:border-ulc-dark-success/35 dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success">
              <div className="flex min-w-0 items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold">
                    {selectedFile.name}
                  </p>
                  <p className="text-[11px] opacity-90">
                    {formatFileSize(selectedFile.size)} · Đã đạt kiểm tra định
                    dạng &amp; dung lượng
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClearSelectedFile}
                aria-label="Bỏ chọn tệp"
                className="rounded p-1 hover:bg-black/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Lỗi validation */}
          {uploadError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-ulc-sm border border-ulc-danger/45 bg-ulc-danger-bg px-3.5 py-2.5 text-xs text-ulc-danger dark:border-ulc-dark-danger/45 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{uploadError}</span>
            </div>
          )}

          {/* Tiêu đề & Mô tả tùy chọn */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="upload-doc-title"
              className="text-xs font-semibold text-ulc-text dark:text-ulc-dark-text"
            >
              Tiêu đề tài liệu (không bắt buộc)
            </label>
            <input
              id="upload-doc-title"
              type="text"
              maxLength={150}
              value={uploadTitle}
              onChange={(event) => onTitleChange(event.target.value)}
              placeholder="VD: Slide Chương 5 — Quy hoạch động"
              className="ulc-input py-2.5 text-xs"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="upload-doc-desc"
              className="text-xs font-semibold text-ulc-text dark:text-ulc-dark-text"
            >
              Mô tả ngắn (không bắt buộc)
            </label>
            <textarea
              id="upload-doc-desc"
              rows={2}
              maxLength={500}
              value={uploadDescription}
              onChange={(event) => onDescriptionChange(event.target.value)}
              placeholder="Ghi chú phạm vi kiến thức hoặc lưu ý cho thành viên..."
              className="ulc-input resize-none py-2.5 text-xs"
            />
          </div>

          <p className="rounded-ulc-sm bg-ulc-muted/70 px-3 py-2 text-[11px] leading-[16px] text-ulc-secondary dark:bg-ulc-dark-muted/70 dark:text-ulc-dark-secondary">
            Tài liệu sau khi tải lên sẽ hiển thị ở chế độ{' '}
            <strong>Xem trước bảo mật</strong>. Bạn có thể xóa tài liệu trong
            vòng <strong>24 giờ</strong> khi chưa có thành viên nào được duyệt
            tải (OPEN-01 / BR-11).
          </p>

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isUploading}
              className={OUTLINE_NEUTRAL_BTN_CLASS}
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={!selectedFile || Boolean(busyKey)}
              className="ulc-btn-primary py-2 text-xs"
            >
              {isUploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              <span>Tải lên phòng học</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
