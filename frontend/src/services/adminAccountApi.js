import { API_BASE_URL, ApiError, clearAuthSession, getAuthSession } from './authApi'

/*
 * [T-14] Gọi API Quản trị Tài khoản & Phân công Phạm vi của T-13.
 * Hợp đồng API theo `docs/api-t13.md` (PR #22 — backend/app/modules/admin_users).
 * Chỉ `SchoolAdmin` được gọi; các vai trò khác nhận 403 FORBIDDEN từ server.
 *
 *   GET    /api/admin/users?q=&status=&role=&department_id=&page=&limit=
 *   PATCH  /api/admin/users/{user_id}/status              { status, reason }
 *   PUT    /api/admin/users/{user_id}/roles               { role, department_ids, assigned_category, reason }
 *   DELETE /api/admin/users/{user_id}/roles/{assignment_id}?reason=
 *   GET    /api/study-groups/departments                  (danh sách Khoa có sẵn)
 */

export const ACCOUNT_STATUS = {
  PENDING: 'Pending Verification',
  ACTIVE: 'Active',
  SUSPENDED: 'Temporarily Suspended',
  DISABLED: 'Disabled',
}

export const ACCOUNT_STATUS_LABELS = {
  [ACCOUNT_STATUS.PENDING]: 'Chờ xác thực OTP',
  [ACCOUNT_STATUS.ACTIVE]: 'Đang hoạt động',
  [ACCOUNT_STATUS.SUSPENDED]: 'Khóa tạm thời',
  [ACCOUNT_STATUS.DISABLED]: 'Vô hiệu hóa',
}

export const SYSTEM_ROLE = {
  STUDENT: 'Student',
  MODERATOR: 'Moderator',
  DEPARTMENT_ADMIN: 'DepartmentAdmin',
  SCHOOL_ADMIN: 'SchoolAdmin',
}

export const SYSTEM_ROLE_LABELS = {
  [SYSTEM_ROLE.STUDENT]: 'Sinh viên',
  [SYSTEM_ROLE.MODERATOR]: 'Người kiểm duyệt',
  [SYSTEM_ROLE.DEPARTMENT_ADMIN]: 'Admin khoa',
  [SYSTEM_ROLE.SCHOOL_ADMIN]: 'Admin trường',
}

// Vai trò được gán qua PUT /roles (AssignableStaffRole)
export const ASSIGNABLE_ROLES = [SYSTEM_ROLE.DEPARTMENT_ADMIN, SYSTEM_ROLE.MODERATOR]

// assigned_category của Người kiểm duyệt — theo docs/api-t13.md mục 3.4
export const MODERATOR_CATEGORIES = [
  { value: 'Spam', label: 'Spam' },
  { value: 'Academic', label: 'Học thuật' },
  { value: 'Harassment', label: 'Quấy rối' },
  { value: 'General', label: 'Chung' },
]

// Giới hạn khớp schemas.py: reason ≤ 1000, limit 1..50
export const MAX_REASON_LENGTH = 1000
export const PAGE_LIMIT = 20
export const MAX_PAGE_LIMIT = 50

const ADMIN_USERS_PATH = '/api/admin/users'
const DEPARTMENTS_PATH = '/api/study-groups/departments'

async function requestApi(path, { method = 'GET', body } = {}) {
  const session = getAuthSession()
  let response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(session?.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError('Không thể kết nối tới máy chủ. Hãy kiểm tra Backend đã chạy chưa.', {
      status: 0,
      errorCode: 'NETWORK_ERROR',
    })
  }

  let payload
  try {
    payload = await response.json()
  } catch {
    payload = null
  }

  if (!response.ok || payload?.success === false) {
    // [NFR-SEC-02] Xóa phiên hết hạn trước khi ném lỗi để tránh vòng lặp 401
    if (response.status === 401) clearAuthSession()
    throw new ApiError(payload?.message || 'Yêu cầu thất bại. Vui lòng thử lại.', {
      status: response.status,
      errorCode: payload?.errorCode || 'HTTP_ERROR',
    })
  }
  return payload
}

