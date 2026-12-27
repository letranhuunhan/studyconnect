import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { MessageSquare, FileText, CalendarClock, Star, ShieldCheck } from 'lucide-react'
import ReportButton from '../components/ReportModal'
import { buildLoginPath, getAuthSession } from '../services/authApi'
import {
  CONTRIBUTION_LABEL_TONE,
  GROUP_ROLE_LABELS,
  MAX_COMMENT_LENGTH,
  REVIEW_CRITERIA,
  MAX_CRITERIA_SCORE_DEVIATION,
  REVIEW_ERROR_MESSAGES,
  SCORE_MAX,
  SCORE_MIN,
  fetchGroupContributions,
  fetchGroupMembers,
  fetchMyContribution,
  fetchMyGroups,
  submitMemberReview,
} from '../services/contributionApi'

// [T-24] Đánh giá đóng góp trong nhóm (FR-RATE-01..05, OPEN-06, OPEN-07)
// - Cá nhân xem điểm 50/50 + nhãn của mình và nhận xét ẩn danh
// - Đánh giá thành viên khác (1..5 + tiêu chí + nhận xét) — không hiển thị ai chấm ai
// - Trưởng nhóm / Admin xem bảng tổng quan

const MUTED_TEXT_CLASS = 'text-ulc-secondary dark:text-ulc-dark-secondary'
const STRONG_TEXT_CLASS = 'text-ulc-text dark:text-ulc-dark-text'
const SMALL_BUTTON_CLASS =
  'inline-flex items-center justify-center rounded-ulc-control border border-ulc-border px-3 py-1.5 text-xs font-semibold text-ulc-text transition-colors hover:bg-ulc-muted disabled:cursor-not-allowed disabled:opacity-60 dark:border-ulc-dark-border dark:text-ulc-dark-text dark:hover:bg-ulc-dark-muted'

const LABEL_TONE_CLASS = {
  positive: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  good: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  warning: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200',
  neutral: 'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent',
}

const OVERVIEW_SYSTEM_ROLES = ['DepartmentAdmin', 'SchoolAdmin']

function formatScore(value) {
  return typeof value === 'number' ? value.toFixed(2) : '—'
}

function formatDate(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('vi-VN')
}

// Lấy userId hiện tại: ưu tiên user trong phiên, nếu thiếu thì đọc `sub` trong JWT (mục 1.1)
function getCurrentUserId(session) {
  const fromUser = session?.user?.id || session?.user?.userId
  if (fromUser) return String(fromUser)
  try {
    const part = session?.accessToken?.split('.')[1]
    if (!part) return null
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')))
    return json?.sub ? String(json.sub) : null
  } catch {
    return null
  }
}

function LabelBadge({ label }) {
  const tone = CONTRIBUTION_LABEL_TONE[label] || 'neutral'
  return (
    <span className={`inline-flex whitespace-nowrap rounded-ulc-badge px-2.5 py-1 text-xs font-semibold ${LABEL_TONE_CLASS[tone]}`}>
      {label}
    </span>
  )
}

