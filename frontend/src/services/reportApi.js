import { pathId, requestApi } from './apiRequest'

/*
 * [T-34] Báo cáo vi phạm & Hàng đợi kiểm duyệt — gọi API của T-33 (Backend: TV-03).
 * Hợp đồng: docs/api-contract/API_Contract_4_Squads.md mục A7 + D2, openapi.yaml
 *   POST /api/reports                                   { targetType, targetId, reason (≤150), description (≤2000) }
 *   GET  /api/reports/me?status=&page=&limit=           (báo cáo do chính mình gửi, link thông báo /reports/me)
 *   GET  /api/moderation/reports?status=&departmentId=&targetType=&page=&limit=
 *   GET  /api/moderation/reports/{report_id}            (kèm evidenceSnapshot + actions)
 *   POST /api/moderation/reports/{report_id}/claim      (New -> In Review)
 *   POST /api/moderation/reports/{report_id}/escalate   { escalateTo: DepartmentAdmin|SchoolAdmin, note (≥5) }
 *   POST /api/moderation/reports/{report_id}/resolve    { resolutionNote, hideTargetContent }
 *   POST /api/moderation/reports/{report_id}/reject     { resolutionNote }
 */

// ReportTargetType trong openapi.yaml / enum report_target_type trong DB
export const REPORT_TARGET_TYPES = {
  User: 'Thành viên',
  Message: 'Tin nhắn',
  File: 'Tài liệu',
  Group: 'Phòng học',
  Review: 'Đánh giá đóng góp',
}

// ReportStatus trong openapi.yaml / enum report_status trong DB
export const REPORT_STATUS = {
  NEW: 'New',
  IN_REVIEW: 'In Review',
  ESCALATED: 'Escalated',
  RESOLVED: 'Resolved',
  REJECTED: 'Rejected',
}

export const REPORT_STATUS_LABELS = {
  [REPORT_STATUS.NEW]: 'Mới',
  [REPORT_STATUS.IN_REVIEW]: 'Đang xử lý',
  [REPORT_STATUS.ESCALATED]: 'Đã chuyển cấp',
  [REPORT_STATUS.RESOLVED]: 'Đã xử lý',
  [REPORT_STATUS.REJECTED]: 'Không vi phạm',
}

// Phân loại lý do (FR-REPORT-02). Gửi nhãn làm `reason` (VARCHAR 150).
export const REPORT_REASONS = [
  'Spam / Quảng cáo sai mục đích học tập',
  'Quấy rối / Xúc phạm thành viên',
  'Gian lận học thuật / Chia sẻ đề thi',
  'Nội dung không phù hợp',
  'Đánh giá đóng góp bất thường / Trả đũa',
  'Khác',
]

export const MAX_REASON_LENGTH = 150
export const MAX_DESCRIPTION_LENGTH = 2000
export const MIN_ESCALATE_NOTE_LENGTH = 5
export const MAX_NOTE_LENGTH = 1000
export const PAGE_LIMIT = 20

export const ESCALATE_TARGET_LABELS = {
  DepartmentAdmin: 'Admin khoa',
  SchoolAdmin: 'Admin trường',
}

// BE chỉ ẩn nội dung qua cờ hideTargetContent với tin nhắn, tài liệu và đánh giá (không áp dụng cho User/Group)
export const HIDEABLE_TARGET_TYPES = ['Message', 'File', 'Review']

/*
 * Tính trước thao tác được phép để khóa nút, khớp luật BE T-33 (reports/service.py):
 * - CONFLICT_OF_INTEREST: không phải SchoolAdmin thì không xử lý báo cáo do mình gửi hoặc nhắm vào mình.
 * - REPORT_MUST_BE_CLAIMED_FIRST: báo cáo New phải tiếp nhận trước khi kết luận/chuyển cấp.
 * - REPORT_ASSIGNED_TO_OTHER: Moderator không thao tác đè báo cáo In Review người khác đang thụ lý
 *   (Admin khoa có thể là cấp cao hơn nên vẫn để BE quyết định).
 * - ESCALATED_TO_SCHOOL_ADMIN_ONLY / ESCALATED_REPORT_REQUIRES_ADMIN: báo cáo đã chuyển cấp chỉ cấp nhận mới xử lý.
 * - DEPARTMENT_REQUIRED_FOR_ESCALATION: báo cáo chưa gắn khoa không chuyển lên Admin khoa được.
 * - ESCALATE_TARGET_FORBIDDEN / ALREADY_AT_HIGHEST_ESCALATION: Admin khoa chỉ chuyển lên Admin trường, một lần.
 * - CANNOT_ESCALATE_FROM_SCHOOL_ADMIN: Admin trường là cấp cuối.
 */