function userPath(userId) {
  return `${ADMIN_USERS_PATH}/${encodeURIComponent(userId)}`
}

function cleanReason(reason) {
  const trimmed = (reason || '').trim()
  return trimmed || null
}

/** GET /api/study-groups/departments -> [{ departmentId, code, name }] */
export async function fetchDepartments() {
  const payload = await requestApi(DEPARTMENTS_PATH)
  return payload?.data ?? []
}

/** 3.1 — GET /api/admin/users -> { items, total, page, limit } */
export async function fetchAdminUsers({
  q = '',
  status = '',
  role = '',
  departmentId = '',
  page = 1,
  limit = PAGE_LIMIT,
} = {}) {
  const query = new URLSearchParams()
  if (q.trim()) query.set('q', q.trim())
  if (status) query.set('status', status)
  if (role) query.set('role', role)
  if (departmentId) query.set('department_id', departmentId)
  query.set('page', String(page))
  query.set('limit', String(Math.min(Math.max(limit, 1), MAX_PAGE_LIMIT)))

  const payload = await requestApi(`${ADMIN_USERS_PATH}?${query}`)
  const data = payload?.data ?? {}
  return {
    items: data.items ?? [],
    total: data.total ?? 0,
    page: data.page ?? page,
    limit: data.limit ?? limit,
  }
}

/**
 * 3.3 — PATCH /api/admin/users/{user_id}/status
 * Khóa tạm thời / Vô hiệu hóa: bắt buộc reason (LOCK_REASON_REQUIRED). Mở khóa: reason tùy chọn.
 * Trả về user đã cập nhật.
 */
export async function updateUserStatus({ userId, status, reason }) {
  const payload = await requestApi(`${userPath(userId)}/status`, {
    method: 'PATCH',
    body: { status, reason: cleanReason(reason) },
  })
  return payload?.data
}

/**
 * 3.5 — PUT /api/admin/users/{user_id}/roles
 * THAY THẾ toàn bộ phạm vi của `role` (không ảnh hưởng vai trò khác).
 * DepartmentAdmin bắt buộc ≥ 1 khoa (DEPARTMENT_REQUIRED). Moderator: [] = hàng đợi chung.
 * Trả về user đã cập nhật.
 */
export async function updateUserRoleScope({ userId, role, departmentIds = [], assignedCategory, reason }) {
  const payload = await requestApi(`${userPath(userId)}/roles`, {
    method: 'PUT',
    body: {
      role,
      department_ids: departmentIds,
      assigned_category: role === SYSTEM_ROLE.MODERATOR ? assignedCategory || null : null,
      reason: cleanReason(reason),
    },
  })
  return payload?.data
}

/** 3.6 — DELETE /api/admin/users/{user_id}/roles/{assignment_id}?reason= — trả về user đã cập nhật */
export async function revokeUserRole({ userId, assignmentId, reason }) {
  const cleaned = cleanReason(reason)
  const suffix = cleaned ? `?${new URLSearchParams({ reason: cleaned })}` : ''
  const payload = await requestApi(
    `${userPath(userId)}/roles/${encodeURIComponent(assignmentId)}${suffix}`,
    { method: 'DELETE' },
  )
  return payload?.data
}

/**
 * [FR-ADMIN-01] POST /api/admin/users/staff — Tạo mới tài khoản Admin khoa / Người kiểm duyệt.
 */
export async function createStaffAccount({
  email,
  fullName,
  password,
  role,
  departmentIds = [],
  assignedCategory = '',
}) {
  const payload = await requestApi(`${ADMIN_USERS_PATH}/staff`, {
    method: 'POST',
    body: {
      email: (email || '').trim().toLowerCase(),
      full_name: (fullName || '').trim(),
      password,
      role,
      department_ids: departmentIds,
      assigned_category:
        role === SYSTEM_ROLE.MODERATOR ? assignedCategory || null : null,
    },
  })
  return payload?.data
}