function Stars({ value }) {
  const rounded = Math.round(value || 0)
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value ?? 0} trên ${SCORE_MAX} sao`}>
      {Array.from({ length: SCORE_MAX }, (_, index) => (
        <Star
          key={index}
          className={`h-3.5 w-3.5 ${index < rounded ? 'fill-amber-400 text-amber-400' : 'text-ulc-border dark:text-ulc-dark-border'}`}
        />
      ))}
    </span>
  )
}

function ScoreBar({ label, value, hint }) {
  const percent = typeof value === 'number' ? Math.min(100, Math.max(0, (value / SCORE_MAX) * 100)) : 0
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className={STRONG_TEXT_CLASS}>{label}</span>
        <span className={`font-semibold ${STRONG_TEXT_CLASS}`}>
          {formatScore(value)} <span className={`text-xs font-normal ${MUTED_TEXT_CLASS}`}>/ {SCORE_MAX}</span>
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-ulc-muted dark:bg-ulc-dark-muted">
        <div className="h-full rounded-full bg-ulc-primary dark:bg-ulc-dark-accent" style={{ width: `${percent}%` }} />
      </div>
      <span className={`text-xs ${MUTED_TEXT_CLASS}`}>{hint}</span>
    </div>
  )
}

function SectionCard({ title, description, children, action }) {
  return (
    <section className="ulc-card flex flex-col gap-4 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className={`text-lg font-semibold ${STRONG_TEXT_CLASS}`}>{title}</h2>
          {description && <p className={`mt-1 text-sm ${MUTED_TEXT_CLASS}`}>{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

function LoadingBlock() {
  return <div className="h-24 animate-pulse rounded-ulc-control bg-ulc-muted dark:bg-ulc-dark-muted" aria-busy="true" />
}

function ErrorText({ error, onRetry }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3">
      <p className="text-sm text-red-600 dark:text-red-400">{error?.message || 'Không thể tải dữ liệu.'}</p>
      {onRetry && (
        <button type="button" className={SMALL_BUTTON_CLASS} onClick={onRetry}>
          Thử lại
        </button>
      )}
    </div>
  )
}

// Tải dữ liệu theo khóa; setState chỉ chạy trong callback bất đồng bộ (tránh set-state-in-effect)
function useRemoteData(loader, key) {
  const [state, setState] = useState({ key: null, data: null, error: null })
  useEffect(() => {
    if (key === null) return undefined
    let isCancelled = false
    loader()
      .then((data) => {
        if (!isCancelled) setState({ key, data, error: null })
      })
      .catch((error) => {
        if (!isCancelled) setState({ key, data: null, error })
      })
    return () => {
      isCancelled = true
    }
  }, [loader, key])
  const status = key === null ? 'idle' : state.key !== key ? 'loading' : state.error ? 'error' : 'ready'
  return { status, data: state.data, error: state.error }
}

function MyScoreSection({ groupId, reloadKey }) {
  const [retryKey, setRetryKey] = useState(0)
  const loader = useCallback(() => fetchMyContribution(groupId), [groupId])
  const { status, data, error } = useRemoteData(loader, `${groupId}-${reloadKey}-${retryKey}`)

  return (
    <SectionCard
      title="Điểm đóng góp của tôi"
      description="Điểm tổng hợp = 50% tín hiệu hệ thống + 50% đánh giá từ thành viên. Người chấm luôn được ẩn danh."
    >
      {status === 'loading' && <LoadingBlock />}
      {status === 'error' && <ErrorText error={error} onRetry={() => setRetryKey((key) => key + 1)} />}
      {status === 'ready' && data && (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center gap-6">
            <div className="flex flex-col">
              <span className={`text-xs font-semibold uppercase tracking-wider ${MUTED_TEXT_CLASS}`}>Điểm tổng hợp</span>
              <span className={`text-4xl font-bold leading-tight ${STRONG_TEXT_CLASS}`}>{formatScore(data.finalScore)}</span>
            </div>
            <LabelBadge label={data.contributionLabel} />
            <span className={`text-sm ${MUTED_TEXT_CLASS}`}>{data.reviewCount} lượt đánh giá từ thành viên</span>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <ScoreBar label="Tín hiệu hệ thống (50%)" value={data.systemScore} hint="Tự động tính từ hoạt động trong nhóm." />
            <ScoreBar label="Đánh giá thành viên (50%)" value={data.peerScore} hint="Trung bình điểm các thành viên chấm cho bạn." />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { icon: MessageSquare, label: 'Tin nhắn hợp lệ', value: data.validMessagesCnt },
              { icon: FileText, label: 'Tài liệu chia sẻ', value: data.filesUploadedCnt },
              { icon: CalendarClock, label: 'Cập nhật lịch rảnh', value: data.scheduleUpdatesCnt },
            ].map(({ icon: Icon, label, value }) => (
              <div key={label} className="flex items-center gap-3 rounded-ulc-control border border-ulc-border p-3 dark:border-ulc-dark-border">
                <Icon className="h-5 w-5 shrink-0 text-ulc-primary dark:text-ulc-dark-accent" />
                <div>
                  <p className={`text-lg font-bold leading-tight ${STRONG_TEXT_CLASS}`}>{value}</p>
                  <p className={`text-xs ${MUTED_TEXT_CLASS}`}>{label}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-3">
            <h3 className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>Nhận xét ẩn danh</h3>
            {data.anonymousFeedbacks.length === 0 ? (
              <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
                {data.feedbackHiddenForAnonymity
                  ? 'Đã có đánh giá nhưng nhận xét tạm ẩn cho tới khi đủ số lượt, để bảo vệ tính ẩn danh.'
                  : 'Chưa có nhận xét nào.'}
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {data.anonymousFeedbacks.map((feedback, index) => (
                  <li key={index} className="flex flex-col gap-1.5 rounded-ulc-control border border-ulc-border p-3 dark:border-ulc-dark-border">
                    <div className="flex flex-wrap items-center gap-2">
                      <Stars value={feedback.score} />
                      <span className={`text-xs ${MUTED_TEXT_CLASS}`}>Thành viên ẩn danh · {formatDate(feedback.createdAt)}</span>
                    </div>
                    <div className={`flex flex-wrap gap-x-4 gap-y-1 text-xs ${MUTED_TEXT_CLASS}`}>
                      {REVIEW_CRITERIA.filter((criterion) => feedback.criteriaDetail[criterion.key] != null).map((criterion) => (
                        <span key={criterion.key}>
                          {criterion.label}: <strong className={STRONG_TEXT_CLASS}>{feedback.criteriaDetail[criterion.key]}</strong>
                        </span>
                      ))}
                    </div>
                    {feedback.comment && <p className={`text-sm ${STRONG_TEXT_CLASS}`}>{feedback.comment}</p>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </SectionCard>
  )
}

function ScorePicker({ id, value, onChange, label }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span id={id} className={`text-sm ${STRONG_TEXT_CLASS}`}>
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={id} className="flex gap-1">
        {Array.from({ length: SCORE_MAX - SCORE_MIN + 1 }, (_, index) => SCORE_MIN + index).map((score) => (
          <button
            key={score}
            type="button"
            role="radio"
            aria-checked={value === score}
            aria-label={`${score} điểm`}
            onClick={() => onChange(score)}
            className={`h-8 w-8 rounded-ulc-control border text-sm font-semibold transition-colors ${
              value === score
                ? 'border-ulc-primary bg-ulc-primary text-white dark:border-ulc-dark-accent dark:bg-ulc-dark-accent dark:text-ulc-dark-bg'
                : 'border-ulc-border text-ulc-text hover:bg-ulc-muted dark:border-ulc-dark-border dark:text-ulc-dark-text dark:hover:bg-ulc-dark-muted'
            }`}
          >
            {score}
          </button>
        ))}
      </div>
    </div>
  )
}

function ReviewDialog({ groupId, member, onClose, onSubmitted }) {
  const [score, setScore] = useState(null)
  const [criteria, setCriteria] = useState({})
  const [comment, setComment] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const allCriteriaFilled = REVIEW_CRITERIA.every((criterion) => criteria[criterion.key])
  const criteriaAverage = allCriteriaFilled
    ? REVIEW_CRITERIA.reduce((sum, criterion) => sum + criteria[criterion.key], 0) / REVIEW_CRITERIA.length
    : null
  const isInconsistent =
    score !== null && criteriaAverage !== null && Math.abs(score - criteriaAverage) > MAX_CRITERIA_SCORE_DEVIATION
  const isComplete = score !== null && allCriteriaFilled && !isInconsistent

  async function handleSubmit(event) {
    event.preventDefault()
    if (!isComplete) return
    setIsSubmitting(true)
    setErrorMessage('')
    try {
      const message = await submitMemberReview(groupId, {
        revieweeId: member.userId,
        score,
        criteriaDetail: criteria,
        comment,
      })
      onSubmitted(message, member)
    } catch (error) {
      // Ưu tiên thông báo của Backend (vd. thời gian chờ cooldown còn lại), mã lỗi chỉ là dự phòng
      setErrorMessage(error?.message || REVIEW_ERROR_MESSAGES[error?.errorCode] || 'Gửi đánh giá thất bại.')
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="review-dialog-title">
      <div className="absolute inset-0 bg-[rgba(5,9,18,0.48)] dark:bg-[rgba(5,9,18,0.72)]" onClick={isSubmitting ? undefined : onClose} />
      <form onSubmit={handleSubmit} className="ulc-card relative z-10 flex max-h-[90vh] w-full max-w-md flex-col gap-4 overflow-y-auto p-6">
        <div>
          <h2 id="review-dialog-title" className={`text-lg font-semibold ${STRONG_TEXT_CLASS}`}>
            Đánh giá {member.fullName}
          </h2>
          <p className={`mt-1 flex items-center gap-1.5 text-xs ${MUTED_TEXT_CLASS}`}>
            <ShieldCheck className="h-4 w-4 shrink-0" />
            Đánh giá được ẩn danh. Mỗi thành viên chỉ chấm lại được sau 7 ngày.
          </p>
        </div>

        <ScorePicker id="review-overall" label="Điểm tổng thể" value={score} onChange={setScore} />
        <div className="flex flex-col gap-3 border-t border-ulc-border pt-3 dark:border-ulc-dark-border">
          {REVIEW_CRITERIA.map((criterion) => (
            <ScorePicker
              key={criterion.key}
              id={`review-${criterion.key}`}
              label={criterion.label}
              value={criteria[criterion.key] ?? null}
              onChange={(value) => setCriteria((current) => ({ ...current, [criterion.key]: value }))}
            />
          ))}
        </div>

        {isInconsistent && (
          <p role="status" className="text-xs text-red-600 dark:text-red-400">
            Điểm tổng thể ({score}) đang lệch quá 1 điểm so với trung bình các tiêu chí ({criteriaAverage.toFixed(1)}). Hãy chỉnh lại cho khớp.
          </p>
        )}

        <label htmlFor="review-comment" className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>
          Nhận xét (không bắt buộc)
        </label>
        <textarea
          id="review-comment"
          rows={3}
          maxLength={MAX_COMMENT_LENGTH}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          placeholder="Ví dụ: Chuẩn bị bài rất kỹ trước buổi thảo luận."
          className="ulc-input resize-y"
        />

        {errorMessage && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {errorMessage}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="ulc-btn-secondary" onClick={onClose} disabled={isSubmitting}>
            Hủy
          </button>
          <button type="submit" className="ulc-btn-primary" disabled={!isComplete || isSubmitting}>
            {isSubmitting ? 'Đang gửi...' : 'Gửi đánh giá'}
          </button>
        </div>
      </form>
    </div>
  )
}

function MembersSection({ groupId, currentUserId, reloadKey, onReview }) {
  const [retryKey, setRetryKey] = useState(0)
  const loader = useCallback(() => fetchGroupMembers(groupId), [groupId])
  const { status, data, error } = useRemoteData(loader, `${groupId}-${reloadKey}-${retryKey}`)
  const others = (data || []).filter((member) => String(member.userId) !== currentUserId)

  return (
    <SectionCard title="Đánh giá thành viên" description="Chấm điểm 1–5 cho các thành viên khác trong nhóm theo từng tiêu chí.">
      {status === 'loading' && <LoadingBlock />}
      {status === 'error' && <ErrorText error={error} onRetry={() => setRetryKey((key) => key + 1)} />}
      {status === 'ready' &&
        (others.length === 0 ? (
          <p className={`text-sm ${MUTED_TEXT_CLASS}`}>Nhóm chưa có thành viên nào khác để đánh giá.</p>
        ) : (
          <ul className="divide-y divide-ulc-border dark:divide-ulc-dark-border">
            {others.map((member) => (
              <li key={member.userId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className={`truncate text-sm font-semibold ${STRONG_TEXT_CLASS}`}>{member.fullName}</p>
                  <p className={`truncate text-xs ${MUTED_TEXT_CLASS}`}>
                    {GROUP_ROLE_LABELS[member.groupRole] || member.groupRole}
                    {member.major ? ` · ${member.major}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={SMALL_BUTTON_CLASS} onClick={() => onReview(member)}>
                    Đánh giá
                  </button>
                  <ReportButton targetType="User" targetId={member.userId} targetLabel={member.fullName} />
                </div>
              </li>
            ))}
          </ul>
        ))}
    </SectionCard>
  )
}

