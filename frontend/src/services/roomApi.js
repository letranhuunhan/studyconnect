import {
  API_BASE_URL,
  ApiError,
  USE_MOCK_API,
  clearAuthSession,
  getAuthSession,
} from './authApi'
import {
  FULL_DEMO_ROOM_ID,
  MOCK_ROOMS,
  mockCancelJoinRequest,
  mockConfirmWaitlistSlot,
  mockCreateRoom,
  mockDeclineWaitlistSlot,
  mockGetAvailableFilterOptions,
  mockGetDepartments,
  mockGetPendingCreatedRooms,
  mockGetRoomById,
  mockJoinRoom,
  mockJoinWaitlist,
  mockLeaveRoom,
  mockLeaveWaitlist,
  mockResetRoomState,
  mockSearchRooms,
  mockSetGroupLimitReached,
  mockSimulateFillWaitlist,
  mockSimulateMemberLeave,
} from './roomMockApi'

// Re-export cờ chế độ Mock và dữ liệu mẫu để giữ nguyên 100% named exports của roomApi.js
export { USE_MOCK_API, FULL_DEMO_ROOM_ID, MOCK_ROOMS }

// Quy tắc nghiệp vụ SRS:
// - BR-03 / AC-03: Mỗi sinh viên tham gia tối đa 10 nhóm đang hoạt động / chờ duyệt
// - OPEN-02: Danh sách chờ tối đa 5 người & tự động giữ chỗ 24 giờ cho vị trí #1
// - OPEN-03: Phòng đã đủ sĩ số (Full) ẩn khỏi tìm kiếm chung nhưng vẫn mở được qua link trực tiếp /rooms/:roomId
export const MAX_WAITLIST_SIZE = 5
export const WAITLIST_HOLD_DURATION_MS = 24 * 60 * 60 * 1000
export const MAX_JOINED_GROUPS = 10
export const DEFAULT_ROOMS_PAGE_SIZE = 12

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Các mã lỗi từ server phản ánh trạng thái phòng / Waitlist vừa thay đổi cần đồng bộ lại UI ngay
const ROOM_STATE_SYNC_ERROR_CODES = new Set([
  'GROUP_FULL_USE_WAITLIST',
  'GROUP_NOT_FULL',
  'WAITLIST_FULL',
  'ALREADY_MEMBER',
  'WAITLIST_OFFER_EXPIRED',
  'NO_ACTIVE_WAITLIST_OFFER',
])

// Đầy đủ trạng thái phòng học theo AC-09 / OPEN-12 và enum PostgreSQL study_groups.status
export const ROOM_STATUS = {
  ACTIVE: 'Active',
  FULL: 'Full',
  PENDING_APPROVAL: 'Pending Approval',
  LOCKED: 'Locked',
  ARCHIVED: 'Archived',
  REJECTED: 'Rejected',
}

export const ROOM_PRIVACY = {
  PUBLIC: 'Public',
  PRIVATE: 'Private',
}

export const WAITLIST_STATUS = {
  WAITING: 'waiting',
  HOLDING: 'holding',
}

export const ROOM_TYPE_FILTER_OPTIONS = [
  { value: 'all', label: 'Tất cả chế độ' },
  { value: ROOM_PRIVACY.PUBLIC, label: 'Công khai' },
  { value: ROOM_PRIVACY.PRIVATE, label: 'Riêng tư' },
]

export const GROUP_TYPE_OPTIONS = [
  { value: 'Học nhóm', label: 'Học nhóm' },
  { value: 'Ôn thi', label: 'Ôn thi' },
  { value: 'Đồ án', label: 'Đồ án' },
  { value: 'Nghiên cứu', label: 'Nghiên cứu' },
]

// Khớp 100% 8 khoa seed trong backend/migrations/002_seed_departments.sql
export const MAJORS_BY_DEPARTMENT_CODE = {
  CNTT: [
    'Khoa học Máy tính',
    'Kỹ thuật Phần mềm',
    'Hệ thống Thông tin',
    'Trí tuệ Nhân tạo',
    'An toàn Thông tin',
    'Mạng máy tính',
  ],
  TOAN: ['Toán học', 'Toán ứng dụng', 'Khoa học Dữ liệu', 'Thống kê'],
  DT: ['Kỹ thuật Điện tử - Viễn thông', 'Thiết kế Vi mạch'],
  VL: ['Vật lý Kỹ thuật', 'Vật lý Tin học', 'Vật lý học'],
  HOA: ['Hóa học', 'Công nghệ Kỹ thuật Hóa học'],
  SH: ['Công nghệ Sinh học', 'Sinh học'],
  KHVL: ['Khoa học Vật liệu', 'Công nghệ Vật liệu'],
  MT: ['Khoa học Môi trường', 'Công nghệ Kỹ thuật Môi trường'],
}

export const FACULTY_OPTIONS = [
  'Công nghệ thông tin',
  'Toán - Tin học',
  'Điện tử - Viễn thông',
  'Vật lý - Vật lý kỹ thuật',
  'Hóa học',
  'Sinh học - Công nghệ sinh học',
  'Khoa học và Công nghệ Vật liệu',
  'Môi trường',
]

export const MAJORS_BY_FACULTY = {
  'Công nghệ thông tin': MAJORS_BY_DEPARTMENT_CODE.CNTT,
  'Toán - Tin học': MAJORS_BY_DEPARTMENT_CODE.TOAN,
  'Điện tử - Viễn thông': MAJORS_BY_DEPARTMENT_CODE.DT,
  'Vật lý - Vật lý kỹ thuật': MAJORS_BY_DEPARTMENT_CODE.VL,
  'Hóa học': MAJORS_BY_DEPARTMENT_CODE.HOA,
  'Sinh học - Công nghệ sinh học': MAJORS_BY_DEPARTMENT_CODE.SH,
  'Khoa học và Công nghệ Vật liệu': MAJORS_BY_DEPARTMENT_CODE.KHVL,
  'Môi trường': MAJORS_BY_DEPARTMENT_CODE.MT,
}

export const ALL_MAJORS = Array.from(
  new Set(Object.values(MAJORS_BY_DEPARTMENT_CODE).flat()),
)

function normalizeDepartmentKey(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s*[-–—]\s*/g, ' - ')
    .replace(/\s+/g, ' ')
}

