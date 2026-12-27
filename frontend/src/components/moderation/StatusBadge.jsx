import { REPORT_STATUS_LABELS } from '../../services/reportApi'
import { STATUS_BADGE_CLASS } from './moderationStyles'

export default function StatusBadge({ status }) {
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-ulc-badge px-2.5 py-1 text-xs font-semibold ${STATUS_BADGE_CLASS[status] || STATUS_BADGE_CLASS.neutral}`}
    >
      {REPORT_STATUS_LABELS[status] || status || '—'}
    </span>
  )
}
