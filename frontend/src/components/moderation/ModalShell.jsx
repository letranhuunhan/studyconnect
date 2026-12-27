import { useEffect, useId } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { STRONG_TEXT_CLASS } from './moderationStyles'

// [T-34] Khung modal dùng chung: render qua portal vào document.body (không bị overflow-hidden của thẻ cha cắt),
// có nút × và phím Esc (khóa khi đang gửi), giới hạn max-h-[90vh] để luôn thấy nút xác nhận trên mobile.
export default function ModalShell({ title, onClose, closeDisabled = false, children, as = 'div', onSubmit, maxWidth = 'max-w-md' }) {
  const titleId = useId()

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape' && !closeDisabled) onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [closeDisabled, onClose])

  const Panel = as
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div
        className="absolute inset-0 bg-[rgba(5,9,18,0.48)] dark:bg-[rgba(5,9,18,0.72)]"
        onClick={closeDisabled ? undefined : onClose}
      />
      <Panel
        onSubmit={onSubmit}
        className={`ulc-card relative z-10 flex max-h-[90vh] w-full ${maxWidth} flex-col gap-4 overflow-y-auto p-6`}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className={`text-lg font-semibold ${STRONG_TEXT_CLASS}`}>
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={closeDisabled}
            aria-label="Đóng"
            className="-mr-2 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-ulc-control text-ulc-secondary transition-colors hover:bg-ulc-muted disabled:cursor-not-allowed disabled:opacity-50 dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </Panel>
    </div>,
    document.body,
  )
}