const NORMALIZED_MAJORS_BY_NAME = Object.entries(MAJORS_BY_FACULTY).reduce(
  (acc, [name, majors]) => {
    acc[normalizeDepartmentKey(name)] = majors
    return acc
  },
  {
    // Tương thích dữ liệu cũ / mock nếu còn nhãn cũ
    [normalizeDepartmentKey('Khoa học liên ngành')]: [
      'Quản trị Công nghệ',
      'Khoa học Môi trường',
    ],
  },
)

/**
 * Tra cứu danh sách ngành theo thông tin khoa (ưu tiên dept.code từ DB thật,
 * fallback theo tên khoa đã normalize không phân biệt hoa/thường).
 */
export function getMajorsForDepartment(departmentOrName) {
  if (!departmentOrName) {
    return ALL_MAJORS
  }

  if (typeof departmentOrName === 'object') {
    const rawCode = String(departmentOrName.code || '')
      .trim()
      .toUpperCase()
    if (rawCode && MAJORS_BY_DEPARTMENT_CODE[rawCode]) {
      return MAJORS_BY_DEPARTMENT_CODE[rawCode]
    }
    const normalizedName = normalizeDepartmentKey(
      departmentOrName.name || departmentOrName.label || '',
    )
    if (normalizedName && NORMALIZED_MAJORS_BY_NAME[normalizedName]) {
      return NORMALIZED_MAJORS_BY_NAME[normalizedName]
    }
    return ALL_MAJORS
  }

  const rawText = String(departmentOrName).trim()
  const upperCode = rawText.toUpperCase()
  if (MAJORS_BY_DEPARTMENT_CODE[upperCode]) {
    return MAJORS_BY_DEPARTMENT_CODE[upperCode]
  }
  const normalizedName = normalizeDepartmentKey(rawText)
  if (normalizedName && NORMALIZED_MAJORS_BY_NAME[normalizedName]) {
    return NORMALIZED_MAJORS_BY_NAME[normalizedName]
  }
  return ALL_MAJORS
}

export const SUBJECT_SUGGESTIONS = [
  'Cấu trúc Dữ liệu & Giải thuật',
  'Nhập môn Công nghệ Phần mềm',
  'Cơ sở Dữ liệu',
  'Học máy (Machine Learning)',
  'Mạng máy tính',
  'Xác suất Thống kê',
  'Giải tích 2',
  'Đại số Tuyến tính',
  'Kỹ thuật Số & FPGA',
  'Vật lý Đại cương',
  'Hóa hữu cơ',
  'Sinh học Phân tử',
]

const GROUP_ROLE_LABELS = {
  Leader: 'Trưởng nhóm',
  ViceLeader: 'Phó nhóm',
  Member: 'Thành viên',
}

// ============================================================================
// XÁC THỰC & TẦNG GỌI API THẬT BACKEND (/api/study-groups)
// ============================================================================

/**
 * Trả về thông tin người dùng đã đăng nhập từ getAuthSession(), hoặc null nếu là khách (NFR-SEC-02).
 * Tuyệt đối KHÔNG tự tạo user giả khi chưa đăng nhập.
 */
export function getAuthenticatedUser() {
  const session = getAuthSession()
  if (!session?.accessToken || !session?.user) {
    return null
  }
  const userId = session.user.id || session.user.userId || null
  if (!userId) {
    return null
  }
  return {
    id: String(userId),
    userId: String(userId),
    fullName: session.user.fullName || session.user.full_name || 'Sinh viên',
    email: session.user.email || '',
    role: session.user.role || 'Student',
    facultyId: session.user.facultyId || session.user.faculty_id || null,
    status: session.user.status || 'Active',
  }
}

function buildAuthRequiredResult(
  message = 'Vui lòng đăng nhập bằng tài khoản sinh viên để thực hiện thao tác này.',
) {
  return {
    success: false,
    status: 401,
    code: 'AUTH_REQUIRED',
    requiresAuth: true,
    message,
  }
}

function encodeId(value) {
  return encodeURIComponent(String(value || '').trim())
}

export function isValidUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value.trim())
}

export function formatGroupRoleLabel(role) {
  return GROUP_ROLE_LABELS[role] || role || 'Thành viên'
}

/**
 * Gọi REST API thật tới Backend (/api/study-groups/...), luôn dùng API_BASE_URL
 * và gắn Authorization: Bearer <accessToken> từ getAuthSession() khi có token (Optional/Required JWT).
 */
