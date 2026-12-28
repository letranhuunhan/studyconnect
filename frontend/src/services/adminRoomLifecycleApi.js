import {
  API_BASE_URL,
  ApiError,
  USE_MOCK_API,
  clearAuthSession,
  getAuthSession,
} from './authApi'
import {
  DEFAULT_MOCK_DEPARTMENT,
  LIFECYCLE_STORAGE_KEY,
  MOCK_DEPARTMENTS,
  mockArchiveAdminRoom,
  mockFetchLifecycleRooms,
  mockLockAdminRoom,
  mockResetLifecycleRooms,
  mockRestoreAdminRoom,
  mockUnlockAdminRoom,
} from './adminRoomLifecycleMockApi'

/*
 * [T-36] Service Quản lý vòng đời phòng học (Khóa / Mở khóa / Giải tán -> Archived / Khôi phục).
 * Tách riêng hoàn toàn khỏi `adminRoomApi.js` của TV-10 để tránh xung đột.
 *
 * Hợp đồng API theo `docs/api-contract/API_Contract_4_Squads.md` & `docs/api-contract/openapi.yaml`:
 *   GET  /api/admin/study-groups?status=&department_id=
 *   GET  /api/study-groups/departments
 *   POST /api/admin/study-groups/{group_id}/lock      { reason }
 *   POST /api/admin/study-groups/{group_id}/unlock    ({ reason } tùy chọn)
 *   POST /api/admin/study-groups/{group_id}/archive   { reason }
 *   POST /api/admin/study-groups/{group_id}/restore   { reason } (chỉ SchoolAdmin)
 *
 * Chế độ thật 100% khi VITE_USE_MOCK_API !== 'true' (tuyệt đối không tự fallback sang mock).
 */

export {
  USE_MOCK_API,
  LIFECYCLE_STORAGE_KEY,
  MOCK_DEPARTMENTS,
  DEFAULT_MOCK_DEPARTMENT,
}

export const ARCHIVED_RETENTION_DAYS = 90
export const INACTIVITY_WARNING_DAYS = 14
export const INACTIVITY_ARCHIVE_DAYS = 21
export const MIN_REASON_LENGTH = 3
export const MAX_REASON_LENGTH = 1000
export const MAX_RESTORE_REASON_LENGTH = 500

const ADMIN_GROUPS_PATH = '/api/admin/study-groups'
const DEPARTMENTS_PATH = '/api/study-groups/departments'
const MS_PER_DAY = 24 * 60 * 60 * 1000

export const ADMIN_ROLE = {
  SCHOOL_ADMIN: 'SchoolAdmin',
  DEPARTMENT_ADMIN: 'DepartmentAdmin',
  STUDENT: 'Student',
}

export const LIFECYCLE_ROOM_STATUS = {
  ACTIVE: 'Active',
  FULL: 'Full',
  LOCKED: 'Locked',
  ARCHIVED: 'Archived',
}

export const LIFECYCLE_STATUS_LIST = [
  LIFECYCLE_ROOM_STATUS.ACTIVE,
  LIFECYCLE_ROOM_STATUS.FULL,
  LIFECYCLE_ROOM_STATUS.LOCKED,
  LIFECYCLE_ROOM_STATUS.ARCHIVED,
]

export const LIFECYCLE_STATUS_LABELS = {
  [LIFECYCLE_ROOM_STATUS.ACTIVE]: 'Đang hoạt động',
  [LIFECYCLE_ROOM_STATUS.FULL]: 'Đã đủ chỗ',
  [LIFECYCLE_ROOM_STATUS.LOCKED]: 'Đang khóa',
  [LIFECYCLE_ROOM_STATUS.ARCHIVED]: 'Đã lưu trữ',
}

export const ARCHIVE_SOURCE = {
  ADMIN_DISSOLVED: 'ADMIN_DISSOLVED',
  AUTO_INACTIVE: 'AUTO_INACTIVE',
}

function getBaseUrl() {
  return (API_BASE_URL || 'http://localhost:8000').trim().replace(/\/+$/, '')
}

function createAuthRequiredError(
  message = 'Phiên đăng nhập đã hết hạn hoặc bạn chưa đăng nhập. Vui lòng đăng nhập lại.',
  errorCode = 'UNAUTHORIZED',
) {
  const err = new ApiError(message, { status: 401, errorCode })
  err.requiresAuth = true
  return err
}