export function getReportPermissions(report, { systemRole, userId } = {}) {
  const none = { canClaim: false, canClose: false, escalateTargets: [], blockedReason: '' }
  if (!report) return none
  const isSchoolAdmin = systemRole === 'SchoolAdmin'
  const isDepartmentAdmin = systemRole === 'DepartmentAdmin'
  const me = userId ? String(userId) : ''

  if (report.status === REPORT_STATUS.RESOLVED || report.status === REPORT_STATUS.REJECTED) {
    return { ...none, blockedReason: 'Báo cáo đã đóng.' }
  }
  if (!isSchoolAdmin && me) {
    const isTargetMe = report.targetType === 'User' && String(report.targetId) === me
    if (String(report.reporterId) === me || isTargetMe) {
      return { ...none, blockedReason: 'Bạn không thể tự xử lý báo cáo do mình gửi hoặc liên quan trực tiếp đến bạn.' }
    }
  }
  if (report.status === REPORT_STATUS.NEW) {
    return { ...none, canClaim: true }
  }

  let escalateTargets = []
  if (report.status === REPORT_STATUS.IN_REVIEW) {
    const assignedToOther = report.assignedTo && me && String(report.assignedTo) !== me
    if (assignedToOther && systemRole === 'Moderator') {
      return {
        ...none,
        blockedReason: `Báo cáo đang do ${report.assignedToName || 'người kiểm duyệt khác'} thụ lý.`,
      }
    }
    if (systemRole === 'Moderator') {
      escalateTargets = report.departmentId ? ['DepartmentAdmin', 'SchoolAdmin'] : ['SchoolAdmin']
    } else if (isDepartmentAdmin) {
      escalateTargets = ['SchoolAdmin']
    }
    return { canClaim: false, canClose: true, escalateTargets, blockedReason: '' }
  }

  if (report.status === REPORT_STATUS.ESCALATED) {
    if (report.escalatedTo === 'SchoolAdmin') {
      return isSchoolAdmin
        ? { ...none, canClose: true }
        : { ...none, blockedReason: 'Báo cáo đã chuyển lên Admin trường, chỉ Admin trường được xử lý.' }
    }
    if (isSchoolAdmin) return { ...none, canClose: true }
    if (isDepartmentAdmin) return { ...none, canClose: true, escalateTargets: ['SchoolAdmin'] }
    return { ...none, blockedReason: 'Báo cáo đã chuyển lên Admin khoa, chỉ Admin khoa phụ trách hoặc Admin trường được xử lý.' }
  }
  return none
}

function pick(source, ...keys) {
  for (const key of keys) {
    if (source?.[key] !== undefined && source?.[key] !== null) return source[key]
  }
  return null
}

function normalizeReport(item) {
  return {
    reportId: pick(item, 'reportId', 'report_id', 'id'),
    targetType: pick(item, 'targetType', 'target_type'),
    targetId: pick(item, 'targetId', 'target_id'),
    reason: pick(item, 'reason') || '',
    description: pick(item, 'description') || '',
    status: pick(item, 'status'),
    departmentId: pick(item, 'departmentId', 'department_id'),
    departmentName: pick(item, 'departmentName', 'department_name'),
    departmentCode: pick(item, 'departmentCode', 'department_code'),
    reporterId: pick(item, 'reporterId', 'reporter_id'),
    reporterName: pick(item, 'reporterName', 'reporter_name'),
    assignedTo: pick(item, 'assignedTo', 'assigned_to'),
    assignedToName: pick(item, 'assignedToName', 'assigned_to_name'),
    escalatedTo: pick(item, 'escalatedTo', 'escalated_to'),
    resolutionNote: pick(item, 'resolutionNote', 'resolution_note'),
    createdAt: pick(item, 'createdAt', 'created_at'),
    updatedAt: pick(item, 'updatedAt', 'updated_at'),
  }
}

