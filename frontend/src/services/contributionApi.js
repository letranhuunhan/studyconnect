import { pathId, requestApi } from './apiRequest'

/*
 * [T-24] Đánh giá đóng góp 50/50 ẩn danh — gọi API của T-23 (Backend: TV-03).
 * Hợp đồng: docs/api-contract/API_Contract_4_Squads.md mục A6 + openapi.yaml
 *   GET  /api/study-groups/{group_id}/contributions/me   (thành viên ACTIVE)
 *   GET  /api/study-groups/{group_id}/contributions      (Leader / DepartmentAdmin / SchoolAdmin)
 *   POST /api/study-groups/{group_id}/reviews            { revieweeId, score, criteriaDetail, comment }
 * Đã có trên develop:
 *   GET  /api/study-groups/me                            (danh sách nhóm đang tham gia)
 *   GET  /api/study-groups/{group_id}/members            (danh sách thành viên)
 */

// Bộ tiêu chí theo ví dụ request trong mục A6; mỗi tiêu chí thang 1..5
export const REVIEW_CRITERIA = [
  { key: 'participation', label: 'Tham gia thảo luận' },
  { key: 'sharing', label: 'Chia sẻ tài liệu' },
  { key: 'punctuality', label: 'Đúng giờ, đúng hẹn' },
]

export const SCORE_MIN = 1
export const SCORE_MAX = 5
export const MAX_COMMENT_LENGTH = 1000 // openapi: comment maxLength 1000

// Quy ước nhãn trong mục A6
export const CONTRIBUTION_LABEL_TONE = {
  'Tích cực': 'positive',
  'Đóng góp tốt': 'good',
  'Cần cố gắng': 'warning',
  'Thành viên mới': 'neutral',
}

export const GROUP_ROLE_LABELS = {
  Leader: 'Trưởng nhóm',
  ViceLeader: 'Phó nhóm',
  Member: 'Thành viên',
}

// Thông báo thân thiện cho các mã lỗi trong mục A6
export const REVIEW_ERROR_MESSAGES = {
  SELF_REVIEW_FORBIDDEN: 'Bạn không thể tự đánh giá chính mình.',
  NOT_GROUP_MEMBER: 'Bạn không còn là thành viên của nhóm này.',
  REVIEWEE_NOT_IN_GROUP: 'Thành viên này không còn ở trong nhóm.',
  REVIEW_COOLDOWN_ACTIVE: 'Bạn đã đánh giá thành viên này trong chu kỳ 7 ngày hiện tại.',
  INCONSISTENT_REVIEW_SCORE: 'Điểm tổng thể không được lệch quá 1 điểm so với trung bình các tiêu chí.',
  REVIEW_RATE_LIMIT_EXCEEDED: 'Bạn đang gửi đánh giá quá nhanh. Vui lòng thử lại sau ít phút.',
  REVIEW_UNDER_MODERATION: 'Đánh giá này đang được kiểm duyệt khiếu nại nên chưa thể chỉnh sửa.',
  REVIEW_BLOCKED_AFTER_MODERATION: 'Bạn không thể đánh giá lại thành viên này sau kết luận kiểm duyệt.',
  REVIEW_MIN_MEMBERSHIP_NOT_MET: 'Bạn cần tham gia nhóm đủ thời gian tối thiểu trước khi đánh giá thành viên.',
}

// Backend từ chối nếu điểm tổng thể lệch quá 1.0 so với trung bình tiêu chí (INCONSISTENT_REVIEW_SCORE)
export const MAX_CRITERIA_SCORE_DEVIATION = 1

function toNumber(value) {
  // Number(null) = 0 và Number(true) = 1 nên phải loại trước, để điểm chưa có hiển thị "—" thay vì 0.00
  if (value == null || value === '' || typeof value === 'boolean') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

/** GET /api/study-groups/me -> joinedGroups[] */
export async function fetchMyGroups() {
  const payload = await requestApi('/api/study-groups/me')
  const groups = payload?.data?.joinedGroups ?? []
  return groups.map((group) => ({
    groupId: group.groupId,
    name: group.name,
    subjectName: group.subjectName,
    status: group.status,
    groupRole: group.groupRole,
    currentMembers: group.currentMembers,
    maxMembers: group.maxMembers,
  }))
}

/** GET /api/study-groups/{group_id}/members -> items[] */
export async function fetchGroupMembers(groupId) {
  const payload = await requestApi(`/api/study-groups/${pathId(groupId)}/members`)
  return (payload?.data?.items ?? []).map((member) => ({
    userId: member.userId,
    fullName: member.fullName,
    avatarUrl: member.avatarUrl,
    groupRole: member.groupRole,
    departmentName: member.departmentName,
    major: member.major,
    joinedAt: member.joinedAt,
  }))
}

/** GET /api/study-groups/{group_id}/contributions/me — không có reviewerId (OPEN-07) */
export async function fetchMyContribution(groupId) {
  const payload = await requestApi(`/api/study-groups/${pathId(groupId)}/contributions/me`)
  const data = payload?.data ?? {}
  return {
    groupId: data.groupId,
    userId: data.userId,
    validMessagesCnt: toNumber(data.validMessagesCnt) ?? 0,
    filesUploadedCnt: toNumber(data.filesUploadedCnt) ?? 0,
    scheduleUpdatesCnt: toNumber(data.scheduleUpdatesCnt) ?? 0,
    systemScore: toNumber(data.systemScore),
    peerScore: toNumber(data.peerScore),
    finalScore: toNumber(data.finalScore),
    contributionLabel: data.contributionLabel || 'Thành viên mới',
    reviewCount: toNumber(data.reviewCount) ?? 0,
    feedbackHiddenForAnonymity: Boolean(data.feedbackHiddenForAnonymity),
    anonymousFeedbacks: (data.anonymousFeedbacks ?? []).map((feedback) => ({
      score: toNumber(feedback.score),
      criteriaDetail: feedback.criteriaDetail || {},
      comment: feedback.comment || '',
      createdAt: feedback.createdAt,
    })),
  }
}

/** GET /api/study-groups/{group_id}/contributions — 403 GROUP_ROLE_FORBIDDEN với thành viên thường */
export async function fetchGroupContributions(groupId) {
  const payload = await requestApi(`/api/study-groups/${pathId(groupId)}/contributions`)
  return (payload?.data?.items ?? []).map((item) => ({
    userId: item.userId,
    fullName: item.fullName,
    groupRole: item.groupRole,
    systemScore: toNumber(item.systemScore),
    peerScore: toNumber(item.peerScore),
    finalScore: toNumber(item.finalScore),
    contributionLabel: item.contributionLabel || 'Thành viên mới',
  }))
}

/** POST /api/study-groups/{group_id}/reviews */
export async function submitMemberReview(groupId, { revieweeId, score, criteriaDetail, comment }) {
  const trimmedComment = (comment || '').trim()
  const payload = await requestApi(`/api/study-groups/${pathId(groupId)}/reviews`, {
    method: 'POST',
    body: {
      revieweeId,
      score,
      criteriaDetail,
      comment: trimmedComment || null,
    },
  })
  return payload?.message || 'Đã gửi đánh giá ẩn danh.'
}