function resolveReopenedStatus(room) {
  if (room?.currentMembers === null || room?.currentMembers === undefined) {
    return LIFECYCLE_ROOM_STATUS.ACTIVE
  }
  return room.currentMembers >= room.maxMembers
    ? LIFECYCLE_ROOM_STATUS.FULL
    : LIFECYCLE_ROOM_STATUS.ACTIVE
}

export function normalizeLifecycleRoom(raw = {}) {
  const maxMembers = Number(raw.maxMembers ?? raw.max_members ?? 10)
  const rawCurrent = raw.currentMembers ?? raw.current_members
  const parsedCurrent =
    rawCurrent !== undefined && rawCurrent !== null && rawCurrent !== ''
      ? Number(rawCurrent)
      : null
  const currentMembers =
    parsedCurrent !== null && Number.isFinite(parsedCurrent)
      ? parsedCurrent
      : null

  return {
    groupId: raw.groupId || raw.group_id || raw.id,
    name: raw.name || 'Phòng học chưa đặt tên',
    subjectName: raw.subjectName || raw.subject_name || 'Chưa cập nhật môn học',
    groupType: raw.groupType || raw.group_type || 'Học nhóm',
    departmentId: raw.departmentId || raw.department_id || null,
    departmentCode: raw.departmentCode || raw.department_code || '',
    departmentName: raw.departmentName || raw.department_name || 'Chưa gán khoa',
    major: raw.major || '',
    purpose: raw.purpose || '',
    description: raw.description || '',
    privacy: raw.privacy || 'Public',
    currentMembers,
    maxMembers,
    requireApproval: Boolean(raw.requireApproval ?? raw.require_approval),
    status: raw.status || LIFECYCLE_ROOM_STATUS.ACTIVE,
    leaderName:
      raw.leaderName ||
      raw.leader_name ||
      raw.creatorName ||
      raw.creator_name ||
      'Chưa rõ',
    leaderEmail:
      raw.leaderEmail ||
      raw.leader_email ||
      raw.creatorEmail ||
      raw.creator_email ||
      '',
    createdAt: raw.createdAt || raw.created_at || null,
    updatedAt: raw.updatedAt || raw.updated_at || null,
    lastActivityAt:
      raw.lastActivityAt ||
      raw.last_activity_at ||
      raw.updatedAt ||
      raw.updated_at ||
      raw.createdAt ||
      raw.created_at ||
      null,
    inactivityWarnedAt:
      raw.inactivityWarnedAt || raw.inactivity_warned_at || null,
    lockedAt: raw.lockedAt || raw.locked_at || null,
    lockReason:
      raw.lockReason ||
      raw.lock_reason ||
      raw.statusReason ||
      raw.status_reason ||
      '',
    archivedAt: raw.archivedAt || raw.archived_at || null,
    archiveReason:
      raw.archiveReason ||
      raw.archive_reason ||
      raw.dissolveReason ||
      raw.dissolve_reason ||
      raw.reason ||
      '',
    archiveSource: raw.archiveSource || raw.archive_source || null,
    restoredAt: raw.restoredAt || raw.restored_at || null,
    restoreReason: raw.restoreReason || raw.restore_reason || '',
  }
}

export function getArchiveRetentionInfo(archivedAt, nowMs = Date.now()) {
  if (!archivedAt) {
    return {
      hasArchivedAt: false,
      archivedDate: null,
      retentionUntil: null,
      elapsedDays: null,
      remainingDays: null,
      progressPercent: null,
      hasReachedMinimum: false,
    }
  }

  const archivedDate = new Date(archivedAt)
  const archivedTime = archivedDate.getTime()
  if (Number.isNaN(archivedTime)) {
    return {
      hasArchivedAt: false,
      archivedDate: null,
      retentionUntil: null,
      elapsedDays: null,
      remainingDays: null,
      progressPercent: null,
      hasReachedMinimum: false,
    }
  }

  const elapsedDays = Math.max(
    0,
    Math.floor((nowMs - archivedTime) / MS_PER_DAY),
  )
  const remainingDays = Math.max(0, ARCHIVED_RETENTION_DAYS - elapsedDays)
  const retentionUntil = new Date(
    archivedTime + ARCHIVED_RETENTION_DAYS * MS_PER_DAY,
  )
  const progressPercent = Math.min(
    100,
    Math.round((elapsedDays / ARCHIVED_RETENTION_DAYS) * 100),
  )

  return {
    hasArchivedAt: true,
    archivedDate,
    retentionUntil,
    elapsedDays,
    remainingDays,
    progressPercent,
    hasReachedMinimum: elapsedDays >= ARCHIVED_RETENTION_DAYS,
  }
}

