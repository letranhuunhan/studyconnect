import {
  API_BASE_URL,
  ApiError,
  USE_MOCK_API,
  clearAuthSession,
  getAuthSession,
} from './authApi'

/*
 * [T-38] Service nối API Dashboard thống kê & Nhật ký hệ thống (AuditLog) của T-37.
 * Hợp đồng API (backend/app/modules/admin_analytics):
 *   GET /api/admin/dashboard/summary?departmentId=
 *   GET /api/admin/audit-logs?actorId=&departmentId=&action=&entityType=&entityId=&from=&to=&page=&limit=
 *   GET /api/study-groups/departments
 *
 * Quyền truy cập: SchoolAdmin (toàn trường hoặc lọc theo khoa) & DepartmentAdmin (giới hạn khoa được giao - AC-10).
 */

export const ANALYTICS_ROLES = ['SchoolAdmin', 'DepartmentAdmin']
export const DEFAULT_AUDIT_LOG_LIMIT = 25
export const AUDIT_PAGE_SIZE_OPTIONS = [10, 25, 50, 100]
export const MAX_ACTION_FILTER_LENGTH = 100

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const GROUP_STATUS_ORDER = [
  'Active',
  'Full',
  'Pending Approval',
  'Locked',
  'Archived',
  'Rejected',
]

export const GROUP_STATUS_META = {
  Active: {
    label: 'Đang hoạt động',
    shortLabel: 'Hoạt động',
    lightColor: '#166148',
    darkColor: '#6EE7B7',
    badgeClass:
      'bg-ulc-success-bg text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success',
  },
  Full: {
    label: 'Đã đủ chỗ',
    shortLabel: 'Đủ chỗ',
    lightColor: '#11359A',
    darkColor: '#93C5FD',
    badgeClass:
      'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent',
  },
  'Pending Approval': {
    label: 'Chờ phê duyệt',
    shortLabel: 'Chờ duyệt',
    lightColor: '#B45309',
    darkColor: '#FCD34D',
    badgeClass:
      'bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning',
  },
  Locked: {
    label: 'Đang bị khóa',
    shortLabel: 'Đang khóa',
    lightColor: '#C2410C',
    darkColor: '#FDBA74',
    badgeClass:
      'bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-300',
  },
  Archived: {
    label: 'Đã lưu trữ',
    shortLabel: 'Lưu trữ',
    lightColor: '#4D5D76',
    darkColor: '#94A3B8',
    badgeClass:
      'bg-ulc-muted text-ulc-secondary border border-ulc-border dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary dark:border-ulc-dark-border',
  },
  Rejected: {
    label: 'Đã từ chối',
    shortLabel: 'Từ chối',
    lightColor: '#991B31',
    darkColor: '#FDA4AF',
    badgeClass:
      'bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger',
  },
}

export const AUDIT_ENTITY_OPTIONS = [
  { value: '', label: 'Tất cả đối tượng' },
  { value: 'study_group', label: 'Phòng học' },
  { value: 'user', label: 'Tài khoản người dùng' },
  { value: 'report', label: 'Báo cáo vi phạm' },
  { value: 'group_message', label: 'Tin nhắn nhóm' },
  { value: 'group_file', label: 'Tài liệu nhóm' },
  { value: 'member_review', label: 'Đánh giá thành viên' },
  { value: 'join_request', label: 'Yêu cầu tham gia / Waitlist' },
  { value: 'simulated_meeting', label: 'Phiên họp Video call' },
  { value: 'availability_slot', label: 'Lịch rảnh nhóm' },
]

