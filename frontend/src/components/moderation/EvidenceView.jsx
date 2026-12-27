import { MUTED_TEXT_CLASS, STRONG_TEXT_CLASS, formatBytes, formatDateTime } from './moderationStyles'

// [T-34] Hiển thị evidenceSnapshot (BE T-33: reports/repository.build_evidence_snapshot) bằng nhãn tiếng Việt
// theo từng loại đối tượng thay vì in thô Object.entries.

const FIELD_LABELS = {
  fullName: 'Họ tên',
  email: 'Email',
  status: 'Trạng thái',
  departmentName: 'Khoa',
  groupName: 'Phòng học',
  subjectName: 'Môn học',
  privacy: 'Chế độ',
  purpose: 'Mục đích',
  creatorName: 'Người tạo',
  senderName: 'Người gửi',
  senderEmail: 'Email người gửi',
  content: 'Nội dung',
  ownerName: 'Người tải lên',
  fileName: 'Tên tệp',
  mimeType: 'Định dạng',
  fileSizeBytes: 'Dung lượng',
  reviewerName: 'Người đánh giá',
  revieweeName: 'Người được đánh giá',
  score: 'Điểm tổng thể',
  comment: 'Nhận xét',
  criteriaDetail: 'Điểm theo tiêu chí',
  systemScore: 'Điểm hệ thống',
  peerScore: 'Điểm thành viên chấm',
  finalScore: 'Điểm tổng hợp',
  isDeleted: 'Đã xóa',
  deletedAt: 'Xóa lúc',
  createdAt: 'Tạo lúc',
  contentHidden: 'Đã ẩn nội dung',
  isRemovedByModeration: 'Bị gỡ do kiểm duyệt',
}

// Thứ tự ưu tiên theo loại đối tượng; các khóa còn lại (trừ *Id) hiển thị phía sau
const FIELD_ORDER = {
  User: ['fullName', 'email', 'status', 'departmentName'],
  Group: ['groupName', 'subjectName', 'status', 'privacy', 'purpose', 'departmentName', 'creatorName'],
  Message: ['senderName', 'senderEmail', 'groupName', 'content', 'createdAt', 'isDeleted', 'deletedAt'],
  File: ['fileName', 'ownerName', 'groupName', 'mimeType', 'fileSizeBytes', 'createdAt', 'isDeleted', 'deletedAt'],
  Review: ['reviewerName', 'revieweeName', 'groupName', 'score', 'criteriaDetail', 'comment', 'systemScore', 'peerScore', 'finalScore', 'createdAt'],
}

const CRITERIA_LABELS = {
  participation: 'Tham gia thảo luận',
  sharing: 'Chia sẻ tài liệu',
  punctuality: 'Đúng giờ, đúng hẹn',
}

function renderValue(key, value) {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Có' : 'Không'
  if (key === 'fileSizeBytes') return formatBytes(value)
  if (key.endsWith('At')) return formatDateTime(value)
  if (key === 'criteriaDetail' && typeof value === 'object') {
    return (
      <ul className="flex flex-col gap-0.5">
        {Object.entries(value).map(([criterion, score]) => (
          <li key={criterion}>
            {CRITERIA_LABELS[criterion] || criterion}: <strong>{String(score)}</strong>
          </li>
        ))}
      </ul>
    )
  }
  if (typeof value === 'object') {
    return (
      <pre className="max-w-full overflow-x-auto whitespace-pre rounded-ulc-control bg-ulc-muted p-2 font-mono text-xs dark:bg-ulc-dark-muted">
        {JSON.stringify(value, null, 2)}
      </pre>
    )
  }
  return String(value)
}

export default function EvidenceView({ snapshot, targetType }) {
  if (snapshot === null || snapshot === undefined || snapshot === '') {
    return <p className={`text-sm ${MUTED_TEXT_CLASS}`}>Không có bằng chứng kèm theo (đối tượng có thể đã bị xóa).</p>
  }
  if (typeof snapshot !== 'object') {
    return <p className={`whitespace-pre-wrap break-words text-sm ${STRONG_TEXT_CLASS}`}>{String(snapshot)}</p>
  }

  const preferred = (FIELD_ORDER[targetType] || []).filter((key) => key in snapshot)
  const rest = Object.keys(snapshot).filter((key) => !preferred.includes(key) && !/Id$/.test(key))
  const keys = [...preferred, ...rest]

  return (
    <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[160px_minmax(0,1fr)]">
      {keys.map((key) => (
        <div key={key} className="contents">
          <dt className={`font-semibold ${MUTED_TEXT_CLASS}`}>{FIELD_LABELS[key] || key}</dt>
          <dd className={`min-w-0 whitespace-pre-wrap break-words ${STRONG_TEXT_CLASS}`}>{renderValue(key, snapshot[key])}</dd>
        </div>
      ))}
    </dl>
  )
}