function validateReason(
  reason,
  requiredMessage,
  maxLength = MAX_REASON_LENGTH,
) {
  const trimmed = (reason || '').trim()
  if (!trimmed) {
    throw new ApiError(requiredMessage, {
      status: 400,
      errorCode: 'REASON_REQUIRED',
    })
  }
  if (trimmed.length < MIN_REASON_LENGTH) {
    throw new ApiError(
      `Lý do cần tối thiểu ${MIN_REASON_LENGTH} ký tự để lưu nhật ký kiểm toán.`,
      {
        status: 400,
        errorCode: 'INVALID_REQUEST',
      },
    )
  }
  if (trimmed.length > maxLength) {
    throw new ApiError(
      `Lý do không được vượt quá ${maxLength} ký tự.`,
      {
        status: 400,
        errorCode: 'INVALID_REQUEST',
      },
    )
  }
  return trimmed
}

function extractValidationDetail(payload, isUnmountedFastApiRoute) {
  if (Array.isArray(payload?.details) && payload.details.length > 0) {
    const firstDetail = payload.details[0]
    if (typeof firstDetail === 'string') return firstDetail
    if (firstDetail?.message) return firstDetail.message
  }
  if (Array.isArray(payload?.detail) && payload.detail.length > 0) {
    const first = payload.detail[0]
    if (typeof first === 'string') return first
    if (first?.msg) return first.msg
  }
  if (typeof payload?.detail === 'string' && !isUnmountedFastApiRoute) {
    return payload.detail
  }
  return ''
}