const ENTITY_LABELS = {
  study_group: 'Phòng học',
  study_groups: 'Phòng học',
  user: 'Tài khoản',
  users: 'Tài khoản',
  report: 'Báo cáo vi phạm',
  reports: 'Báo cáo vi phạm',
  group_message: 'Tin nhắn nhóm',
  group_messages: 'Tin nhắn nhóm',
  group_file: 'Tài liệu nhóm',
  group_files: 'Tài liệu nhóm',
  member_review: 'Đánh giá thành viên',
  member_reviews: 'Đánh giá thành viên',
  join_request: 'Yêu cầu tham gia',
  join_requests: 'Yêu cầu tham gia',
  simulated_meeting: 'Phiên họp Video call',
  simulated_meetings: 'Phiên họp Video call',
  availability_slot: 'Lịch rảnh nhóm',
  availability_slots: 'Lịch rảnh nhóm',
  user_role_assignment: 'Phân quyền quản trị',
  user_role_assignments: 'Phân quyền quản trị',
  system_config: 'Cấu hình hệ thống',
  system_configs: 'Cấu hình hệ thống',
}

export const AUDIT_ACTION_PRESETS = [
  { value: '', label: 'Tất cả hành động' },
  { value: 'APPROVE_GROUP', label: 'Phê duyệt phòng học (APPROVE_GROUP)' },
  { value: 'REJECT_GROUP', label: 'Từ chối phòng học (REJECT_GROUP)' },
  { value: 'LOCK_GROUP', label: 'Khóa phòng học (LOCK_GROUP)' },
  { value: 'UNLOCK_GROUP', label: 'Mở khóa phòng học (UNLOCK_GROUP)' },
  { value: 'ARCHIVE_GROUP', label: 'Lưu trữ / Giải tán phòng (ARCHIVE_GROUP)' },
  { value: 'RESTORE_GROUP', label: 'Khôi phục phòng lưu trữ (RESTORE_GROUP)' },
  {
    value: 'AUTO_ARCHIVE_INACTIVE_GROUP',
    label: 'Tự động lưu trữ phòng 21 ngày (AUTO_ARCHIVE_INACTIVE_GROUP)',
  },
  {
    value: 'UPDATE_USER_STATUS',
    label: 'Khóa / Mở khóa tài khoản (UPDATE_USER_STATUS)',
  },
  {
    value: 'CREATE_STAFF_USER',
    label: 'Tạo tài khoản quản trị (CREATE_STAFF_USER)',
  },
  {
    value: 'UPDATE_USER_ROLE_SCOPE',
    label: 'Cập nhật phạm vi quyền (UPDATE_USER_ROLE_SCOPE)',
  },
  { value: 'REVOKE_USER_ROLE', label: 'Thu hồi vai trò (REVOKE_USER_ROLE)' },
  { value: 'CLAIM_REPORT', label: 'Tiếp nhận báo cáo (CLAIM_REPORT)' },
  { value: 'ESCALATE_REPORT', label: 'Chuyển cấp báo cáo (ESCALATE_REPORT)' },
  { value: 'RESOLVE_REPORT', label: 'Xử lý vi phạm báo cáo (RESOLVE_REPORT)' },
  { value: 'REJECT_REPORT', label: 'Bác bỏ báo cáo (REJECT_REPORT)' },
]