async function requestRoomApi(
  path,
  { method = 'GET', body, query, sendAuth = true } = {},
) {
  let url = `${API_BASE_URL}${path}`
  if (query) {
    const params = new URLSearchParams()
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        params.set(key, String(value))
      }
    })
    const queryString = params.toString()
    if (queryString) {
      url += `?${queryString}`
    }
  }

  const session = sendAuth ? getAuthSession() : null
  const token = session?.accessToken || null

  let response
  try {
    response = await fetch(url, {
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
    // Xóa ngay token hết hạn khỏi localStorage để tránh vòng lặp quay về màn đã đăng nhập ở /login
    if (response.status === 401) {
      clearAuthSession()
    }
    const detailMessage =
      Array.isArray(payload?.details) && payload.details.length > 0
        ? payload.details[0]?.message
        : ''
    const fallbackMessage =
      response.status === 401
        ? 'Phiên đăng nhập đã hết hạn hoặc bạn chưa đăng nhập.'
        : 'Yêu cầu thất bại. Vui lòng thử lại.'
    throw new ApiError(
      detailMessage || payload?.message || fallbackMessage,
      {
        status: response.status,
        errorCode: payload?.errorCode || `HTTP_${response.status}`,
      },
    )
  }

  return payload
}

function mapApiErrorResult(error, fallbackMessage = 'Thao tác chưa thể hoàn tất.') {
  if (error instanceof ApiError) {
    const code = error.errorCode || 'UNKNOWN_ERROR'
    if (error.status === 401) {
      clearAuthSession()
      return {
        success: false,
        status: 401,
        code,
        requiresAuth: true,
        message:
          error.message ||
          'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.',
      }
    }
    if (code === 'INVALID_INVITE_CODE') {
      return {
        success: false,
        status: 403,
        code,
        message:
          'Mật khẩu phòng riêng tư không chính xác. Vui lòng kiểm tra lại với Trưởng nhóm.',
      }
    }
    if (code === 'GROUP_NOT_ACCESSIBLE') {
      return {
        success: false,
        status: 403,
        code,
        message:
          error.message ||
          'Phòng học chưa được phê duyệt hoặc đã bị khóa / lưu trữ.',
      }
    }
    if (code === 'MAX_GROUPS_REACHED') {
      return {
        success: false,
        status: 409,
        code,
        message:
          error.message ||
          `Bạn đã đạt giới hạn tối đa ${MAX_JOINED_GROUPS} nhóm (BR-03 / AC-03). Vui lòng rời ít nhất 1 nhóm trước khi tiếp tục.`,
      }
    }
    if (code === 'WAITLIST_FULL') {
      return {
        success: false,
        status: 409,
        code,
        message:
          error.message ||
          `Danh sách chờ đã đủ tối đa ${MAX_WAITLIST_SIZE} sinh viên (OPEN-02).`,
      }
    }
    return {
      success: false,
      status: error.status || 0,
      code,
      message: error.message || fallbackMessage,
    }
  }

  return {
    success: false,
    status: 0,
    code: 'UNKNOWN_ERROR',
    message: error?.message || fallbackMessage,
  }
}

/**
 * Chuẩn hóa lỗi thao tác tham gia / Waitlist và tự động tải lại chi tiết phòng
 * khi server báo trạng thái phòng / suất giữ chỗ đã thay đổi.
 */
async function mapActionErrorWithRoomSync(roomId, error, fallbackMessage) {
  const result = mapApiErrorResult(error, fallbackMessage)
  if (ROOM_STATE_SYNC_ERROR_CODES.has(result.code)) {
    try {
      const refreshed = await getRoomById(roomId)
      if (refreshed?.success && refreshed?.data) {
        result.data = refreshed.data
      }
    } catch {
      // Giữ nguyên thông điệp lỗi gốc nếu không tải lại được chi tiết phòng
    }
    result.forceWaitlistMode = result.code === 'GROUP_FULL_USE_WAITLIST'
  }
  return result
}

function normalizeBackendGroup(item = {}) {
  const currentMembers = Number(item.currentMembers ?? 0)
  const maxMembers = Number(item.maxMembers ?? 0)
  const availableSlots =
    item.availableSlots !== undefined && item.availableSlots !== null
      ? Number(item.availableSlots)
      : Math.max(0, maxMembers - currentMembers)
  const status = item.status || ROOM_STATUS.ACTIVE
  const isPrivate = item.privacy === ROOM_PRIVACY.PRIVATE
  const waitlistCount = Number(item.waitlistCount ?? 0)
  const waitlistLimit = Number(item.waitlistLimit ?? MAX_WAITLIST_SIZE)

  return {
    id: item.groupId || item.id,
    groupId: item.groupId || item.id,
    name: item.name || '',
    subject: item.subjectName || '',
    subjectName: item.subjectName || '',
    groupType: item.groupType || 'Học nhóm',
    departmentId: item.departmentId || null,
    faculty: item.departmentName || 'Chưa phân khoa',
    departmentName: item.departmentName || null,
    major: item.major || 'Chưa cập nhật',
    purpose: item.purpose || '',
    description: item.description || item.purpose || '',
    purposeCommitted: Boolean(item.purposeCommitted ?? true),
    privacy: isPrivate ? ROOM_PRIVACY.PRIVATE : ROOM_PRIVACY.PUBLIC,
    currentMembers,
    maxMembers,
    availableSlots,
    openUnreservedSlots: status === ROOM_STATUS.FULL ? 0 : availableSlots,
    waitlistCount,
    waitlistLimit,
    requireApproval: Boolean(item.requireApproval),
    // Backend xác thực mã mời (inviteCode) cho mọi phòng Private và không bao giờ trả mã gốc về FE
    hasJoinCode: isPrivate,
    status,
    rejectionReason: item.rejectionReason || item.rejection_reason || null,
    expiresAt: item.expiresAt || null,
    createdBy: item.createdBy || null,
    leaderName: item.leaderName || '',
    createdAt: item.createdAt || null,
    viewerContext: item.viewerContext || null,
  }
}

function normalizeBackendMember(item = {}) {
  const rawRole = item.groupRole || 'Member'
  return {
    id: String(item.userId || ''),
    userId: String(item.userId || ''),
    fullName: item.fullName || 'Sinh viên',
    avatarUrl: item.avatarUrl || null,
    groupRole: rawRole,
    role: formatGroupRoleLabel(rawRole),
    departmentName: item.departmentName || null,
    major: item.major || null,
    joinedAt: item.joinedAt || null,
  }
}

function normalizeBackendWaitlistEntry(item = {}, index = 0) {
  const isInvited = Boolean(item.isInvited)
  return {
    id: String(item.requestId || `wl-${index}`),
    requestId: String(item.requestId || ''),
    userId: String(item.userId || ''),
    fullName: item.fullName || 'Sinh viên',
    waitlistPosition: item.waitlistPosition ?? index + 1,
    isInvited,
    status: isInvited ? WAITLIST_STATUS.HOLDING : WAITLIST_STATUS.WAITING,
    holdExpiresAt: item.offerExpiresAt || null,
    joinedAt: null,
  }
}

/**
 * GET /api/study-groups/departments — lấy danh sách khoa phục vụ bộ lọc và form tạo phòng.
 */
export async function getDepartments() {
  if (USE_MOCK_API) {
    return mockGetDepartments(FACULTY_OPTIONS)
  }

  const payload = await requestRoomApi('/api/study-groups/departments', {
    method: 'GET',
    sendAuth: false,
  })
  return Array.isArray(payload?.data) ? payload.data : []
}

/**
 * GET /api/study-groups/me — lấy số nhóm hiện tại (BR-03 / AC-03) và danh sách phòng đã tạo chờ duyệt/từ chối.
 */
export async function getMyStudyGroups() {
  if (USE_MOCK_API) {
    return null
  }
  const currentUser = getAuthenticatedUser()
  if (!currentUser) {
    return null
  }
  const payload = await requestRoomApi('/api/study-groups/me', {
    method: 'GET',
    sendAuth: true,
  })
  return payload?.data || null
}

/**
 * GET /api/study-groups/{group_id}/members — lấy danh sách thành viên (chỉ dành cho thành viên phòng hoặc Admin).
 */
export async function getRoomMembers(roomId) {
  const payload = await requestRoomApi(
    `/api/study-groups/${encodeId(roomId)}/members`,
    { method: 'GET', sendAuth: true },
  )
  const items = Array.isArray(payload?.data?.items) ? payload.data.items : []
  return {
    total: Number(payload?.data?.total ?? items.length),
    items: items.map(normalizeBackendMember),
  }
}

/**
 * GET /api/study-groups/{group_id}/waitlist — lấy danh sách chờ (chỉ dành cho thành viên phòng hoặc người trong Waitlist).
 */
export async function getRoomWaitlist(roomId) {
  const payload = await requestRoomApi(
    `/api/study-groups/${encodeId(roomId)}/waitlist`,
    { method: 'GET', sendAuth: true },
  )
  const items = Array.isArray(payload?.data) ? payload.data : []
  return items.map(normalizeBackendWaitlistEntry)
}

export function getPendingCreatedRooms() {
  if (!USE_MOCK_API) return []
  return mockGetPendingCreatedRooms()
}

export function getAvailableFilterOptions() {
  if (USE_MOCK_API) {
    return mockGetAvailableFilterOptions({
      faculties: FACULTY_OPTIONS,
      majorsByFaculty: MAJORS_BY_FACULTY,
      allMajors: ALL_MAJORS,
    })
  }

  return {
    subjects: [...SUBJECT_SUGGESTIONS].sort((a, b) =>
      a.localeCompare(b, 'vi'),
    ),
    faculties: FACULTY_OPTIONS,
    majorsByFaculty: MAJORS_BY_FACULTY,
    allMajors: ALL_MAJORS,
  }
}

// ============================================================================
// PUBLIC API CHO CÁC TRANG PHÒNG HỌC (THẬT 100% KHI VITE_USE_MOCK_API !== 'true')
// ============================================================================

/**
 * Tìm kiếm và lọc danh sách phòng học đang hoạt động & còn chỗ.
 * API thật: GET /api/study-groups?q=...&subject_name=...&department_id=...&major=...&group_type=...&privacy=...&page=...&limit=...
 */
export async function searchRooms(filters = {}) {
  const {
    keyword = '',
    subject = '',
    faculty = '',
    departmentId = '',
    major = '',
    groupType = '',
    privacy = 'all',
    page = 1,
    limit = DEFAULT_ROOMS_PAGE_SIZE,
  } = filters

  const safePage = Math.max(1, Number.parseInt(String(page), 10) || 1)
  const safeLimit = Math.min(
    50,
    Math.max(1, Number.parseInt(String(limit), 10) || DEFAULT_ROOMS_PAGE_SIZE),
  )
  const resolvedGroupType = (groupType || filters.group_type || '').trim()

  if (USE_MOCK_API) {
    const mockRes = await mockSearchRooms(filters)
    if (!mockRes?.success || !mockRes?.data) {
      return mockRes
    }
    const allMatched = resolvedGroupType
      ? mockRes.data.rooms.filter(
          (room) => (room.groupType || 'Học nhóm') === resolvedGroupType,
        )
      : mockRes.data.rooms
    const total = allMatched.length
    const totalPages = Math.max(1, Math.ceil(total / safeLimit))
    const clampedPage = Math.min(safePage, totalPages)
    const startIdx = (clampedPage - 1) * safeLimit
    const pagedRooms = allMatched.slice(startIdx, startIdx + safeLimit)

    return {
      success: true,
      data: {
        ...mockRes.data,
        rooms: pagedRooms,
        total,
        pagination: {
          page: clampedPage,
          limit: safeLimit,
          total,
          totalPages,
        },
      },
    }
  }

  try {
    const resolvedDepartmentId = isValidUuid(departmentId)
      ? departmentId.trim()
      : isValidUuid(faculty)
        ? faculty.trim()
        : undefined

    const payload = await requestRoomApi('/api/study-groups', {
      method: 'GET',
      sendAuth: true,
      query: {
        q: keyword.trim() || undefined,
        subject_name: subject.trim() || undefined,
        department_id: resolvedDepartmentId,
        major: major.trim() || undefined,
        group_type: resolvedGroupType || undefined,
        privacy: privacy && privacy !== 'all' ? privacy : undefined,
        page: safePage,
        limit: safeLimit,
      },
    })

    const rawItems = Array.isArray(payload?.data?.items)
      ? payload.data.items
      : []
    const rooms = rawItems.map(normalizeBackendGroup)
    const paginationRaw = payload?.data?.pagination || {}
    const currentPage = Math.max(1, Number(paginationRaw.page ?? safePage))
    const currentLimit = Math.max(1, Number(paginationRaw.limit ?? safeLimit))
    const total = Math.max(0, Number(paginationRaw.total ?? rooms.length))
    const totalPages = Math.max(1, Math.ceil(total / currentLimit))

    return {
      success: true,
      data: {
        rooms,
        total,
        totalActiveAvailable: total,
        hiddenFullCount: 0,
        pagination: {
          page: currentPage,
          limit: currentLimit,
          total,
          totalPages,
        },
      },
    }
  } catch (error) {
    return mapApiErrorResult(error, 'Không thể tải danh sách phòng học.')
  }
}

/**
 * Tạo yêu cầu lập phòng học mới (mặc định Pending Approval theo BR-05 / FR-GROUP-03).
 * API thật: POST /api/study-groups (bắt buộc JWT — NFR-SEC-02).
 */
export async function createRoom(payload) {
  const currentUser = getAuthenticatedUser()
  if (!currentUser) {
    return buildAuthRequiredResult(
      'Vui lòng đăng nhập bằng tài khoản sinh viên trước khi gửi yêu cầu tạo phòng học.',
    )
  }

  if (USE_MOCK_API) {
    return mockCreateRoom(payload, currentUser)
  }

  if (!isValidUuid(payload.departmentId)) {
    return {
      success: false,
      status: 400,
      code: 'INVALID_DEPARTMENT',
      message:
        'Vui lòng chọn khoa hợp lệ từ danh sách hệ thống trước khi gửi yêu cầu tạo phòng.',
    }
  }

  const isPrivate = payload.privacy === ROOM_PRIVACY.PRIVATE
  const trimmedInviteCode = isPrivate
    ? (payload.inviteCode ?? payload.joinCode ?? '').trim()
    : ''
  const resolvedGroupType = (payload.groupType || 'Học nhóm').trim()

  try {
    const departmentId = payload.departmentId.trim()
    const descriptionText = (payload.description || '').trim()

    const apiRes = await requestRoomApi('/api/study-groups', {
      method: 'POST',
      sendAuth: true,
      body: {
        name: payload.name.trim(),
        description: descriptionText,
        subject_name: payload.subject.trim(),
        group_type: resolvedGroupType,
        department_id: departmentId,
        major: payload.major?.trim() || null,
        purpose: descriptionText,
        purpose_committed: Boolean(payload.purposeCommitted),
        privacy: isPrivate ? ROOM_PRIVACY.PRIVATE : ROOM_PRIVACY.PUBLIC,
        invite_code: isPrivate ? trimmedInviteCode || null : null,
        max_members: Number(payload.maxMembers),
        require_approval: isPrivate ? Boolean(payload.requireApproval) : false,
      },
    })

    const created = apiRes?.data || {}
    return {
      success: true,
      message:
        apiRes?.message ||
        'Yêu cầu tạo phòng học đã được ghi nhận và đang ở trạng thái Pending Approval (Chờ Admin duyệt).',
      data: {
        id: created.groupId,
        groupId: created.groupId,
        name: created.name || payload.name.trim(),
        subject: payload.subject.trim(),
        groupType: resolvedGroupType,
        faculty: payload.faculty?.trim() || 'Chưa phân khoa',
        major: payload.major?.trim() || '',
        privacy:
          created.privacy ||
          (isPrivate ? ROOM_PRIVACY.PRIVATE : ROOM_PRIVACY.PUBLIC),
        maxMembers: Number(created.maxMembers ?? payload.maxMembers),
        waitlistLimit: Number(created.waitlistLimit ?? MAX_WAITLIST_SIZE),
        currentMembers: 1,
        description: descriptionText,
        requireApproval: isPrivate ? Boolean(payload.requireApproval) : false,
        hasJoinCode: isPrivate && Boolean(trimmedInviteCode),
        purposeCommitted: Boolean(payload.purposeCommitted),
        status: created.status || ROOM_STATUS.PENDING_APPROVAL,
        leaderName: currentUser.fullName,
        createdAt: created.createdAt || new Date().toISOString(),
      },
    }
  } catch (error) {
    return mapApiErrorResult(error, 'Không thể gửi yêu cầu tạo phòng học.')
  }
}

/**
 * Lấy chi tiết phòng học theo ID — hỗ trợ mở phòng Full qua link trực tiếp (OPEN-03),
 * phân quyền gọi GET .../members và GET .../waitlist theo viewerContext (NFR-SEC-04).
 * API thật:
 * - GET /api/study-groups/{group_id} (Optional JWT)
 * - GET /api/study-groups/{group_id}/members (chỉ gọi khi là thành viên hoặc Admin)
 * - GET /api/study-groups/{group_id}/waitlist (chỉ gọi khi là thành viên hoặc người trong Waitlist)
 * - GET /api/study-groups/me (chỉ gọi khi đã đăng nhập để lấy hạn mức < 10 nhóm BR-03 / AC-03)
 */
export async function getRoomById(roomId) {
  const currentUser = getAuthenticatedUser()

  if (USE_MOCK_API) {
    return mockGetRoomById(roomId, currentUser)
  }

  if (!isValidUuid(roomId)) {
    return {
      success: false,
      status: 404,
      code: 'GROUP_NOT_FOUND',
      message: 'Không tìm thấy phòng học này hoặc đường dẫn không hợp lệ.',
    }
  }

  let detailPayload
  let activeUser = currentUser

  try {
    detailPayload = await requestRoomApi(
      `/api/study-groups/${encodeId(roomId)}`,
      {
        method: 'GET',
        sendAuth: Boolean(activeUser),
      },
    )
  } catch (error) {
    // Nếu token cũ hết hạn (401) khi xem GET công khai (Optional JWT), xóa phiên hết hạn và tải lại với tư cách khách
    if (error instanceof ApiError && error.status === 401 && activeUser) {
      clearAuthSession()
      activeUser = null
      try {
        detailPayload = await requestRoomApi(
          `/api/study-groups/${encodeId(roomId)}`,
          { method: 'GET', sendAuth: false },
        )
      } catch (guestError) {
        return mapApiErrorResult(
          guestError,
          'Không thể tải thông tin phòng học.',
        )
      }
    } else {
      return mapApiErrorResult(error, 'Không thể tải thông tin phòng học.')
    }
  }

  const room = normalizeBackendGroup(detailPayload?.data || {})
  const viewerContext = room.viewerContext || null
  const isAuthenticated = Boolean(activeUser)
  const isAdmin =
    activeUser?.role === 'SchoolAdmin' ||
    activeUser?.role === 'DepartmentAdmin'
  const isMember = Boolean(viewerContext?.isMember)
  const isWaitlisted = viewerContext?.joinRequestStatus === 'Waitlisted'
  const hasPendingRequest = viewerContext?.joinRequestStatus === 'Pending'
  const isAccessibleStatus =
    room.status === ROOM_STATUS.ACTIVE || room.status === ROOM_STATUS.FULL

  // NFR-SEC-04: Không gọi bừa /members hay /waitlist nếu người xem chưa đủ quyền
  const shouldFetchMembers =
    isAuthenticated && ((isMember && isAccessibleStatus) || isAdmin)
  const shouldFetchWaitlist =
    isAuthenticated && isAccessibleStatus && (isMember || isWaitlisted)

  const [membersOutcome, waitlistOutcome, myGroupsOutcome] = await Promise.all([
    shouldFetchMembers
      ? getRoomMembers(roomId)
          .then((data) => ({ ok: true, data }))
          .catch((error) => ({ ok: false, error }))
      : Promise.resolve({ ok: false, skipped: true }),
    shouldFetchWaitlist
      ? getRoomWaitlist(roomId)
          .then((data) => ({ ok: true, data }))
          .catch((error) => ({ ok: false, error }))
      : Promise.resolve({ ok: false, skipped: true }),
    isAuthenticated
      ? getMyStudyGroups()
          .then((data) => ({ ok: true, data }))
          .catch((error) => ({ ok: false, error }))
      : Promise.resolve({ ok: false, skipped: true }),
  ])

  let members = []
  let canViewMembers = false
  let membersAccessNotice = ''

  if (membersOutcome.ok) {
    members = membersOutcome.data.items
    canViewMembers = true
  } else if (membersOutcome.skipped) {
    membersAccessNotice = isAuthenticated
      ? 'Chỉ thành viên đang hoạt động của phòng mới có quyền xem danh sách thành viên chi tiết.'
      : 'Đăng nhập và tham gia phòng để xem danh sách thành viên chi tiết.'
  } else {
    const errResult = mapApiErrorResult(
      membersOutcome.error,
      'Bạn không có quyền xem danh sách thành viên phòng này.',
    )
    membersAccessNotice = errResult.message
  }

  // Lấy tên Trưởng nhóm từ danh sách thành viên nếu được phép xem
  const leaderMember = members.find((item) => item.groupRole === 'Leader')
  const resolvedLeaderName = leaderMember?.fullName || room.leaderName || ''

  // Bổ sung rejectionReason từ /me cho chủ phòng nếu endpoint chi tiết chưa trả trực tiếp
  let resolvedRejectionReason = room.rejectionReason
  if (
    !resolvedRejectionReason &&
    room.status === ROOM_STATUS.REJECTED &&
    myGroupsOutcome.ok &&
    Array.isArray(myGroupsOutcome.data?.pendingOrRejectedCreated)
  ) {
    const matchedCreated = myGroupsOutcome.data.pendingOrRejectedCreated.find(
      (item) => item.groupId === room.id,
    )
    resolvedRejectionReason = matchedCreated?.rejectionReason || null
  }

  let waitlistEntries = []
  let canViewWaitlistEntries = false
  let waitlistAccessNotice = ''

  if (waitlistOutcome.ok) {
    waitlistEntries = waitlistOutcome.data
    canViewWaitlistEntries = true
  } else if (waitlistOutcome.skipped) {
    waitlistAccessNotice =
      'Chi tiết thứ tự hàng chờ chỉ hiển thị cho thành viên phòng hoặc sinh viên đang trong danh sách chờ.'
  } else {
    const errResult = mapApiErrorResult(
      waitlistOutcome.error,
      'Bạn không có quyền xem chi tiết danh sách chờ của phòng này.',
    )
    waitlistAccessNotice = errResult.message
  }

  const nowMs = Date.now()
  const myWaitlistEntry = activeUser
    ? waitlistEntries.find((entry) => entry.userId === activeUser.id) || null
    : null
  const holdExpiresAt =
    viewerContext?.offerExpiresAt || myWaitlistEntry?.holdExpiresAt || null
  const isUserHoldingSlot = Boolean(
    (viewerContext?.isInvited || myWaitlistEntry?.isInvited) &&
      holdExpiresAt &&
      new Date(holdExpiresAt).getTime() > nowMs,
  )

  const holdingSlotsCount = canViewWaitlistEntries
    ? waitlistEntries.filter(
        (entry) =>
          entry.status === WAITLIST_STATUS.HOLDING &&
          entry.holdExpiresAt &&
          new Date(entry.holdExpiresAt).getTime() > nowMs,
      ).length
    : isUserHoldingSlot
      ? 1
      : 0

  const waitlistCount = canViewWaitlistEntries
    ? waitlistEntries.length
    : room.waitlistCount
  const waitlistMaxSize = room.waitlistLimit || MAX_WAITLIST_SIZE
  const openUnreservedSlots =
    room.status === ROOM_STATUS.FULL
      ? 0
      : Math.max(0, room.maxMembers - room.currentMembers - holdingSlotsCount)
  const isEffectivelyFull =
    room.status === ROOM_STATUS.FULL || openUnreservedSlots === 0

  const groupLimit =
    myGroupsOutcome.ok && myGroupsOutcome.data
      ? {
          joinedCount: Number(myGroupsOutcome.data.activeGroupCount ?? 0),
          maxGroups: Number(
            myGroupsOutcome.data.maxActiveGroups ?? MAX_JOINED_GROUPS,
          ),
          isAtLimit:
            Number(myGroupsOutcome.data.activeGroupCount ?? 0) >=
            Number(myGroupsOutcome.data.maxActiveGroups ?? MAX_JOINED_GROUPS),
          simulateGroupLimitReached: false,
        }
      : null

  return {
    success: true,
    data: {
      room: {
        ...room,
        rejectionReason: resolvedRejectionReason,
        leaderName: resolvedLeaderName,
        members,
        holdingSlotsCount,
        openUnreservedSlots,
        isEffectivelyFull,
      },
      currentUser: activeUser,
      isAuthenticated,
      membersAccess: {
        canViewMembers,
        accessNotice: membersAccessNotice,
      },
      membership: {
        isMember,
        groupRole: viewerContext?.groupRole || null,
        hasPendingRequest,
        pendingRequest: hasPendingRequest ? { status: 'Pending' } : null,
      },
      waitlistInfo: {
        entries: waitlistEntries,
        canViewEntries: canViewWaitlistEntries,
        accessNotice: waitlistAccessNotice,
        count: waitlistCount,
        maxSize: waitlistMaxSize,
        isFull: waitlistCount >= waitlistMaxSize,
        isUserInWaitlist: isWaitlisted,
        userPosition:
          viewerContext?.waitlistPosition ??
          myWaitlistEntry?.waitlistPosition ??
          null,
        userEntry: myWaitlistEntry,
        isUserHoldingSlot,
        holdExpiresAt,
      },
      groupLimit,
    },
  }
}

/**
 * Tham gia phòng học còn chỗ (kiểm tra giới hạn < 10 nhóm theo BR-03 / AC-03, hỗ trợ Public & Private).
 * API thật:
 * - POST /api/study-groups/{group_id}/join-requests (khi phòng bật duyệt thành viên)
 * - POST /api/study-groups/{group_id}/join (khi phòng vào trực tiếp)
 */
export async function joinRoom(roomId, options = {}) {
  const currentUser = getAuthenticatedUser()
  if (!currentUser) {
    return buildAuthRequiredResult('Vui lòng đăng nhập để tham gia phòng học.')
  }

  if (USE_MOCK_API) {
    return mockJoinRoom(roomId, options, currentUser)
  }

  const providedInviteCode = (
    options.inviteCode ??
    options.joinCode ??
    ''
  ).trim()

  try {
    const useJoinRequestsEndpoint =
      options.mode === 'request' || Boolean(options.requireApproval)
    const endpoint = useJoinRequestsEndpoint
      ? `/api/study-groups/${encodeId(roomId)}/join-requests`
      : `/api/study-groups/${encodeId(roomId)}/join`

    const apiRes = await requestRoomApi(endpoint, {
      method: 'POST',
      sendAuth: true,
      body: providedInviteCode ? { inviteCode: providedInviteCode } : {},
    })

    const refreshed = await getRoomById(roomId)
    const outcome = apiRes?.data?.joinOutcome || apiRes?.data?.result || ''

    return {
      success: true,
      pendingApproval:
        outcome === 'PENDING_APPROVAL' || outcome === 'Pending',
      message: apiRes?.message || 'Thao tác tham gia phòng học thành công.',
      data: refreshed?.success ? refreshed.data : null,
    }
  } catch (error) {
    return mapActionErrorWithRoomSync(
      roomId,
      error,
      'Không thể tham gia phòng học.',
    )
  }
}

/**
 * Hủy yêu cầu tham gia đang chờ duyệt ở phòng học.
 * API thật: DELETE /api/study-groups/{group_id}/join-requests/me
 */
export async function cancelJoinRequest(roomId) {
  const currentUser = getAuthenticatedUser()
  if (!currentUser) {
    return buildAuthRequiredResult(
      'Vui lòng đăng nhập để hủy yêu cầu tham gia.',
    )
  }

  if (USE_MOCK_API) {
    return mockCancelJoinRequest(roomId, currentUser)
  }

  try {
    const apiRes = await requestRoomApi(
      `/api/study-groups/${encodeId(roomId)}/join-requests/me`,
      {
        method: 'DELETE',
        sendAuth: true,
      },
    )
    const refreshed = await getRoomById(roomId)
    return {
      success: true,
      message: apiRes?.message || 'Đã hủy yêu cầu tham gia phòng học.',
      data: refreshed?.success ? refreshed.data : null,
    }
  } catch (error) {
    return mapApiErrorResult(error, 'Không thể hủy yêu cầu tham gia.')
  }
}

/**
 * [FR-GROUP-06, FR-JOIN-05] Trưởng nhóm chỉnh sửa mô tả, mục tiêu, chế độ duyệt thành viên, mã mời, ngày hết hạn.
 * API thật: PATCH /api/study-groups/{group_id}
 */
export async function updateRoomSettings(roomId, payload = {}) {
  const currentUser = getAuthenticatedUser()
  if (!currentUser) {
    return buildAuthRequiredResult('Vui lòng đăng nhập để chỉnh sửa cài đặt phòng.')
  }

  if (USE_MOCK_API) {
    return {
      success: true,
      message: 'Đã cập nhật cài đặt phòng (chế độ giả lập).',
      data: null,
    }
  }

  try {
    const apiRes = await requestRoomApi(`/api/study-groups/${encodeId(roomId)}`, {
      method: 'PATCH',
      sendAuth: true,
      body: payload,
    })
    const refreshed = await getRoomById(roomId)
    return {
      success: true,
      message: apiRes?.message || 'Đã cập nhật cài đặt phòng học.',
      data: refreshed?.success ? refreshed.data : null,
    }
  } catch (error) {
    return mapApiErrorResult(error, 'Không thể cập nhật cài đặt phòng học.')
  }
}

/**
 * Rời khỏi phòng học hiện tại. Nếu phòng có người trong Waitlist, tự động kích hoạt giữ chỗ 24h cho vị trí #1 (OPEN-02).
 * API thật: POST /api/study-groups/{group_id}/leave
 */
export async function leaveRoom(roomId, options = {}) {
  const currentUser = getAuthenticatedUser()
  if (!currentUser) {
    return buildAuthRequiredResult('Vui lòng đăng nhập để rời phòng học.')
  }

  if (USE_MOCK_API) {
    return mockLeaveRoom(roomId, currentUser)
  }

  try {
    const apiRes = await requestRoomApi(
      `/api/study-groups/${encodeId(roomId)}/leave`,
      {
        method: 'POST',
        sendAuth: true,
        body: options?.successorId
          ? { successorId: options.successorId }
          : undefined,
      },
    )

    const refreshed = await getRoomById(roomId)
    if (refreshed?.success && refreshed?.data) {
      return {
        success: true,
        message: apiRes?.message || 'Bạn đã rời khỏi phòng học thành công.',
        leaveResult: apiRes?.data || null,
        data: refreshed.data,
      }
    }

    if (apiRes?.data?.groupStatus === ROOM_STATUS.ARCHIVED) {
      return {
        success: true,
        archivedAfterLeave: true,
        message:
          'Bạn là thành viên cuối cùng rời phòng. Phòng học đã tự động chuyển sang trạng thái Lưu trữ (Archived).',
        leaveResult: apiRes.data,
        data: null,
      }
    }

    return {
      success: true,
      message: apiRes?.message || 'Bạn đã rời khỏi phòng học thành công.',
      leaveResult: apiRes?.data || null,
      data: null,
    }
  } catch (error) {
    return mapApiErrorResult(error, 'Không thể rời phòng học.')
  }
}

/**
 * Đăng ký vào Danh sách chờ (Waitlist tối đa 5 người theo OPEN-02, giới hạn < 10 nhóm theo BR-03 / AC-03).
 * Hỗ trợ gửi { inviteCode } khi đăng ký Waitlist vào phòng Private đã đầy.
 * API thật: POST /api/study-groups/{group_id}/waitlist
 */
export async function joinWaitlist(roomId, options = {}) {
  const currentUser = getAuthenticatedUser()
  if (!currentUser) {
    return buildAuthRequiredResult(
      'Vui lòng đăng nhập để đăng ký vào Danh sách chờ.',
    )
  }

  if (USE_MOCK_API) {
    return mockJoinWaitlist(roomId, options, currentUser)
  }

  const providedInviteCode = (
    options?.inviteCode ??
    options?.joinCode ??
    ''
  ).trim()

  try {
    const apiRes = await requestRoomApi(
      `/api/study-groups/${encodeId(roomId)}/waitlist`,
      {
        method: 'POST',
        sendAuth: true,
        body: providedInviteCode ? { inviteCode: providedInviteCode } : {},
      },
    )

    const refreshed = await getRoomById(roomId)
    const pos = apiRes?.data?.waitlistPosition
    const limit = apiRes?.data?.waitlistLimit || MAX_WAITLIST_SIZE
    const message = pos
      ? `Đăng ký Danh sách chờ thành công! Bạn đang ở vị trí #${pos}/${limit}.`
      : apiRes?.message || 'Đăng ký vào danh sách chờ thành công.'

    return {
      success: true,
      message,
      data: refreshed?.success ? refreshed.data : null,
    }
  } catch (error) {
    return mapActionErrorWithRoomSync(
      roomId,
      error,
      'Không thể đăng ký vào Danh sách chờ.',
    )
  }
}

/**
 * Rời khỏi Danh sách chờ (Hủy chờ).
 * API thật: DELETE /api/study-groups/{group_id}/join-requests/me (Backend hỗ trợ hủy cả Pending và Waitlisted).
 */
export async function leaveWaitlist(roomId) {
  const currentUser = getAuthenticatedUser()
  if (!currentUser) {
    return buildAuthRequiredResult(
      'Vui lòng đăng nhập để hủy đăng ký khỏi Danh sách chờ.',
    )
  }

  if (USE_MOCK_API) {
    return mockLeaveWaitlist(roomId, currentUser)
  }

  try {
    const apiRes = await requestRoomApi(
      `/api/study-groups/${encodeId(roomId)}/join-requests/me`,
      {
        method: 'DELETE',
        sendAuth: true,
      },
    )
    const refreshed = await getRoomById(roomId)
    return {
      success: true,
      message: apiRes?.message || 'Đã hủy đăng ký khỏi Danh sách chờ.',
      data: refreshed?.success ? refreshed.data : null,
    }
  } catch (error) {
    return mapApiErrorResult(error, 'Không thể hủy đăng ký Danh sách chờ.')
  }
}

/**
 * Xác nhận vào phòng trong thời hạn giữ chỗ 24 giờ (OPEN-02).
 * API thật: POST /api/study-groups/{group_id}/waitlist/accept
 */
export async function confirmWaitlistSlot(roomId) {
  const currentUser = getAuthenticatedUser()
  if (!currentUser) {
    return buildAuthRequiredResult(
      'Vui lòng đăng nhập để xác nhận suất giữ chỗ 24 giờ.',
    )
  }

  if (USE_MOCK_API) {
    return mockConfirmWaitlistSlot(roomId, currentUser)
  }

  try {
    const apiRes = await requestRoomApi(
      `/api/study-groups/${encodeId(roomId)}/waitlist/accept`,
      {
        method: 'POST',
        sendAuth: true,
      },
    )
    const refreshed = await getRoomById(roomId)
    return {
      success: true,
      message:
        apiRes?.message ||
        'Xác nhận suất giữ chỗ thành công! Bạn đã chính thức trở thành thành viên của phòng.',
      data: refreshed?.success ? refreshed.data : null,
    }
  } catch (error) {
    return mapActionErrorWithRoomSync(
      roomId,
      error,
      'Không thể xác nhận suất giữ chỗ 24 giờ.',
    )
  }
}

/**
 * Từ chối suất giữ chỗ 24 giờ và nhường suất cho người tiếp theo trong hàng chờ (OPEN-02).
 * API thật: POST /api/study-groups/{group_id}/waitlist/decline
 */
export async function declineWaitlistSlot(roomId) {
  const currentUser = getAuthenticatedUser()
  if (!currentUser) {
    return buildAuthRequiredResult(
      'Vui lòng đăng nhập để phản hồi suất giữ chỗ 24 giờ.',
    )
  }

  if (USE_MOCK_API) {
    return mockDeclineWaitlistSlot(roomId, currentUser)
  }

  try {
    const apiRes = await requestRoomApi(
      `/api/study-groups/${encodeId(roomId)}/waitlist/decline`,
      {
        method: 'POST',
        sendAuth: true,
      },
    )
    const refreshed = await getRoomById(roomId)
    const invitedNext = Boolean(apiRes?.data?.invitedNext)
    const fallbackMsg = invitedNext
      ? 'Bạn đã từ chối suất giữ chỗ. Hệ thống đã chuyển suất giữ chỗ 24 giờ cho sinh viên tiếp theo.'
      : 'Bạn đã từ chối suất giữ chỗ. Phòng hiện đã mở lại chỗ trống.'

    return {
      success: true,
      message: apiRes?.message || fallbackMsg,
      data: refreshed?.success ? refreshed.data : null,
    }
  } catch (error) {
    return mapActionErrorWithRoomSync(
      roomId,
      error,
      'Không thể từ chối suất giữ chỗ 24 giờ.',
    )
  }
}

// ============================================================================
// CÔNG CỤ MÔ PHỎNG KIỂM THỬ (CHỈ HOẠT ĐỘNG KHI VITE_USE_MOCK_API === 'true')
// ============================================================================

export async function simulateMemberLeave(roomId, options = {}) {
  if (!USE_MOCK_API) {
    return {
      success: false,
      message:
        'Công cụ mô phỏng chỉ khả dụng ở chế độ Mock (VITE_USE_MOCK_API=true).',
    }
  }
  return mockSimulateMemberLeave(roomId, options, getAuthenticatedUser())
}

export async function setMockGroupLimitReached(roomId, reached) {
  if (!USE_MOCK_API) {
    return {
      success: false,
      message:
        'Công cụ mô phỏng chỉ khả dụng ở chế độ Mock (VITE_USE_MOCK_API=true).',
    }
  }
  return mockSetGroupLimitReached(roomId, reached, getAuthenticatedUser())
}

export async function simulateFillWaitlist(roomId) {
  if (!USE_MOCK_API) {
    return {
      success: false,
      message:
        'Công cụ mô phỏng chỉ khả dụng ở chế độ Mock (VITE_USE_MOCK_API=true).',
    }
  }
  return mockSimulateFillWaitlist(roomId, getAuthenticatedUser())
}

export async function resetMockRoomState(roomId) {
  if (!USE_MOCK_API) {
    return {
      success: false,
      message:
        'Công cụ mô phỏng chỉ khả dụng ở chế độ Mock (VITE_USE_MOCK_API=true).',
    }
  }
  return mockResetRoomState(roomId, getAuthenticatedUser())
}
