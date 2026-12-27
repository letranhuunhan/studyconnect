import {
  AlertCircle,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileText,
  Loader2,
  Lock,
  Send,
  ShieldCheck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import {
  DOWNLOAD_REQUEST_STATUS,
  formatFileSize,
} from '../../services/documentApi'
import {
  OUTLINE_NEUTRAL_BTN_CLASS,
  OUTLINE_SUCCESS_BTN_CLASS,
  formatDateTime,
} from './documentUtils'

const WATERMARK_CELLS = Array.from({ length: 12 }, (_, index) => index)

/**
 * [FR-FILE-03 / BR-14 / AC-08] Trình xem trước tài liệu bảo mật:
 * - Không lộ đường dẫn tải gốc cho người chưa được duyệt.
 * - Phủ watermark định danh người đang xem và hạn chế sao chép / chuột phải.
 * - Hỗ trợ binary blob, signed previewUrl ngắn hạn, previewPages và previewText.
 */
export default function DocumentPreviewModal({
  previewDoc,
  previewContent,
  previewLoading,
  previewError,
  previewPageIndex,
  previewZoom,
  previewOpenedAt,
  securityWarning,
  effectiveViewer,
  roomSubject,
  busyKey,
  onChangePage,
  onChangeZoom,
  onFlashSecurityWarning,
  onDownload,
  onOpenDownloadRequest,
  onClose,
}) {
  if (!previewDoc) return null

  const previewCanDownload =
    previewDoc.myDownloadStatus === DOWNLOAD_REQUEST_STATUS.OWNER ||
    previewDoc.myDownloadStatus === DOWNLOAD_REQUEST_STATUS.APPROVED

  const previewCanRequest = [
    DOWNLOAD_REQUEST_STATUS.NONE,
    DOWNLOAD_REQUEST_STATUS.REJECTED,
    DOWNLOAD_REQUEST_STATUS.REVOKED,
    DOWNLOAD_REQUEST_STATUS.EXPIRED,
  ].includes(previewDoc.myDownloadStatus)

  const mediaUrl = previewContent?.blobUrl || previewContent?.previewUrl || null
  const activePreviewPages = previewContent?.previewPages || []
  const currentPreviewPage = activePreviewPages[previewPageIndex] || null
  const previewText = String(previewContent?.previewText || '').trim()

  const canZoom = Boolean(
    previewContent &&
      (previewContent.kind === 'image' ||
        activePreviewPages.length > 0 ||
        Boolean(previewText)),
  )

  const viewerIdentityText = effectiveViewer.email
    ? `${effectiveViewer.fullName} (${effectiveViewer.email})`
    : effectiveViewer.fullName

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="secure-preview-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(17,29,53,0.68)] p-3 backdrop-blur-[2px] dark:bg-[rgba(5,9,18,0.82)] sm:p-5"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-ulc-lg border border-ulc-border bg-ulc-surface shadow-2xl dark:border-ulc-dark-border dark:bg-ulc-dark-surface"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Header trình xem trước */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ulc-border px-5 py-3.5 dark:border-ulc-dark-border">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-ulc-sm bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2
                id="secure-preview-modal-title"
                className="truncate text-sm font-bold text-ulc-text dark:text-ulc-dark-text sm:text-base"
              >
                {previewDoc.title || previewDoc.fileName}
              </h2>
              <p className="truncate text-[11px] text-ulc-secondary dark:text-ulc-dark-secondary">
                {previewDoc.fileName} ·{' '}
                {formatFileSize(previewDoc.fileSizeBytes)} · Đăng bởi{' '}
                {previewDoc.ownerName}
                {previewContent?.expiresAt
                  ? ` · Phiên xem trước đến ${formatDateTime(previewContent.expiresAt)}`
                  : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Điều khiển phóng to / thu nhỏ */}
            {canZoom && (
              <div className="mr-1 inline-flex items-center gap-1 rounded-ulc-sm border border-ulc-border bg-ulc-muted px-1.5 py-1 dark:border-ulc-dark-border dark:bg-ulc-dark-muted">
                <button
                  type="button"
                  onClick={() => onChangeZoom(Math.max(75, previewZoom - 15))}
                  aria-label="Thu nhỏ"
                  className="rounded p-1 text-ulc-secondary hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:text-ulc-dark-text"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-[40px] text-center font-mono text-[11px] font-semibold text-ulc-text dark:text-ulc-dark-text">
                  {previewZoom}%
                </span>
                <button
                  type="button"
                  onClick={() => onChangeZoom(Math.min(150, previewZoom + 15))}
                  aria-label="Phóng to"
                  className="rounded p-1 text-ulc-secondary hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:text-ulc-dark-text"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng trình xem trước"
              className="rounded-ulc-sm p-1.5 text-ulc-secondary hover:bg-ulc-muted hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted dark:hover:text-ulc-dark-text"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Thanh chú thích xem trước bảo mật */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ulc-border bg-ulc-accent-soft/70 px-5 py-2 text-[11px] text-ulc-primary dark:border-ulc-dark-border dark:bg-ulc-dark-accent-soft/60 dark:text-ulc-dark-accent">
          <div className="flex items-center gap-2 font-medium">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>
              Chế độ xem trước bảo mật: Ẩn đường dẫn tệp gốc, hạn chế sao
              chép/chuột phải và gắn dấu định danh người xem.
            </span>
          </div>
          {effectiveViewer.email && (
            <span className="font-mono font-semibold">
              {effectiveViewer.email}
            </span>
          )}
        </div>

        {securityWarning && (
          <div
            role="alert"
            className="flex items-center gap-2 border-b border-ulc-warning/35 bg-ulc-warning-bg px-5 py-2 text-xs font-medium text-ulc-warning dark:border-ulc-dark-warning/35 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{securityWarning}</span>
          </div>
        )}

        {/* Khung nội dung xem trước (chặn chuột phải, copy, drag & phủ watermark) */}
        <div
          onContextMenu={(event) => {
            event.preventDefault()
            onFlashSecurityWarning(
              'Chuột phải bị vô hiệu hóa trong chế độ xem trước bảo mật.',
            )
          }}
          onCopy={(event) => {
            event.preventDefault()
            onFlashSecurityWarning(
              'Sao chép nội dung bị hạn chế trong chế độ xem trước bảo mật.',
            )
          }}
          onDragStart={(event) => event.preventDefault()}
          className="relative flex-1 select-none overflow-auto bg-ulc-muted/80 p-4 dark:bg-ulc-dark-bg/85 sm:p-6"
        >
          {previewLoading ? (
            <div className="flex min-h-[360px] flex-col items-center justify-center gap-3 text-ulc-secondary dark:text-ulc-dark-secondary">
              <Loader2 className="h-7 w-7 animate-spin text-ulc-primary dark:text-ulc-dark-accent" />
              <p className="text-sm font-medium">
                Đang tải luồng xem trước bảo mật...
              </p>
            </div>
          ) : previewError ? (
            <div className="flex min-h-[300px] flex-col items-center justify-center gap-3 text-center">
              <AlertCircle className="h-7 w-7 text-ulc-danger dark:text-ulc-dark-danger" />
              <p className="max-w-md text-sm font-medium text-ulc-danger dark:text-ulc-dark-danger">
                {previewError}
              </p>
            </div>
          ) : (
            <div className="relative mx-auto min-h-[380px] max-w-3xl overflow-hidden rounded-ulc-md border border-ulc-border bg-ulc-surface shadow-sm dark:border-ulc-dark-border dark:bg-ulc-dark-surface">
              {/* 1. PDF từ Blob stream hoặc Signed Preview URL */}
              {previewContent?.kind === 'pdf' && mediaUrl ? (
                <iframe
                  title={`Xem trước ${previewDoc.title || previewDoc.fileName}`}
                  src={`${mediaUrl}#toolbar=0&navpanes=0&scrollbar=1`}
                  className="h-[520px] w-full border-0"
                />
              ) : previewContent?.kind === 'image' && mediaUrl ? (
                /* 2. Ảnh từ Blob stream hoặc Signed Preview URL */
                <div className="flex min-h-[380px] overflow-auto p-4">
                  <img
                    src={mediaUrl}
                    alt={previewDoc.title || previewDoc.fileName}
                    draggable={false}
                    style={{
                      width: `${previewZoom}%`,
                      maxWidth: 'none',
                    }}
                    className="pointer-events-none m-auto shrink-0 select-none rounded-ulc-sm object-contain transition-all duration-150"
                  />
                </div>
              ) : currentPreviewPage ? (
                /* 3. Tài liệu phân trang dạng previewPages */
                <article
                  style={{
                    fontSize: `${Math.round((14 * previewZoom) / 100)}px`,
                  }}
                  className="flex min-h-[420px] flex-col justify-between gap-6 p-6 sm:p-8"
                >
                  <div className="flex flex-col gap-4">
                    <div className="flex items-center justify-between border-b border-ulc-border pb-3 dark:border-ulc-dark-border">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-ulc-primary dark:text-ulc-dark-accent">
                        StudyConnect Secure Reader · {roomSubject}
                      </span>
                      <span className="font-mono text-[11px] text-ulc-secondary dark:text-ulc-dark-secondary">
                        Trang {currentPreviewPage.pageNumber}/
                        {activePreviewPages.length}
                      </span>
                    </div>

                    <h3 className="text-lg font-bold leading-snug text-ulc-text dark:text-ulc-dark-text">
                      {currentPreviewPage.heading}
                    </h3>

                    <ul className="flex list-disc flex-col gap-2.5 pl-5 leading-relaxed text-ulc-text dark:text-ulc-dark-text">
                      {(currentPreviewPage.bullets || []).map(
                        (bulletText, idx) => (
                          <li key={idx}>{bulletText}</li>
                        ),
                      )}
                    </ul>
                  </div>

                  {currentPreviewPage.note && (
                    <div className="rounded-ulc-sm border border-ulc-border bg-ulc-muted/70 px-3.5 py-2.5 text-xs text-ulc-secondary dark:border-ulc-dark-border dark:bg-ulc-dark-muted/70 dark:text-ulc-dark-secondary">
                      {currentPreviewPage.note}
                    </div>
                  )}
                </article>
              ) : previewText ? (
                /* 4. Nội dung văn bản previewText từ Backend T-25 */
                <article
                  style={{
                    fontSize: `${Math.round((14 * previewZoom) / 100)}px`,
                  }}
                  className="flex min-h-[380px] flex-col gap-4 p-6 sm:p-8"
                >
                  <div className="flex items-center justify-between border-b border-ulc-border pb-3 dark:border-ulc-dark-border">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-ulc-primary dark:text-ulc-dark-accent">
                      StudyConnect Secure Reader · {roomSubject}
                    </span>
                    <span className="font-mono text-[11px] text-ulc-secondary dark:text-ulc-dark-secondary">
                      Bản xem trước văn bản
                    </span>
                  </div>
                  <div className="whitespace-pre-wrap break-words leading-relaxed text-ulc-text dark:text-ulc-dark-text">
                    {previewText}
                  </div>
                </article>
              ) : previewContent?.previewUrl ? (
                /* 5. Signed Preview URL ngắn hạn cho định dạng tài liệu khác */
                <iframe
                  title={`Xem trước ${previewDoc.title || previewDoc.fileName}`}
                  src={previewContent.previewUrl}
                  className="h-[520px] w-full border-0"
                />
              ) : (
                <div className="flex min-h-[340px] flex-col items-center justify-center gap-2 p-8 text-center text-sm text-ulc-secondary dark:text-ulc-dark-secondary">
                  <FileText className="h-8 w-8" />
                  <p>Không có dữ liệu trang xem trước cho tệp này.</p>
                </div>
              )}

              {/* Lớp Watermark chéo phủ toàn khung xem trước (AC-08) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-10 grid grid-cols-2 gap-6 overflow-hidden p-4 sm:grid-cols-3"
              >
                {WATERMARK_CELLS.map((cell) => (
                  <div
                    key={cell}
                    className="flex -rotate-[24deg] select-none flex-col items-center justify-center text-center opacity-[0.16] dark:opacity-[0.2]"
                  >
                    <span className="text-xs font-bold tracking-wide text-ulc-primary dark:text-ulc-dark-accent">
                      {effectiveViewer.fullName}
                    </span>
                    {effectiveViewer.email && (
                      <span className="font-mono text-[10px] font-semibold text-ulc-text dark:text-ulc-dark-text">
                        {effectiveViewer.email}
                      </span>
                    )}
                    <span className="text-[9px] text-ulc-secondary dark:text-ulc-dark-secondary">
                      Chỉ xem trước · {previewOpenedAt}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Điều hướng trang nếu tài liệu có nhiều trang */}
          {activePreviewPages.length > 1 && (
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => onChangePage(Math.max(0, previewPageIndex - 1))}
                disabled={previewPageIndex === 0}
                className={OUTLINE_NEUTRAL_BTN_CLASS}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Trang trước</span>
              </button>
              <span className="px-2 font-mono text-xs font-semibold text-ulc-text dark:text-ulc-dark-text">
                {previewPageIndex + 1} / {activePreviewPages.length}
              </span>
              <button
                type="button"
                onClick={() =>
                  onChangePage(
                    Math.min(activePreviewPages.length - 1, previewPageIndex + 1),
                  )
                }
                disabled={previewPageIndex >= activePreviewPages.length - 1}
                className={OUTLINE_NEUTRAL_BTN_CLASS}
              >
                <span>Trang sau</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Footer trình xem trước — Không hiển thị nút tải cho người chưa được duyệt (AC-08) */}
        <div className="flex flex-col justify-between gap-3 border-t border-ulc-border px-5 py-3.5 dark:border-ulc-dark-border sm:flex-row sm:items-center">
          <div className="flex items-center gap-2 text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
            <ShieldCheck className="h-4 w-4 shrink-0 text-ulc-primary dark:text-ulc-dark-accent" />
            <span>
              Watermark đang gắn cho{' '}
              <strong className="text-ulc-text dark:text-ulc-dark-text">
                {viewerIdentityText}
              </strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {previewCanDownload ? (
              <button
                type="button"
                onClick={() => onDownload(previewDoc)}
                disabled={Boolean(busyKey)}
                className={OUTLINE_SUCCESS_BTN_CLASS}
              >
                {busyKey === `download-${previewDoc.fileId}` ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>Tải tệp gốc</span>
              </button>
            ) : previewCanRequest ? (
              <button
                type="button"
                onClick={() => onOpenDownloadRequest(previewDoc)}
                className="ulc-btn-primary py-2 text-xs"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Gửi yêu cầu tải</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-warning-bg px-3 py-1 text-xs font-semibold text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                <Clock className="h-3.5 w-3.5" />
                <span>Đang chờ phê duyệt quyền tải</span>
              </span>
            )}

            <button
              type="button"
              onClick={onClose}
              className={OUTLINE_NEUTRAL_BTN_CLASS}
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