function OverviewSection({ groupId, reloadKey }) {
  const [retryKey, setRetryKey] = useState(0)
  const loader = useCallback(() => fetchGroupContributions(groupId), [groupId])
  const { status, data, error } = useRemoteData(loader, `${groupId}-${reloadKey}-${retryKey}`)

  return (
    <SectionCard title="Tổng quan đóng góp của nhóm" description="Chỉ Trưởng nhóm và Admin xem được. Không hiển thị ai chấm điểm cho ai.">
      {status === 'loading' && <LoadingBlock />}
      {status === 'error' &&
        (error?.status === 403 ? (
          <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
            {error?.message || 'Bạn không có quyền xem bảng tổng quan của nhóm này.'}
          </p>
        ) : (
          <ErrorText error={error} onRetry={() => setRetryKey((key) => key + 1)} />
        ))}
      {status === 'ready' &&
        (data.length === 0 ? (
          <p className={`text-sm ${MUTED_TEXT_CLASS}`}>Chưa có dữ liệu đóng góp.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className={`border-b border-ulc-border text-xs uppercase tracking-wider dark:border-ulc-dark-border ${MUTED_TEXT_CLASS}`}>
                  <th className="py-2 pr-3 font-semibold">Thành viên</th>
                  <th className="py-2 pr-3 font-semibold">Hệ thống</th>
                  <th className="py-2 pr-3 font-semibold">Thành viên chấm</th>
                  <th className="py-2 pr-3 font-semibold">Tổng hợp</th>
                  <th className="py-2 font-semibold">Nhãn</th>
                </tr>
              </thead>
              <tbody>
                {data.map((item) => (
                  <tr key={item.userId} className="border-b border-ulc-border last:border-0 dark:border-ulc-dark-border">
                    <td className="py-2.5 pr-3">
                      <p className={`font-semibold ${STRONG_TEXT_CLASS}`}>{item.fullName}</p>
                      <p className={`text-xs ${MUTED_TEXT_CLASS}`}>{GROUP_ROLE_LABELS[item.groupRole] || item.groupRole}</p>
                    </td>
                    <td className={`py-2.5 pr-3 ${STRONG_TEXT_CLASS}`}>{formatScore(item.systemScore)}</td>
                    <td className={`py-2.5 pr-3 ${STRONG_TEXT_CLASS}`}>{formatScore(item.peerScore)}</td>
                    <td className={`py-2.5 pr-3 font-bold ${STRONG_TEXT_CLASS}`}>{formatScore(item.finalScore)}</td>
                    <td className="py-2.5">
                      <LabelBadge label={item.contributionLabel} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
    </SectionCard>
  )
}

export default function ContributionPage() {
  const { roomId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [session] = useState(getAuthSession)
  const [groupsRetry, setGroupsRetry] = useState(0)
  const [reloadKey, setReloadKey] = useState(0)
  const [reviewTarget, setReviewTarget] = useState(null)
  const [notice, setNotice] = useState('')

  const groupsLoader = useCallback(() => fetchMyGroups(), [])
  const groups = useRemoteData(groupsLoader, session ? `groups-${groupsRetry}` : null)

  if (!session) {
    return (
      <div className="ulc-card mx-auto flex w-full max-w-xl flex-col items-start gap-3 p-6">
        <h1 className={`text-xl font-bold ${STRONG_TEXT_CLASS}`}>Đánh giá đóng góp</h1>
        <p className={`text-sm ${MUTED_TEXT_CLASS}`}>Bạn cần đăng nhập để xem điểm đóng góp trong nhóm.</p>
        <Link to={buildLoginPath(`${location.pathname}${location.search}`)} className="ulc-btn-primary">
          Đăng nhập
        </Link>
      </div>
    )
  }

  const currentUserId = getCurrentUserId(session)
  const groupList = groups.data || []
  const selectedGroup = groupList.find((group) => String(group.groupId) === String(roomId))
  const isSystemAdmin = OVERVIEW_SYSTEM_ROLES.includes(session?.user?.role)
  const canViewOverview = selectedGroup?.groupRole === 'Leader' || isSystemAdmin
  // Admin trường/khoa không phải thành viên nhóm vẫn xem được Tổng quan qua /rooms/:roomId/contributions (BE T-23)
  const isAdminOutsideGroup = Boolean(roomId) && !selectedGroup && isSystemAdmin

  function handleReviewed(message, member) {
    setReviewTarget(null)
    setNotice(`${message} (${member.fullName})`)
    setReloadKey((key) => key + 1)
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-ulc-primary dark:text-ulc-dark-accent">Nhóm học / Đóng góp</p>
          <h1 className={`text-3xl font-bold leading-tight ${STRONG_TEXT_CLASS}`}>Đánh giá đóng góp</h1>
          <p className={`mt-1 text-sm ${MUTED_TEXT_CLASS}`}>Xem mức đóng góp của bạn và đánh giá ẩn danh các thành viên cùng nhóm.</p>
        </div>
        <div className="flex min-w-[240px] flex-col gap-1">
          <label htmlFor="contribution-group" className={`text-xs font-semibold ${MUTED_TEXT_CLASS}`}>
            Nhóm học
          </label>
          <select
            id="contribution-group"
            className="ulc-input"
            value={selectedGroup ? selectedGroup.groupId : ''}
            disabled={groups.status !== 'ready' || groupList.length === 0}
            onChange={(event) => {
              setNotice('')
              navigate(event.target.value ? `/rooms/${event.target.value}/contributions` : '/contributions')
            }}
          >
            <option value="">{groups.status === 'loading' ? 'Đang tải nhóm...' : '— Chọn nhóm —'}</option>
            {groupList.map((group) => (
              <option key={group.groupId} value={group.groupId}>
                {group.name}
              </option>
            ))}
          </select>
        </div>
      </header>

      {notice && (
        <div role="status" className="ulc-card flex items-center justify-between gap-3 border-emerald-500 px-4 py-3 text-sm dark:border-emerald-400">
          <span className={STRONG_TEXT_CLASS}>{notice}</span>
          <button type="button" className={MUTED_TEXT_CLASS} onClick={() => setNotice('')} aria-label="Đóng thông báo">
            ×
          </button>
        </div>
      )}

      {groups.status === 'loading' && <LoadingBlock />}
      {groups.status === 'error' && (
        <div className="ulc-card p-6">
          <ErrorText error={groups.error} onRetry={() => setGroupsRetry((key) => key + 1)} />
        </div>
      )}
      {groups.status === 'ready' && groupList.length === 0 && !isAdminOutsideGroup && (
        <div className="ulc-card flex flex-col items-start gap-3 p-6">
          <p className={`text-sm ${MUTED_TEXT_CLASS}`}>Bạn chưa tham gia nhóm học nào.</p>
          <Link to="/rooms" className="ulc-btn-primary">
            Khám phá phòng
          </Link>
        </div>
      )}
      {groups.status === 'ready' && groupList.length > 0 && !selectedGroup && !isAdminOutsideGroup && (
        <div className="ulc-card p-6">
          <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
            {roomId ? 'Bạn không phải thành viên đang hoạt động của nhóm này.' : 'Chọn một nhóm để xem điểm đóng góp.'}
          </p>
        </div>
      )}

      {selectedGroup && (
        <>
          <MyScoreSection groupId={selectedGroup.groupId} reloadKey={reloadKey} />
          <MembersSection
            groupId={selectedGroup.groupId}
            currentUserId={currentUserId}
            reloadKey={reloadKey}
            onReview={setReviewTarget}
          />
          {canViewOverview && <OverviewSection groupId={selectedGroup.groupId} reloadKey={reloadKey} />}
        </>
      )}

      {isAdminOutsideGroup && groups.status !== 'loading' && (
        <>
          <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
            Bạn đang xem với quyền quản trị, không phải thành viên nhóm nên chỉ thấy bảng tổng quan.
          </p>
          <OverviewSection groupId={roomId} reloadKey={reloadKey} />
        </>
      )}

      {reviewTarget && selectedGroup && (
        <ReviewDialog
          key={reviewTarget.userId}
          groupId={selectedGroup.groupId}
          member={reviewTarget}
          onClose={() => setReviewTarget(null)}
          onSubmitted={handleReviewed}
        />
      )}
    </div>
  )
}