const ACTION_LABELS = {
  APPROVE_GROUP: 'Phê duyệt phòng học',
  REJECT_GROUP: 'Từ chối phòng học',
  CREATE_GROUP_DIRECT: 'Tạo phòng trực tiếp',
  LOCK_GROUP: 'Khóa phòng học',
  UNLOCK_GROUP: 'Mở khóa phòng học',
  ARCHIVE_GROUP: 'Lưu trữ / Giải tán phòng',
  RESTORE_GROUP: 'Khôi phục phòng lưu trữ',
  WARN_INACTIVE_GROUP: 'Cảnh báo phòng 14 ngày không hoạt động',
  AUTO_ARCHIVE_INACTIVE_GROUP: 'Tự động lưu trữ phòng 21 ngày',
  UPDATE_GROUP_SETTINGS: 'Cập nhật cài đặt phòng',
  TRANSFER_LEADERSHIP: 'Chuyển quyền trưởng nhóm',
  UPDATE_USER_STATUS: 'Cập nhật trạng thái tài khoản',
  CREATE_STAFF_USER: 'Tạo tài khoản quản trị',
  ASSIGN_ROLE: 'Phân công vai trò',
  UPDATE_USER_ROLE_SCOPE: 'Cập nhật phạm vi phân quyền',
  REVOKE_ROLE: 'Thu hồi vai trò',
  REVOKE_USER_ROLE: 'Thu hồi vai trò',
  CLAIM_REPORT: 'Tiếp nhận báo cáo',
  ESCALATE_REPORT: 'Chuyển cấp báo cáo',
  RESOLVE_REPORT: 'Kết luận báo cáo vi phạm',
  REJECT_REPORT: 'Bác bỏ báo cáo',
  DELETE_MESSAGE: 'Thu hồi tin nhắn',
  SOFT_DELETE_FILE: 'Xóa mềm tài liệu',
}

export function isValidUuid(value) {
  return UUID_PATTERN.test(String(value || '').trim())
}

export function getEntityLabel(entityType) {
  const key = String(entityType || '')
    .trim()
    .toLowerCase()
  return ENTITY_LABELS[key] || entityType || 'Hệ thống'
}

export function getActionLabel(action) {
  const raw = String(action || '').trim()
  return ACTION_LABELS[raw] || raw || 'Thao tác hệ thống'
}

export function getActionTone(action) {
  const upper = String(action || '').toUpperCase()
  if (
    upper.includes('REJECT') ||
    upper.includes('LOCK') ||
    upper.includes('ARCHIVE') ||
    upper.includes('REVOKE') ||
    upper.includes('DISABLE') ||
    upper.includes('SUSPEND') ||
    upper.includes('DELETE')
  ) {
    if (upper.includes('UNLOCK')) {
      return 'bg-ulc-success-bg text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success'
    }
    return 'bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger'
  }
  if (
    upper.includes('APPROVE') ||
    upper.includes('RESTORE') ||
    upper.includes('UNLOCK') ||
    upper.includes('RESOLVE') ||
    upper.includes('CREATE')
  ) {
    return 'bg-ulc-success-bg text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success'
  }
  if (
    upper.includes('ESCALATE') ||
    upper.includes('WARN') ||
    upper.includes('CLAIM') ||
    upper.includes('FLAG')
  ) {
    return 'bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning'
  }
  return 'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
}

function getBaseUrl() {
  return String(API_BASE_URL || '')
    .trim()
    .replace(/\/+$/, '')
}