function normalizeAction(action) {
  return {
    actionId: pick(action, 'actionId', 'action_id'),
    actionType: pick(action, 'actionType', 'action_type') || '',
    previousStatus: pick(action, 'previousStatus', 'previous_status'),
    newStatus: pick(action, 'newStatus', 'new_status'),
    note: pick(action, 'note') || '',
    actorName: pick(action, 'actorName', 'actor_name'),
    createdAt: pick(action, 'createdAt', 'created_at'),
  }
}

/** POST /api/reports */
export async function createReport({ targetType, targetId, reason, description }) {
  const trimmedDescription = (description || '').trim()
  const payload = await requestApi('/api/reports', {
    method: 'POST',
    body: {
      targetType,
      targetId,
      reason: reason.trim().slice(0, MAX_REASON_LENGTH),
      description: trimmedDescription || null,
    },
  })
  return { message: payload?.message || 'Đã gửi báo cáo.', report: normalizeReport(payload?.data || {}) }
}

function normalizePage(data, page, limit) {
  const items = Array.isArray(data) ? data : data.items ?? []
  const pagination = data.pagination ?? {}
  return {
    items: items.map(normalizeReport),
    page: Number(pagination.page ?? data.page ?? page),
    limit: Number(pagination.limit ?? data.limit ?? limit),
    total: Number(pagination.total ?? data.total ?? items.length),
  }
}

/** GET /api/reports/me — báo cáo do chính người dùng gửi (kèm trạng thái & resolutionNote) */
export async function fetchMyReports({ status, page = 1, limit = PAGE_LIMIT } = {}) {
  const payload = await requestApi('/api/reports/me', { query: { status, page, limit } })
  return normalizePage(payload?.data ?? {}, page, limit)
}

/** GET /api/moderation/reports */
export async function fetchModerationReports({ status, departmentId, targetType, page = 1, limit = PAGE_LIMIT } = {}) {
  const payload = await requestApi('/api/moderation/reports', {
    query: { status, departmentId, targetType, page, limit },
  })
  return normalizePage(payload?.data ?? {}, page, limit)
}

/** GET /api/moderation/reports/{report_id} */
export async function fetchModerationReport(reportId) {
  const payload = await requestApi(`/api/moderation/reports/${pathId(reportId)}`)
  const data = payload?.data ?? {}
  return {
    ...normalizeReport(data),
    evidenceSnapshot: pick(data, 'evidenceSnapshot', 'evidence_snapshot'),
    actions: (pick(data, 'actions') || []).map(normalizeAction),
  }
}

async function postAction(reportId, action, body) {
  const payload = await requestApi(`/api/moderation/reports/${pathId(reportId)}/${action}`, {
    method: 'POST',
    body,
  })
  return payload?.message || 'Đã cập nhật báo cáo.'
}

export function claimReport(reportId) {
  return postAction(reportId, 'claim')
}

export function escalateReport(reportId, { escalateTo, note }) {
  return postAction(reportId, 'escalate', { escalateTo, note: note.trim() })
}

export function resolveReport(reportId, { resolutionNote, hideTargetContent }) {
  return postAction(reportId, 'resolve', { resolutionNote: resolutionNote.trim(), hideTargetContent: Boolean(hideTargetContent) })
}

export function rejectReport(reportId, { resolutionNote }) {
  return postAction(reportId, 'reject', { resolutionNote: resolutionNote.trim() })
}

/** GET /api/study-groups/departments -> [{ departmentId, code, name }] (đã có trên develop) */
export async function fetchDepartments() {
  const payload = await requestApi('/api/study-groups/departments')
  return payload?.data ?? []
}
