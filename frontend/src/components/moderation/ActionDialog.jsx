import { useState } from 'react'
import {
  ESCALATE_TARGET_LABELS,
  HIDEABLE_TARGET_TYPES,
  MAX_NOTE_LENGTH,
  MIN_ESCALATE_NOTE_LENGTH,
  REPORT_TARGET_TYPES,
  escalateReport,
  rejectReport,
  resolveReport,
} from '../../services/reportApi'
import ModalShell from './ModalShell'
import { DANGER_BUTTON_CLASS, ERROR_TEXT_CLASS, MUTED_TEXT_CLASS, STRONG_TEXT_CLASS } from './moderationStyles'

const DIALOG_CONFIG = {
  escalate: { title: 'Chuyển cấp báo cáo', label: 'Ghi chú chuyển cấp', confirm: 'Chuyển cấp', danger: false },
  resolve: { title: 'Kết luận có vi phạm', label: 'Ghi chú xử lý', confirm: 'Xác nhận vi phạm', danger: true },
  reject: { title: 'Bác bỏ báo cáo', label: 'Lý do không vi phạm', confirm: 'Bác bỏ', danger: false },
}

// [T-34] Hộp thoại Kết luận / Bác bỏ / Chuyển cấp (FR-REPORT-04..06)
export default function ActionDialog({ kind, report, escalateTargets, onCancel, onDone }) {
  const [note, setNote] = useState('')
  const [escalateTo, setEscalateTo] = useState(escalateTargets[0] || '')
  const [hideTargetContent, setHideTargetContent] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const config = DIALOG_CONFIG[kind]
  const trimmedLength = note.trim().length
  const minLength = kind === 'escalate' ? MIN_ESCALATE_NOTE_LENGTH : 1
  const isNoteTooShort = trimmedLength > 0 && trimmedLength < minLength
  const isValid = trimmedLength >= minLength && (kind !== 'escalate' || Boolean(escalateTo))
  const canHideContent = kind === 'resolve' && HIDEABLE_TARGET_TYPES.includes(report.targetType)

  async function handleConfirm(event) {
    event.preventDefault()
    if (!isValid || isSubmitting) return
    setIsSubmitting(true)
    setErrorMessage('')
    try {
      let message
      if (kind === 'escalate') message = await escalateReport(report.reportId, { escalateTo, note })
      else if (kind === 'resolve') {
        message = await resolveReport(report.reportId, { resolutionNote: note, hideTargetContent: canHideContent && hideTargetContent })
      } else message = await rejectReport(report.reportId, { resolutionNote: note })
      onDone(message, kind)
    } catch (error) {
      setErrorMessage(error?.message || 'Thao tác thất bại.')
      setIsSubmitting(false)
    }
  }

  return (
    <ModalShell title={config.title} onClose={onCancel} closeDisabled={isSubmitting} as="form" onSubmit={handleConfirm}>
      <p className={`break-words text-sm ${MUTED_TEXT_CLASS}`}>
        {REPORT_TARGET_TYPES[report.targetType] || report.targetType} · <strong className={STRONG_TEXT_CLASS}>{report.reason}</strong>
      </p>

      {kind === 'escalate' && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="escalate-to" className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>
            Chuyển lên
          </label>
          <select
            id="escalate-to"
            className="ulc-select"
            value={escalateTo}
            disabled={isSubmitting}
            onChange={(event) => setEscalateTo(event.target.value)}
          >
            {escalateTargets.map((target) => (
              <option key={target} value={target}>
                {ESCALATE_TARGET_LABELS[target]}
              </option>
            ))}
          </select>
          {!report.departmentId && escalateTargets.length === 1 && escalateTargets[0] === 'SchoolAdmin' && (
            <p className={`text-xs ${MUTED_TEXT_CLASS}`}>Báo cáo chưa gắn khoa nên chỉ chuyển được lên Admin trường.</p>
          )}
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="moderation-note" className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>
          {config.label} (bắt buộc{kind === 'escalate' ? `, tối thiểu ${MIN_ESCALATE_NOTE_LENGTH} ký tự` : ''})
        </label>
        <textarea
          id="moderation-note"
          rows={4}
          maxLength={MAX_NOTE_LENGTH}
          value={note}
          disabled={isSubmitting}
          onChange={(event) => setNote(event.target.value)}
          aria-invalid={isNoteTooShort}
          aria-describedby="moderation-note-hint"
          className="ulc-input resize-y"
        />
        <div id="moderation-note-hint" className="flex items-center justify-between gap-2 text-xs">
          <span className={isNoteTooShort ? 'text-ulc-danger dark:text-ulc-dark-danger' : MUTED_TEXT_CLASS}>
            {isNoteTooShort ? `Cần thêm ${minLength - trimmedLength} ký tự nữa.` : ''}
          </span>
          <span className={MUTED_TEXT_CLASS}>
            {note.length}/{MAX_NOTE_LENGTH}
          </span>
        </div>
      </div>

      {canHideContent && (
        <label className={`flex items-center gap-2 text-sm ${STRONG_TEXT_CLASS}`}>
          <input
            type="checkbox"
            checked={hideTargetContent}
            disabled={isSubmitting}
            onChange={(event) => setHideTargetContent(event.target.checked)}
          />
          Ẩn nội dung bị báo cáo
        </label>
      )}

      {errorMessage && (
        <p role="alert" className={`break-words ${ERROR_TEXT_CLASS}`}>
          {errorMessage}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className="ulc-btn-secondary" onClick={onCancel} disabled={isSubmitting}>
          Hủy
        </button>
        <button type="submit" className={config.danger ? DANGER_BUTTON_CLASS : 'ulc-btn-primary'} disabled={!isValid || isSubmitting}>
          {isSubmitting ? 'Đang xử lý...' : config.confirm}
        </button>
      </div>
    </ModalShell>
  )
}