async function requestAnalyticsApi(path, { signal } = {}) {
  const session = getAuthSession()
  const token = session?.accessToken || session?.token || ''
  if (!token) {
    throw new ApiError('Bạn cần đăng nhập tài khoản quản trị để tiếp tục.', {
      status: 401,
      errorCode: 'UNAUTHORIZED',
    })
  }

  let response
  try {
    response = await fetch(`${getBaseUrl()}${path}`, {
      method: 'GET',
      signal,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new ApiError(
      'Không thể kết nối tới máy chủ. Vui lòng kiểm tra Backend đã khởi chạy chưa.',
      { status: 0, errorCode: 'NETWORK_ERROR' },
    )
  }

  const payload = await response.json().catch(() => null)
  if (!response.ok || payload?.success === false) {
    if (response.status === 401) clearAuthSession()
    throw new ApiError(
      payload?.message || 'Không thể tải dữ liệu quản trị. Vui lòng thử lại.',
      {
        status: response.status,
        errorCode: payload?.errorCode || `HTTP_${response.status}`,
      },
    )
  }

  return payload?.data ?? {}
}

function normalizeDepartment(raw = {}) {
  return {
    departmentId: String(
      raw.departmentId || raw.department_id || raw.id || '',
    ),
    code: raw.code || raw.departmentCode || raw.department_code || '',
    name: raw.name || raw.departmentName || raw.department_name || 'Khoa',
  }
}

function normalizeDashboardSummary(raw = {}) {
  const rawStatuses = raw.groupsByStatus ?? {}
  const groupsByStatus = {}
  GROUP_STATUS_ORDER.forEach((statusKey) => {
    groupsByStatus[statusKey] = Number(rawStatuses[statusKey]) || 0
  })

  const computedTotalGroups = Object.values(groupsByStatus).reduce(
    (sum, val) => sum + val,
    0,
  )
  const totalGroups =
    raw.totalGroups !== undefined && raw.totalGroups !== null
      ? Number(raw.totalGroups) || 0
      : computedTotalGroups
  const activeGroups =
    (groupsByStatus.Active || 0) + (groupsByStatus.Full || 0)
  const activeGroupRate =
    raw.activeGroupRate !== undefined && raw.activeGroupRate !== null
      ? Number(raw.activeGroupRate) || 0
      : totalGroups > 0
        ? Math.round((activeGroups / totalGroups) * 10000) / 100
        : 0

  const groupsByDepartment = Array.isArray(raw.groupsByDepartment)
    ? raw.groupsByDepartment.map((item, idx) => ({
        departmentId: String(
          item.departmentId ||
            item.department_id ||
            item.departmentCode ||
            idx,
        ),
        departmentCode: item.departmentCode || item.department_code || 'KHOA',
        departmentName:
          item.departmentName || item.department_name || 'Chưa đặt tên khoa',
        count: Number(item.count) || 0,
      }))
    : []

  const activityTrend7Days = Array.isArray(raw.activityTrend7Days)
    ? raw.activityTrend7Days.map((point) => ({
        date: String(point.date || ''),
        messages: Number(point.messages) || 0,
        files: Number(point.files) || 0,
        newMembers: Number(point.newMembers ?? point.new_members) || 0,
      }))
    : []

  return {
    scope: raw.scope === 'department' ? 'department' : 'school',
    departmentIds: Array.isArray(raw.departmentIds) ? raw.departmentIds : null,
    totalUsers: Number(raw.totalUsers) || 0,
    activeUsers: Number(raw.activeUsers) || 0,
    totalGroups,
    activeGroups,
    activeGroupRate,
    groupsByStatus,
    groupsByDepartment,
    pendingReportsCount: Number(raw.pendingReportsCount) || 0,
    activityTrend7Days,
  }
}

function normalizeAuditLogItem(item = {}) {
  return {
    logId: String(item.logId || item.log_id || ''),
    actorId: item.actorId || item.actor_id || null,
    actorName: item.actorName || item.actor_name || null,
    actorEmail: item.actorEmail || item.actor_email || null,
    action: String(item.action || ''),
    entityType: String(item.entityType || item.entity_type || ''),
    entityId: item.entityId || item.entity_id || null,
    reason: item.reason || null,
    metadata:
      item.metadata && typeof item.metadata === 'object' ? item.metadata : null,
    createdAt: item.createdAt || item.created_at || null,
  }
}

/* ---------------- Mock Data (chỉ dùng khi VITE_USE_MOCK_API=true) ---------------- */

const MOCK_DEPTS = [
  {
    departmentId: '11111111-1111-4111-8111-111111111101',
    code: 'CNTT',
    name: 'Công nghệ thông tin',
    count: 28,
  },
  {
    departmentId: '11111111-1111-4111-8111-111111111102',
    code: 'TOAN',
    name: 'Toán - Tin học',
    count: 15,
  },
  {
    departmentId: '11111111-1111-4111-8111-111111111103',
    code: 'VL',
    name: 'Vật lý - Vật lý kỹ thuật',
    count: 9,
  },
  {
    departmentId: '11111111-1111-4111-8111-111111111104',
    code: 'HH',
    name: 'Hóa học',
    count: 8,
  },
  {
    departmentId: '11111111-1111-4111-8111-111111111105',
    code: 'SH',
    name: 'Sinh học - Công nghệ sinh học',
    count: 7,
  },
]

function buildMockTrend(multiplier = 1) {
  const base = [
    { messages: 92, files: 11, newMembers: 14 },
    { messages: 118, files: 15, newMembers: 19 },
    { messages: 105, files: 9, newMembers: 12 },
    { messages: 146, files: 21, newMembers: 24 },
    { messages: 134, files: 17, newMembers: 16 },
    { messages: 168, files: 23, newMembers: 27 },
    { messages: 152, files: 19, newMembers: 21 },
  ]
  const today = new Date()
  return base.map((row, idx) => {
    const d = new Date(today)
    d.setDate(today.getDate() - (6 - idx))
    const yyyy = d.getFullYear()
    const mm = String(d.getMonth() + 1).padStart(2, '0')
    const dd = String(d.getDate()).padStart(2, '0')
    return {
      date: `${yyyy}-${mm}-${dd}`,
      messages: Math.max(1, Math.round(row.messages * multiplier)),
      files: Math.max(0, Math.round(row.files * multiplier)),
      newMembers: Math.max(0, Math.round(row.newMembers * multiplier)),
    }
  })
}

const MOCK_AUDIT_LOGS = [
  {
    logId: '990e8400-e29b-41d4-a716-446655440001',
    actorId: '550e8400-e29b-41d4-a716-446655440001',
    actorName: 'Quản trị viên Trường',
    actorEmail: 'admin.demo@hcmus.edu.vn',
    action: 'RESTORE_GROUP',
    entityType: 'study_group',
    entityId: '770e8400-e29b-41d4-a716-446655440011',
    reason: 'Chấp thuận khiếu nại khôi phục phòng ôn tập sau kỳ thi giữa kỳ.',
    metadata: {
      previousStatus: 'Archived',
      newStatus: 'Active',
      departmentId: '11111111-1111-4111-8111-111111111101',
      groupName: 'Nhóm Ôn Thi CSDL HK1',
    },
    createdAt: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
  },
  {
    logId: '990e8400-e29b-41d4-a716-446655440002',
    actorId: '550e8400-e29b-41d4-a716-446655440002',
    actorName: 'Admin Khoa CNTT',
    actorEmail: 'deptadmin.cntt.demo@hcmus.edu.vn',
    action: 'APPROVE_GROUP',
    entityType: 'study_group',
    entityId: '770e8400-e29b-41d4-a716-446655440012',
    reason: 'Đủ điều kiện mở nhóm học thuật môn Cấu trúc dữ liệu.',
    metadata: {
      previousStatus: 'Pending Approval',
      newStatus: 'Active',
      departmentId: '11111111-1111-4111-8111-111111111101',
    },
    createdAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
  },
  {
    logId: '990e8400-e29b-41d4-a716-446655440003',
    actorId: '550e8400-e29b-41d4-a716-446655440003',
    actorName: 'Kiểm duyệt viên CNTT',
    actorEmail: 'moderator.cntt.demo@hcmus.edu.vn',
    action: 'ESCALATE_REPORT',
    entityType: 'report',
    entityId: '880e8400-e29b-41d4-a716-446655440021',
    reason: 'Phát hiện chia sẻ tài liệu vi phạm quy chế thi, chuyển cấp Khoa xử lý.',
    metadata: {
      escalateTo: 'DepartmentAdmin',
      targetType: 'File',
      departmentId: '11111111-1111-4111-8111-111111111101',
    },
    createdAt: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
  },
  {
    logId: '990e8400-e29b-41d4-a716-446655440004',
    actorId: '550e8400-e29b-41d4-a716-446655440001',
    actorName: 'Quản trị viên Trường',
    actorEmail: 'admin.demo@hcmus.edu.vn',
    action: 'UPDATE_USER_STATUS',
    entityType: 'user',
    entityId: '660e8400-e29b-41d4-a716-446655440099',
    reason: 'Khóa tạm thời do spam báo cáo sai sự thật nhiều lần.',
    metadata: {
      previousStatus: 'Active',
      newStatus: 'Temporarily Suspended',
    },
    createdAt: new Date(Date.now() - 26 * 3600 * 1000).toISOString(),
  },
  {
    logId: '990e8400-e29b-41d4-a716-446655440005',
    actorId: null,
    actorName: 'Hệ thống (Cron)',
    actorEmail: null,
    action: 'AUTO_ARCHIVE_INACTIVE_GROUP',
    entityType: 'study_group',
    entityId: '770e8400-e29b-41d4-a716-446655440019',
    reason: 'Phòng không phát sinh tương tác hợp lệ sau 21 ngày (14+7 ngày).',
    metadata: {
      departmentId: '11111111-1111-4111-8111-111111111102',
      inactiveDays: 21,
    },
    createdAt: new Date(Date.now() - 50 * 3600 * 1000).toISOString(),
  },
]

/* ---------------- Public API ---------------- */

export async function fetchAnalyticsDepartments({ signal } = {}) {
  if (USE_MOCK_API) {
    return MOCK_DEPTS.map(normalizeDepartment)
  }
  const data = await requestAnalyticsApi('/api/study-groups/departments', {
    signal,
  })
  const list = Array.isArray(data) ? data : (data?.items ?? [])
  return list.map(normalizeDepartment).filter((item) => item.departmentId)
}

export async function fetchDashboardSummary({ departmentId = '', signal } = {}) {
  const cleanDept = departmentId.trim()
  if (cleanDept && !isValidUuid(cleanDept)) {
    throw new ApiError('Mã khoa lọc không đúng định dạng UUID.', {
      status: 400,
      errorCode: 'INVALID_REQUEST',
    })
  }

  if (USE_MOCK_API) {
    const selected = cleanDept
      ? MOCK_DEPTS.filter((d) => d.departmentId === cleanDept)
      : MOCK_DEPTS
    const ratio = cleanDept ? 0.38 : 1
    return normalizeDashboardSummary({
      scope: cleanDept ? 'department' : 'school',
      departmentIds: cleanDept ? [cleanDept] : null,
      totalUsers: Math.round(320 * ratio),
      activeUsers: Math.round(296 * ratio),
      groupsByStatus: {
        Active: Math.round(42 * ratio),
        Full: Math.round(8 * ratio),
        'Pending Approval': Math.max(1, Math.round(6 * ratio)),
        Locked: Math.round(2 * ratio),
        Archived: Math.round(5 * ratio),
        Rejected: Math.round(4 * ratio),
      },
      groupsByDepartment: selected.map((d) => ({
        departmentId: d.departmentId,
        departmentCode: d.code,
        departmentName: d.name,
        count: d.count,
      })),
      pendingReportsCount: Math.max(1, Math.round(4 * ratio)),
      activityTrend7Days: buildMockTrend(ratio),
    })
  }

  const query = new URLSearchParams()
  if (cleanDept) query.set('departmentId', cleanDept)
  const suffix = query.toString() ? `?${query}` : ''
  const data = await requestAnalyticsApi(
    `/api/admin/dashboard/summary${suffix}`,
    { signal },
  )
  return normalizeDashboardSummary(data)
}

export async function fetchAuditLogs(
  {
    actorId = '',
    departmentId = '',
    action = '',
    entityType = '',
    entityId = '',
    from = '',
    to = '',
    page = 1,
    limit = DEFAULT_AUDIT_LOG_LIMIT,
  } = {},
  { signal } = {},
) {
  const cleanActorId = actorId.trim()
  const cleanDeptId = departmentId.trim()
  const cleanAction = action.trim()
  const cleanEntityType = entityType.trim()
  const cleanEntityId = entityId.trim()
  const cleanFrom = from.trim()
  const cleanTo = to.trim()

  if (cleanActorId && !isValidUuid(cleanActorId)) {
    throw new ApiError(
      'Mã người thực hiện (actorId) phải đúng định dạng UUID.',
      { status: 400, errorCode: 'INVALID_REQUEST' },
    )
  }
  if (cleanEntityId && !isValidUuid(cleanEntityId)) {
    throw new ApiError('Mã đối tượng (entityId) phải đúng định dạng UUID.', {
      status: 400,
      errorCode: 'INVALID_REQUEST',
    })
  }
  if (cleanDeptId && !isValidUuid(cleanDeptId)) {
    throw new ApiError('Mã khoa lọc không đúng định dạng UUID.', {
      status: 400,
      errorCode: 'INVALID_REQUEST',
    })
  }
  if (cleanFrom && cleanTo && cleanFrom > cleanTo) {
    throw new ApiError(
      'Ngày bắt đầu không được lớn hơn ngày kết thúc.',
      { status: 400, errorCode: 'INVALID_DATE_RANGE' },
    )
  }

  if (USE_MOCK_API) {
    const filtered = MOCK_AUDIT_LOGS.filter((item) => {
      if (cleanActorId && item.actorId !== cleanActorId) return false
      if (
        cleanDeptId &&
        item.metadata?.departmentId &&
        item.metadata.departmentId !== cleanDeptId
      ) {
        return false
      }
      if (
        cleanAction &&
        !item.action.toLowerCase().includes(cleanAction.toLowerCase())
      ) {
        return false
      }
      if (
        cleanEntityType &&
        !item.entityType.toLowerCase().startsWith(cleanEntityType.toLowerCase())
      ) {
        return false
      }
      if (cleanEntityId && item.entityId !== cleanEntityId) return false
      const dateOnly = (item.createdAt || '').slice(0, 10)
      if (cleanFrom && dateOnly < cleanFrom) return false
      if (cleanTo && dateOnly > cleanTo) return false
      return true
    })
    const safePage = Math.max(1, Number(page) || 1)
    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 25))
    const start = (safePage - 1) * safeLimit
    const items = filtered
      .slice(start, start + safeLimit)
      .map(normalizeAuditLogItem)
    return {
      items,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total: filtered.length,
        totalPages:
          filtered.length > 0 ? Math.ceil(filtered.length / safeLimit) : 0,
      },
    }
  }

  const query = new URLSearchParams()
  if (cleanActorId) query.set('actorId', cleanActorId)
  if (cleanDeptId) query.set('departmentId', cleanDeptId)
  if (cleanAction)
    query.set('action', cleanAction.slice(0, MAX_ACTION_FILTER_LENGTH))
  if (cleanEntityType) query.set('entityType', cleanEntityType)
  if (cleanEntityId) query.set('entityId', cleanEntityId)
  if (cleanFrom) query.set('from', cleanFrom)
  if (cleanTo) query.set('to', cleanTo)
  query.set('page', String(Math.max(1, Number(page) || 1)))
  query.set(
    'limit',
    String(Math.max(1, Math.min(100, Number(limit) || DEFAULT_AUDIT_LOG_LIMIT))),
  )

  const data = await requestAnalyticsApi(`/api/admin/audit-logs?${query}`, {
    signal,
  })
  const pagination = data?.pagination ?? {}
  return {
    items: Array.isArray(data?.items)
      ? data.items.map(normalizeAuditLogItem)
      : [],
    pagination: {
      page: Number(pagination.page) || 1,
      limit: Number(pagination.limit) || DEFAULT_AUDIT_LOG_LIMIT,
      total: Number(pagination.total) || 0,
      totalPages: Number(pagination.totalPages) || 0,
    },
  }
}
