import { useState } from 'react'
import { Flag } from 'lucide-react'
import {
  MAX_DESCRIPTION_LENGTH,
  REPORT_REASONS,
  REPORT_TARGET_TYPES,
  createReport,
} from '../services/reportApi'

// [T-34] Modal Báo cáo vi phạm dùng chung cho mọi màn hình (FR-REPORT-01..02)
// Dùng: <ReportButton targetType="Message" targetId={id} targetLabel="Tin nhắn của A" />
// targetType: User | Message | File | Group | Review

const MUTED_TEXT_CLASS = 'text-ulc-secondary dark:text-ulc-dark-secondary'
const STRONG_TEXT_CLASS = 'text-ulc-text dark:text-ulc-dark-text'
const OTHER_REASON = 'Khác'

export function ReportModal({ targetType, targetId, targetLabel, onClose, onSubmitted }) {
  const [reason, setReason] = useState('')
  const [otherReason, setOtherReason] = useState('')
  const [description, setDescription] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  const finalReason = reason === OTHER_REASON ? otherReason.trim() : reason
  const canSubmit = Boolean(finalReason) && description.trim().length > 0 && !isSubmitting

  async function handleSubmit(event) {
    event.preventDefault()
    if (!canSubmit) return
    setIsSubmitting(true)
    setErrorMessage('')
    try {
      const { message, report } = await createReport({ targetType, targetId, reason: finalReason, description })
      setSuccessMessage(message)
      onSubmitted?.(report)
    } catch (error) {
      setErrorMessage(error?.message || 'Gửi báo cáo thất bại. Vui lòng thử lại.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="report-dialog-title">
      <div className="absolute inset-0 bg-[rgba(5,9,18,0.48)] dark:bg-[rgba(5,9,18,0.72)]" onClick={isSubmitting ? undefined : onClose} />
      {successMessage ? (
        <div className="ulc-card relative z-10 flex w-full max-w-md flex-col gap-4 p-6">
          <h2 id="report-dialog-title" className={`text-lg font-semibold ${STRONG_TEXT_CLASS}`}>
            Đã gửi báo cáo
          </h2>
          <p role="status" className={`text-sm ${MUTED_TEXT_CLASS}`}>
            {successMessage} Người kiểm duyệt sẽ xem xét và bạn sẽ nhận thông báo khi có kết quả.
          </p>
          <div className="flex justify-end">
            <button type="button" className="ulc-btn-primary" onClick={onClose}>
              Đóng
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="ulc-card relative z-10 flex max-h-[90vh] w-full max-w-md flex-col gap-4 overflow-y-auto p-6">
          <div>
            <h2 id="report-dialog-title" className={`text-lg font-semibold ${STRONG_TEXT_CLASS}`}>
              Báo cáo vi phạm
            </h2>
            <p className={`mt-1 text-sm ${MUTED_TEXT_CLASS}`}>
              {REPORT_TARGET_TYPES[targetType] || targetType}
              {targetLabel ? (
                <>
                  : <strong className={STRONG_TEXT_CLASS}>{targetLabel}</strong>
                </>
              ) : null}
            </p>
          </div>

          <label htmlFor="report-reason" className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>
            Lý do vi phạm
          </label>
          <select id="report-reason" className="ulc-input" value={reason} onChange={(event) => setReason(event.target.value)}>
            <option value="">— Chọn lý do —</option>
            {REPORT_REASONS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          {reason === OTHER_REASON && (
            <input
              aria-label="Lý do khác"
              className="ulc-input"
              maxLength={140}
              value={otherReason}
              onChange={(event) => setOtherReason(event.target.value)}
              placeholder="Nhập lý do ngắn gọn"
            />
          )}

          <label htmlFor="report-description" className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>
            Mô tả chi tiết
          </label>
          <textarea
            id="report-description"
            rows={4}
            maxLength={MAX_DESCRIPTION_LENGTH}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Mô tả điều đã xảy ra để người kiểm duyệt dễ xác minh."
            className="ulc-input resize-y"
          />
          <p className={`-mt-2 text-right text-xs ${MUTED_TEXT_CLASS}`}>
            {description.length}/{MAX_DESCRIPTION_LENGTH}
          </p>

          {errorMessage && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {errorMessage}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className="ulc-btn-secondary" onClick={onClose} disabled={isSubmitting}>
              Hủy
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex items-center justify-center gap-2 rounded-ulc-control bg-red-600 px-[18px] py-3 text-sm font-semibold leading-[19px] text-white transition-colors hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500/40 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? 'Đang gửi...' : 'Gửi báo cáo'}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}

export default function ReportButton({ targetType, targetId, targetLabel, className, label = 'Báo cáo', onSubmitted }) {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        title="Báo cáo vi phạm"
        className={
          className ||
          'inline-flex items-center justify-center gap-1.5 rounded-ulc-control border border-ulc-border px-3 py-1.5 text-xs font-semibold text-ulc-secondary transition-colors hover:border-red-300 hover:text-red-700 dark:border-ulc-dark-border dark:text-ulc-dark-secondary dark:hover:border-red-500/50 dark:hover:text-red-300'
        }
      >
        <Flag className="h-3.5 w-3.5" />
        {label}
      </button>
      {isOpen && (
        <ReportModal
          targetType={targetType}
          targetId={targetId}
          targetLabel={targetLabel}
          onClose={() => setIsOpen(false)}
          onSubmitted={onSubmitted}
        />
      )}
    </>
  )
}
