import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Flag } from 'lucide-react'
import { buildLoginPath, getAuthSession } from '../services/authApi'
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_REASON_LENGTH,
  REPORT_REASONS,
  REPORT_TARGET_TYPES,
  createReport,
} from '../services/reportApi'
import ModalShell from './moderation/ModalShell'
import { DANGER_BUTTON_CLASS, ERROR_TEXT_CLASS, MUTED_TEXT_CLASS, STRONG_TEXT_CLASS } from './moderation/moderationStyles'

// [T-34] Modal Báo cáo vi phạm dùng chung cho mọi màn hình (FR-REPORT-01..02)
// Dùng: <ReportButton targetType="Message" targetId={id} targetLabel="Tin nhắn của A" />
// targetType: User | Message | File | Group | Review

const OTHER_REASON = 'Khác'

export function ReportModal({ targetType, targetId, targetLabel, onClose, onSubmitted }) {
  const location = useLocation()
  const [reason, setReason] = useState('')
  const [otherReason, setOtherReason] = useState('')
  const [description, setDescription] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const [successMessage, setSuccessMessage] = useState('')

  const finalReason = reason === OTHER_REASON ? otherReason.trim() : reason
  const canSubmit = Boolean(finalReason) && description.trim().length > 0 && !isSubmitting

  async function handleSubmit(event) {
    event.preventDefault()
    if (!canSubmit) return
    setIsSubmitting(true)
    setError(null)
    try {
      const { message, report } = await createReport({ targetType, targetId, reason: finalReason, description })
      setSuccessMessage(message)
      onSubmitted?.(report)
    } catch (submitError) {
      setError(submitError)
    } finally {
      setIsSubmitting(false)
    }
  }

  if (successMessage) {
    return (
      <ModalShell title="Đã gửi báo cáo" onClose={onClose}>
        <p role="status" className={`text-sm ${MUTED_TEXT_CLASS}`}>
          {successMessage} Danh tính người báo cáo được bảo mật. Bạn sẽ nhận thông báo khi có kết quả xử lý.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Link to="/reports/me" className="ulc-btn-secondary" onClick={onClose}>
            Xem báo cáo của tôi
          </Link>
          <button type="button" className="ulc-btn-primary" onClick={onClose}>
            Đóng
          </button>
        </div>
      </ModalShell>
    )
  }

  return (
    <ModalShell title="Báo cáo vi phạm" onClose={onClose} closeDisabled={isSubmitting} as="form" onSubmit={handleSubmit}>
      <p className={`-mt-2 break-words text-sm ${MUTED_TEXT_CLASS}`}>
        {REPORT_TARGET_TYPES[targetType] || targetType}
        {targetLabel ? (
          <>
            : <strong className={STRONG_TEXT_CLASS}>{targetLabel}</strong>
          </>
        ) : null}
        . Gửi phản ánh tới đội ngũ kiểm duyệt; danh tính người báo cáo được bảo mật.
      </p>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="report-reason" className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>
          Lý do vi phạm
        </label>
        <select
          id="report-reason"
          className="ulc-select"
          value={reason}
          disabled={isSubmitting}
          onChange={(event) => setReason(event.target.value)}
        >
          <option value="">— Chọn lý do —</option>
          {REPORT_REASONS.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        {reason === OTHER_REASON && (
          <>
            <input
              aria-label="Lý do khác"
              className="ulc-input"
              maxLength={MAX_REASON_LENGTH}
              value={otherReason}
              disabled={isSubmitting}
              onChange={(event) => setOtherReason(event.target.value)}
              placeholder="Nhập lý do ngắn gọn"
            />
            <p className={`text-right text-xs ${MUTED_TEXT_CLASS}`}>
              {otherReason.length}/{MAX_REASON_LENGTH}
            </p>
          </>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="report-description" className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>
          Mô tả chi tiết
        </label>
        <textarea
          id="report-description"
          rows={4}
          maxLength={MAX_DESCRIPTION_LENGTH}
          value={description}
          disabled={isSubmitting}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Mô tả điều đã xảy ra để người kiểm duyệt dễ xác minh."
          className="ulc-input resize-y"
        />
        <p className={`text-right text-xs ${MUTED_TEXT_CLASS}`}>
          {description.length}/{MAX_DESCRIPTION_LENGTH}
        </p>
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <p className={`break-words ${ERROR_TEXT_CLASS}`}>{error.message || 'Gửi báo cáo thất bại. Vui lòng thử lại.'}</p>
          {error.status === 401 && (
            <Link to={buildLoginPath(`${location.pathname}${location.search}`)} className="ulc-btn-secondary">
              Đăng nhập lại
            </Link>
          )}
        </div>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className="ulc-btn-secondary" onClick={onClose} disabled={isSubmitting}>
          Hủy
        </button>
        <button type="submit" disabled={!canSubmit} className={DANGER_BUTTON_CLASS}>
          {isSubmitting ? 'Đang gửi...' : 'Gửi báo cáo'}
        </button>
      </div>
    </ModalShell>
  )
}

export default function ReportButton({ targetType, targetId, targetLabel, className, label = 'Báo cáo', onSubmitted }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [isOpen, setIsOpen] = useState(false)

  function handleOpen(event) {
    // Nút có thể nằm trong thẻ/hàng có onClick riêng (chat bubble, card): không kích hoạt nhầm thẻ cha
    event.stopPropagation()
    event.preventDefault()
    // Kiểm tra đăng nhập trước khi mở form, tránh nhập hết rồi mới nhận 401
    if (!getAuthSession()?.accessToken) {
      navigate(buildLoginPath(`${location.pathname}${location.search}`))
      return
    }
    setIsOpen(true)
  }

  const accessibleLabel = targetLabel ? `Báo cáo vi phạm: ${targetLabel}` : 'Báo cáo vi phạm'

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        title={accessibleLabel}
        aria-label={accessibleLabel}
        className={
          className ||
          'inline-flex items-center justify-center gap-1.5 rounded-ulc-control border border-ulc-border px-3 py-1.5 text-xs font-semibold text-ulc-secondary transition-colors hover:border-ulc-danger hover:text-ulc-danger dark:border-ulc-dark-border dark:text-ulc-dark-secondary dark:hover:border-ulc-dark-danger dark:hover:text-ulc-dark-danger'
        }
      >
        <Flag className="h-3.5 w-3.5" aria-hidden="true" />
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