async function requestLifecycleApi(
  path,
  { method = 'GET', body, requireAuth = true } = {},
) {
  const session = getAuthSession()
  const token = session?.accessToken || session?.token || ''

  if (requireAuth && !token) {
    throw createAuthRequiredError(
      'Vui lòng đăng nhập bằng tài khoản quản trị để tiếp tục.',
      'AUTH_REQUIRED',
    )
  }

  let response
  try {
    response = await fetch(`${getBaseUrl()}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(
      'Không thể kết nối tới máy chủ Backend. Vui lòng kiểm tra Backend đã chạy (cổng 8000) và cấu hình CORS.',
      { status: 0, errorCode: 'NETWORK_ERROR' },
    )
  }

  let payload
  try {
    payload = await response.json()
  } catch {
    payload = null
  }

  if (!response.ok || payload?.success === false) {
    // [NFR-SEC-02] Xóa ngay JWT hết hạn khỏi localStorage để tránh vòng lặp redirect /login
    if (response.status === 401) {
      clearAuthSession()
      throw createAuthRequiredError(
        payload?.message ||
          'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.',
        payload?.errorCode || 'UNAUTHORIZED',
      )
    }

    const isUnmountedFastApiRoute =
      response.status === 404 &&
      (payload?.errorCode === 'ROUTE_NOT_FOUND' ||
        (!payload?.errorCode && payload?.detail === 'Not Found'))

    const detailMessage = extractValidationDetail(
      payload,
      isUnmountedFastApiRoute,
    )

    throw new ApiError(
      isUnmountedFastApiRoute
        ? 'API quản lý vòng đời phòng học (T-35) chưa khả dụng trên máy chủ Backend.'
        : detailMessage ||
            payload?.message ||
            'Yêu cầu thất bại. Vui lòng thử lại.',
      {
        status: response.status,
        errorCode: isUnmountedFastApiRoute
          ? 'ROUTE_NOT_FOUND'
          : payload?.errorCode || `HTTP_${response.status}`,
      },
    )
  }

  return payload
}

// =============================================================================
// PUBLIC API QUẢN LÝ VÒNG ĐỜI PHÒNG (THẬT 100% KHI VITE_USE_MOCK_API !== 'true')
// =============================================================================

/**
 * Đặt lại dữ liệu mẫu vòng đời phòng học (CHỈ dùng khi VITE_USE_MOCK_API === 'true').
 */
export function resetMockLifecycleRooms() {
  if (!USE_MOCK_API) {
    throw new ApiError(
      'Công cụ đặt lại dữ liệu mẫu chỉ khả dụng ở chế độ Mock (VITE_USE_MOCK_API=true).',
      { status: 400, errorCode: 'MOCK_ONLY' },
    )
  }
  return mockResetLifecycleRooms()
}

/**
 * Lấy danh sách Khoa cho bộ lọc của Admin trường.
 * GET /api/study-groups/departments
 */
export async function fetchLifecycleDepartments() {
  if (USE_MOCK_API) {
    return MOCK_DEPARTMENTS
  }

  try {
    const payload = await requestLifecycleApi(DEPARTMENTS_PATH, {
      requireAuth: false,
    })
    const items = Array.isArray(payload?.data) ? payload.data : []
    return items.map((item) => ({
      departmentId: item.departmentId || item.department_id,
      code: item.code || '',
      name: item.name || item.departmentName || '',
    }))
  } catch (error) {
    if (error?.status === 401 || error?.requiresAuth) {
      throw error
    }
    return []
  }
}

/**
 * Tải danh sách phòng vòng đời (Active, Full, Locked, Archived).
 * Gọi GET /api/admin/study-groups?status=... cho từng trạng thái vòng đời.
 */
export async function fetchLifecycleRooms({
  departmentId = '',
  actor = null,
} = {}) {
  if (USE_MOCK_API) {
    return mockFetchLifecycleRooms({ departmentId, actor }, normalizeLifecycleRoom)
  }

  const [statusResults, departments] = await Promise.all([
    Promise.all(
      LIFECYCLE_STATUS_LIST.map((statusValue) => {
        const query = new URLSearchParams({ status: statusValue })
        if (departmentId) query.set('department_id', departmentId)
        return requestLifecycleApi(`${ADMIN_GROUPS_PATH}?${query.toString()}`)
      }),
    ),
    fetchLifecycleDepartments(),
  ])

  const byId = new Map()
  statusResults.forEach((payload) => {
    const items = payload?.data?.items ?? []
    items.forEach((raw) => {
      const normalized = normalizeLifecycleRoom(raw)
      if (normalized.groupId) byId.set(normalized.groupId, normalized)
    })
  })

  return {
    rooms: Array.from(byId.values()),
    departments,
    source: 'api',
  }
}

/**
 * Khóa phòng học -> Locked (bắt buộc nhập lý do — FR-GROUP-07, FR-ADMIN-05).
 * POST /api/admin/study-groups/{group_id}/lock  { reason }
 */
export async function lockAdminRoom({
  groupId,
  reason,
  actor = null,
  roomSnapshot = null,
}) {
  const trimmedReason = validateReason(
    reason,
    'Bắt buộc nhập lý do khi khóa phòng học.',
  )

  if (USE_MOCK_API) {
    return mockLockAdminRoom(
      { groupId, trimmedReason, actor, roomSnapshot },
      normalizeLifecycleRoom,
    )
  }

  const payload = await requestLifecycleApi(
    `${ADMIN_GROUPS_PATH}/${encodeURIComponent(groupId)}/lock`,
    {
      method: 'POST',
      body: { reason: trimmedReason },
    },
  )
  const nowIso = new Date().toISOString()
  const updated = normalizeLifecycleRoom({
    ...(roomSnapshot || {}),
    ...(payload?.data || {}),
    status: payload?.data?.status || LIFECYCLE_ROOM_STATUS.LOCKED,
    lockedAt: payload?.data?.lockedAt || payload?.data?.locked_at || nowIso,
    lockReason:
      payload?.data?.lockReason || payload?.data?.lock_reason || trimmedReason,
  })
  return { room: updated, source: 'api' }
}

/**
 * Mở khóa phòng học đang Locked -> Active / Full (FR-GROUP-07, FR-ADMIN-05).
 * POST /api/admin/study-groups/{group_id}/unlock
 */
export async function unlockAdminRoom({
  groupId,
  reason = '',
  actor = null,
  roomSnapshot = null,
}) {
  const trimmedReason = (reason || '').trim()
  if (trimmedReason.length > MAX_REASON_LENGTH) {
    throw new ApiError(
      `Ghi chú không được vượt quá ${MAX_REASON_LENGTH} ký tự.`,
      {
        status: 400,
        errorCode: 'INVALID_REQUEST',
      },
    )
  }

  if (USE_MOCK_API) {
    return mockUnlockAdminRoom(
      { groupId, actor, roomSnapshot },
      normalizeLifecycleRoom,
    )
  }

  const payload = await requestLifecycleApi(
    `${ADMIN_GROUPS_PATH}/${encodeURIComponent(groupId)}/unlock`,
    {
      method: 'POST',
      body: trimmedReason ? { reason: trimmedReason } : undefined,
    },
  )
  const updated = normalizeLifecycleRoom({
    ...(roomSnapshot || {}),
    ...(payload?.data || {}),
    status:
      payload?.data?.status ||
      (roomSnapshot
        ? resolveReopenedStatus(roomSnapshot)
        : LIFECYCLE_ROOM_STATUS.ACTIVE),
    lockedAt: null,
    lockReason: '',
  })
  return { room: updated, source: 'api' }
}

/**
 * Giải tán phòng học -> Archived (lưu trữ tối thiểu 90 ngày, chặn thành viên truy cập — AC-09, BR-13).
 * POST /api/admin/study-groups/{group_id}/archive  { reason }
 */
export async function archiveAdminRoom({
  groupId,
  reason,
  actor = null,
  roomSnapshot = null,
}) {
  const trimmedReason = validateReason(
    reason,
    'Bắt buộc nhập lý do khi giải tán và lưu trữ phòng học.',
  )

  if (USE_MOCK_API) {
    return mockArchiveAdminRoom(
      { groupId, trimmedReason, actor, roomSnapshot },
      normalizeLifecycleRoom,
    )
  }

  const payload = await requestLifecycleApi(
    `${ADMIN_GROUPS_PATH}/${encodeURIComponent(groupId)}/archive`,
    {
      method: 'POST',
      body: { reason: trimmedReason },
    },
  )
  const nowIso = new Date().toISOString()
  const updated = normalizeLifecycleRoom({
    ...(roomSnapshot || {}),
    ...(payload?.data || {}),
    status: payload?.data?.status || LIFECYCLE_ROOM_STATUS.ARCHIVED,
    archivedAt:
      payload?.data?.archivedAt || payload?.data?.archived_at || nowIso,
    archiveReason:
      payload?.data?.archiveReason ||
      payload?.data?.archive_reason ||
      trimmedReason,
    archiveSource: ARCHIVE_SOURCE.ADMIN_DISSOLVED,
  })
  return { room: updated, source: 'api' }
}

/**
 * Khôi phục phòng Archived về hoạt động (CHỈ SchoolAdmin — OPEN-12, AC-09).
 * POST /api/admin/study-groups/{group_id}/restore  { reason }
 */
export async function restoreAdminRoom({
  groupId,
  reason,
  actor = null,
  roomSnapshot = null,
}) {
  const trimmedReason = validateReason(
    reason,
    'Vui lòng nhập ghi chú / lý do khôi phục phòng học.',
    MAX_RESTORE_REASON_LENGTH,
  )

  if (USE_MOCK_API) {
    return mockRestoreAdminRoom(
      { groupId, trimmedReason, actor, roomSnapshot },
      normalizeLifecycleRoom,
    )
  }

  const payload = await requestLifecycleApi(
    `${ADMIN_GROUPS_PATH}/${encodeURIComponent(groupId)}/restore`,
    {
      method: 'POST',
      body: { reason: trimmedReason },
    },
  )
  const nowIso = new Date().toISOString()
  const serverRestoredAt =
    payload?.data?.restoredAt || payload?.data?.restored_at || nowIso
  const updated = normalizeLifecycleRoom({
    ...(roomSnapshot || {}),
    ...(payload?.data || {}),
    status:
      payload?.data?.status ||
      (roomSnapshot
        ? resolveReopenedStatus(roomSnapshot)
        : LIFECYCLE_ROOM_STATUS.ACTIVE),
    archivedAt: null,
    archiveReason: '',
    archiveSource: null,
    inactivityWarnedAt: null,
    lastActivityAt: serverRestoredAt,
    restoredAt: serverRestoredAt,
    restoreReason: trimmedReason,
  })
  return { room: updated, source: 'api' }
}
