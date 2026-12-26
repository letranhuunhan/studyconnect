import { API_BASE_URL, ApiError, USE_MOCK_API, getAuthSession } from './authApi'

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
 * Tự động fallback sang dữ liệu mẫu lưu `localStorage` (`studyconnect_admin_room_lifecycle_v1`)
 * khi `VITE_USE_MOCK_API=true` hoặc khi Backend T-35 chưa mount trên `develop` (404/network error).
 */

export const LIFECYCLE_STORAGE_KEY = 'studyconnect_admin_room_lifecycle_v1'
export const ARCHIVED_RETENTION_DAYS = 90
export const INACTIVITY_WARNING_DAYS = 14
export const INACTIVITY_ARCHIVE_DAYS = 21
export const MIN_REASON_LENGTH = 3
export const MAX_REASON_LENGTH = 1000

const ADMIN_GROUPS_PATH = '/api/admin/study-groups'
const DEPARTMENTS_PATH = '/api/study-groups/departments'
const HEALTH_PATH = '/health'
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

export const MOCK_DEPARTMENTS = [
  {
    departmentId: '2c19d7b0-63f4-4c68-9b7a-8b9f7f0f1111',
    code: 'CNTT',
    name: 'Công nghệ thông tin',
  },
  {
    departmentId: '2c19d7b0-63f4-4c68-9b7a-8b9f7f0f2222',
    code: 'TOAN',
    name: 'Toán - Tin học',
  },
  {
    departmentId: '2c19d7b0-63f4-4c68-9b7a-8b9f7f0f3333',
    code: 'DT',
    name: 'Điện tử - Viễn thông',
  },
  {
    departmentId: '2c19d7b0-63f4-4c68-9b7a-8b9f7f0f4444',
    code: 'VL',
    name: 'Vật lý - Vật lý kỹ thuật',
  },
  {
    departmentId: '2c19d7b0-63f4-4c68-9b7a-8b9f7f0f5555',
    code: 'HOA',
    name: 'Hóa học',
  },
]

export const DEFAULT_MOCK_DEPARTMENT = MOCK_DEPARTMENTS[0]

function daysAgoIso(days, extraHours = 0) {
  return new Date(Date.now() - days * MS_PER_DAY - extraHours * 60 * 60 * 1000).toISOString()
}

function buildSeedMockRooms() {
  const [cntt, toan, dt, vl, hoa] = MOCK_DEPARTMENTS

  return [
    {
      groupId: 'a1b2c3d4-0001-4000-8000-000000000001',
      name: 'Ôn thi Cấu trúc Dữ liệu & Giải thuật — HK1',
      subjectName: 'Cấu trúc Dữ liệu & Giải thuật',
      groupType: 'Ôn thi',
      departmentId: cntt.departmentId,
      departmentCode: cntt.code,
      departmentName: cntt.name,
      major: 'Khoa học Máy tính',
      purpose: 'Hệ thống hóa kiến thức Đồ thị, Cây AVL, Quy hoạch động và giải đề cuối kỳ.',
      description: 'Thảo luận tối thứ 3 & thứ 5 hàng tuần, chia sẻ tài liệu giải bài tập.',
      privacy: 'Public',
      currentMembers: 8,
      maxMembers: 12,
      requireApproval: false,
      status: LIFECYCLE_ROOM_STATUS.ACTIVE,
      leaderName: 'Nguyễn Minh Khoa',
      leaderEmail: '24120012@student.hcmus.edu.vn',
      createdAt: daysAgoIso(45),
      updatedAt: daysAgoIso(1),
      lastActivityAt: daysAgoIso(1, 3),
      inactivityWarnedAt: null,
      lockedAt: null,
      lockReason: '',
      archivedAt: null,
      archiveReason: '',
      archiveSource: null,
      restoredAt: null,
      restoreReason: '',
    },
    {
      groupId: 'a1b2c3d4-0002-4000-8000-000000000002',
      name: 'Luyện đề Mạng máy tính & Bảo mật Hệ thống',
      subjectName: 'Mạng máy tính',
      groupType: 'Ôn thi',
      departmentId: cntt.departmentId,
      departmentCode: cntt.code,
      departmentName: cntt.name,
      major: 'An toàn Thông tin',
      purpose: 'Phân tích gói tin Wireshark, cấu hình định tuyến và thực hành bài lab TCP/IP.',
      description: 'Phòng đã đủ sĩ số tối đa và đang mở danh sách chờ (Waitlist).',
      privacy: 'Public',
      currentMembers: 10,
      maxMembers: 10,
      requireApproval: false,
      status: LIFECYCLE_ROOM_STATUS.FULL,
      leaderName: 'Trương Đức Mạnh',
      leaderEmail: '24120145@student.hcmus.edu.vn',
      createdAt: daysAgoIso(32),
      updatedAt: daysAgoIso(0, 5),
      lastActivityAt: daysAgoIso(0, 5),
      inactivityWarnedAt: null,
      lockedAt: null,
      lockReason: '',
      archivedAt: null,
      archiveReason: '',
      archiveSource: null,
      restoredAt: null,
      restoreReason: '',
    },
    {
      groupId: 'a1b2c3d4-0003-4000-8000-000000000003',
      name: 'Giải bài tập Xác suất Thống kê ứng dụng',
      subjectName: 'Xác suất Thống kê',
      groupType: 'Học nhóm',
      departmentId: toan.departmentId,
      departmentCode: toan.code,
      departmentName: toan.name,
      major: 'Khoa học Dữ liệu',
      purpose: 'Ôn tập phân phối xác suất, kiểm định giả thuyết và phân tích dữ liệu với R/Python.',
      description: 'Nhóm đã nhận cảnh báo 14 ngày chưa có tương tác hợp lệ.',
      privacy: 'Public',
      currentMembers: 14,
      maxMembers: 25,
      requireApproval: false,
      status: LIFECYCLE_ROOM_STATUS.ACTIVE,
      leaderName: 'Võ Ngọc Hân',
      leaderEmail: '24110088@student.hcmus.edu.vn',
      createdAt: daysAgoIso(60),
      updatedAt: daysAgoIso(15),
      lastActivityAt: daysAgoIso(15),
      inactivityWarnedAt: daysAgoIso(1),
      lockedAt: null,
      lockReason: '',
      archivedAt: null,
      archiveReason: '',
      archiveSource: null,
      restoredAt: null,
      restoreReason: '',
    },
    {
      groupId: 'a1b2c3d4-0004-4000-8000-000000000004',
      name: 'Lab Thiết kế Mạch số & Lập trình FPGA',
      subjectName: 'Kỹ thuật Số & FPGA',
      groupType: 'Đồ án',
      departmentId: dt.departmentId,
      departmentCode: dt.code,
      departmentName: dt.name,
      major: 'Thiết kế Vi mạch',
      purpose: 'Trao đổi bài lab Verilog/SystemVerilog và mô phỏng dạng sóng trên ModelSim.',
      description: 'Phòng riêng tư dành cho nhóm đồ án thiết kế vi mạch số.',
      privacy: 'Private',
      currentMembers: 6,
      maxMembers: 12,
      requireApproval: true,
      status: LIFECYCLE_ROOM_STATUS.ACTIVE,
      leaderName: 'Bùi Thanh Tùng',
      leaderEmail: '23160021@student.hcmus.edu.vn',
      createdAt: daysAgoIso(28),
      updatedAt: daysAgoIso(2),
      lastActivityAt: daysAgoIso(2),
      inactivityWarnedAt: null,
      lockedAt: null,
      lockReason: '',
      archivedAt: null,
      archiveReason: '',
      archiveSource: null,
      restoredAt: null,
      restoreReason: '',
    },
    {
      groupId: 'a1b2c3d4-0005-4000-8000-000000000005',
      name: 'Chia sẻ tài liệu Lập trình Web nâng cao',
      subjectName: 'Phát triển Ứng dụng Web',
      groupType: 'Học nhóm',
      departmentId: cntt.departmentId,
      departmentCode: cntt.code,
      departmentName: cntt.name,
      major: 'Kỹ thuật Phần mềm',
      purpose: 'Trao đổi kiến trúc REST API, React và thực hành tối ưu hiệu năng ứng dụng web.',
      description: 'Phòng đang tạm khóa để kiểm duyệt nội dung tệp bị báo cáo.',
      privacy: 'Public',
      currentMembers: 9,
      maxMembers: 15,
      requireApproval: true,
      status: LIFECYCLE_ROOM_STATUS.LOCKED,
      leaderName: 'Phạm Quốc Bảo',
      leaderEmail: '23120209@student.hcmus.edu.vn',
      createdAt: daysAgoIso(50),
      updatedAt: daysAgoIso(4),
      lastActivityAt: daysAgoIso(5),
      inactivityWarnedAt: null,
      lockedAt: daysAgoIso(4),
      lockReason:
        'Tạm khóa để xác minh báo cáo chia sẻ đề thi nội bộ chưa công bố (#R-204).',
      archivedAt: null,
      archiveReason: '',
      archiveSource: null,
      restoredAt: null,
      restoreReason: '',
    },
    {
      groupId: 'a1b2c3d4-0006-4000-8000-000000000006',
      name: 'Ôn tập Đại số Tuyến tính K24',
      subjectName: 'Đại số Tuyến tính',
      groupType: 'Ôn thi',
      departmentId: toan.departmentId,
      departmentCode: toan.code,
      departmentName: toan.name,
      major: 'Toán ứng dụng',
      purpose: 'Luyện giải bài tập không gian véc-tơ, ánh xạ tuyến tính và chéo hóa ma trận.',
      description: 'Đang tạm khóa do phát sinh tin nhắn spam cần Trưởng nhóm rà soát.',
      privacy: 'Public',
      currentMembers: 6,
      maxMembers: 10,
      requireApproval: false,
      status: LIFECYCLE_ROOM_STATUS.LOCKED,
      leaderName: 'Đặng Gia Huy',
      leaderEmail: '24110154@student.hcmus.edu.vn',
      createdAt: daysAgoIso(41),
      updatedAt: daysAgoIso(2),
      lastActivityAt: daysAgoIso(3),
      inactivityWarnedAt: null,
      lockedAt: daysAgoIso(2),
      lockReason:
        'Phát hiện spam quảng cáo khóa học bên ngoài; tạm khóa chờ Trưởng nhóm rà soát thành viên.',
      archivedAt: null,
      archiveReason: '',
      archiveSource: null,
      restoredAt: null,
      restoreReason: '',
    },
    {
      groupId: 'a1b2c3d4-0007-4000-8000-000000000007',
      name: 'Nhóm Đồ án Nhập môn Công nghệ Phần mềm K23',
      subjectName: 'Nhập môn Công nghệ Phần mềm',
      groupType: 'Đồ án',
      departmentId: cntt.departmentId,
      departmentCode: cntt.code,
      departmentName: cntt.name,
      major: 'Kỹ thuật Phần mềm',
      purpose: 'Phân tích SRS, thiết kế kiến trúc và thực hành quy trình Agile/Scrum.',
      description: 'Phòng đã giải tán và chuyển sang trạng thái lưu trữ.',
      privacy: 'Private',
      currentMembers: 6,
      maxMembers: 8,
      requireApproval: true,
      status: LIFECYCLE_ROOM_STATUS.ARCHIVED,
      leaderName: 'Trần Hoàng Nam',
      leaderEmail: '23120077@student.hcmus.edu.vn',
      createdAt: daysAgoIso(110),
      updatedAt: daysAgoIso(12),
      lastActivityAt: daysAgoIso(18),
      inactivityWarnedAt: null,
      lockedAt: null,
      lockReason: '',
      archivedAt: daysAgoIso(12),
      archiveReason:
        'Giải tán phòng theo quyết định kiểm duyệt do phát sinh trao đổi sai mục đích học tập sau khi kết thúc học phần.',
      archiveSource: ARCHIVE_SOURCE.ADMIN_DISSOLVED,
      restoredAt: null,
      restoreReason: '',
    },
    {
      groupId: 'a1b2c3d4-0008-4000-8000-000000000008',
      name: 'Seminar Học máy & Thị giác máy tính',
      subjectName: 'Học máy (Machine Learning)',
      groupType: 'Seminar',
      departmentId: cntt.departmentId,
      departmentCode: cntt.code,
      departmentName: cntt.name,
      major: 'Trí tuệ Nhân tạo',
      purpose: 'Đọc bài báo nhập môn và triển khai mạng CNN bằng PyTorch theo lộ trình 8 tuần.',
      description: 'Tự động lưu trữ sau 21 ngày không phát sinh tương tác hợp lệ.',
      privacy: 'Private',
      currentMembers: 5,
      maxMembers: 10,
      requireApproval: true,
      status: LIFECYCLE_ROOM_STATUS.ARCHIVED,
      leaderName: 'Lê Thảo Vy',
      leaderEmail: '23120118@student.hcmus.edu.vn',
      createdAt: daysAgoIso(125),
      updatedAt: daysAgoIso(35),
      lastActivityAt: daysAgoIso(56),
      inactivityWarnedAt: daysAgoIso(42),
      lockedAt: null,
      lockReason: '',
      archivedAt: daysAgoIso(35),
      archiveReason:
        'Tự động lưu trữ sau 21 ngày (14 ngày cảnh báo + 7 ngày gia hạn) không phát sinh tương tác hợp lệ (BR-12).',
      archiveSource: ARCHIVE_SOURCE.AUTO_INACTIVE,
      restoredAt: null,
      restoreReason: '',
    },
    {
      groupId: 'a1b2c3d4-0009-4000-8000-000000000009',
      name: 'Học nhóm Vật lý Đại cương K23',
      subjectName: 'Vật lý Đại cương',
      groupType: 'Học nhóm',
      departmentId: vl.departmentId,
      departmentCode: vl.code,
      departmentName: vl.name,
      major: 'Vật lý Kỹ thuật',
      purpose: 'Ôn lý thuyết điện từ học, quang học và hướng dẫn xử lý sai số thí nghiệm.',
      description: 'Phòng bị giải tán sau khi nhận báo cáo chuyển cấp từ Người kiểm duyệt.',
      privacy: 'Public',
      currentMembers: 4,
      maxMembers: 12,
      requireApproval: false,
      status: LIFECYCLE_ROOM_STATUS.ARCHIVED,
      leaderName: 'Huỳnh Anh Thư',
      leaderEmail: '23140063@student.hcmus.edu.vn',
      createdAt: daysAgoIso(75),
      updatedAt: daysAgoIso(5),
      lastActivityAt: daysAgoIso(9),
      inactivityWarnedAt: null,
      lockedAt: null,
      lockReason: '',
      archivedAt: daysAgoIso(5),
      archiveReason:
        'Giải tán phòng do vi phạm quy chế phòng học nội bộ sau báo cáo chuyển cấp (#R-189).',
      archiveSource: ARCHIVE_SOURCE.ADMIN_DISSOLVED,
      restoredAt: null,
      restoreReason: '',
    },
    {
      groupId: 'a1b2c3d4-0010-4000-8000-000000000010',
      name: 'Thảo luận Cơ chế Phản ứng Hóa hữu cơ',
      subjectName: 'Hóa hữu cơ',
      groupType: 'Seminar',
      departmentId: hoa.departmentId,
      departmentCode: hoa.code,
      departmentName: hoa.name,
      major: 'Hóa học',
      purpose: 'Tổng hợp sơ đồ phản ứng hữu cơ và phân tích phổ IR/NMR cho chuyên đề cuối kỳ.',
      description: 'Đã lưu trữ quá mốc tối thiểu 90 ngày, dữ liệu vẫn đang được bảo toàn.',
      privacy: 'Public',
      currentMembers: 8,
      maxMembers: 16,
      requireApproval: false,
      status: LIFECYCLE_ROOM_STATUS.ARCHIVED,
      leaderName: 'Ngô Khánh Linh',
      leaderEmail: '22150044@student.hcmus.edu.vn',
      createdAt: daysAgoIso(180),
      updatedAt: daysAgoIso(95),
      lastActivityAt: daysAgoIso(116),
      inactivityWarnedAt: daysAgoIso(102),
      lockedAt: null,
      lockReason: '',
      archivedAt: daysAgoIso(95),
      archiveReason:
        'Tự động lưu trữ sau 21 ngày không có tương tác hợp lệ khi kết thúc học kỳ trước (BR-12).',
      archiveSource: ARCHIVE_SOURCE.AUTO_INACTIVE,
      restoredAt: null,
      restoreReason: '',
    },
  ]
}

export function normalizeLifecycleRoom(raw = {}) {
  const maxMembers = Number(raw.maxMembers ?? raw.max_members ?? 10)
  const rawCurrent = raw.currentMembers ?? raw.current_members
  const currentMembers =
    rawCurrent !== undefined && rawCurrent !== null
      ? Number(rawCurrent)
      : raw.status === LIFECYCLE_ROOM_STATUS.FULL
        ? maxMembers
        : 1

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
      archivedDate: null,
      retentionUntil: null,
      elapsedDays: 0,
      remainingDays: ARCHIVED_RETENTION_DAYS,
      progressPercent: 0,
      hasReachedMinimum: false,
    }
  }

  const archivedDate = new Date(archivedAt)
  const archivedTime = archivedDate.getTime()
  if (Number.isNaN(archivedTime)) {
    return {
      archivedDate: null,
      retentionUntil: null,
      elapsedDays: 0,
      remainingDays: ARCHIVED_RETENTION_DAYS,
      progressPercent: 0,
      hasReachedMinimum: false,
    }
  }

  const elapsedDays = Math.max(0, Math.floor((nowMs - archivedTime) / MS_PER_DAY))
  const remainingDays = Math.max(0, ARCHIVED_RETENTION_DAYS - elapsedDays)
  const retentionUntil = new Date(archivedTime + ARCHIVED_RETENTION_DAYS * MS_PER_DAY)
  const progressPercent = Math.min(
    100,
    Math.round((elapsedDays / ARCHIVED_RETENTION_DAYS) * 100),
  )

  return {
    archivedDate,
    retentionUntil,
    elapsedDays,
    remainingDays,
    progressPercent,
    hasReachedMinimum: elapsedDays >= ARCHIVED_RETENTION_DAYS,
  }
}

function readMockRooms() {
  if (typeof window === 'undefined') {
    return buildSeedMockRooms()
  }

  try {
    const raw = window.localStorage.getItem(LIFECYCLE_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        return parsed.map(normalizeLifecycleRoom)
      }
    }
  } catch {
    // Bỏ qua dữ liệu localStorage lỗi định dạng và khởi tạo lại seed mặc định
  }

  const seeded = buildSeedMockRooms()
  writeMockRooms(seeded)
  return seeded
}

function writeMockRooms(rooms) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(LIFECYCLE_STORAGE_KEY, JSON.stringify(rooms))
  } catch {
    // Bỏ qua nếu trình duyệt chặn ghi localStorage
  }
}

export function resetMockLifecycleRooms() {
  const seeded = buildSeedMockRooms()
  writeMockRooms(seeded)
  return seeded
}

function mockDelay(ms = 160) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function shouldFallbackToMock(error) {
  if (!error) return false
  if (error.status === 0 || error.errorCode === 'NETWORK_ERROR') return true
  if (error.status === 404 && error.errorCode !== 'GROUP_NOT_FOUND') return true
  return false
}

async function requestLifecycleApi(path, { method = 'GET', body } = {}) {
  const session = getAuthSession()
  let response

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(session?.accessToken
          ? { Authorization: `Bearer ${session.accessToken}` }
          : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(
      'Không thể kết nối tới máy chủ Backend. Hệ thống tự chuyển sang chế độ dữ liệu mẫu.',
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
    const detail = typeof payload?.detail === 'string' ? payload.detail : ''
    throw new ApiError(
      payload?.message || detail || 'Yêu cầu thất bại. Vui lòng thử lại.',
      {
        status: response.status,
        errorCode: payload?.errorCode || 'HTTP_ERROR',
      },
    )
  }

  return payload
}

/**
 * Kiểm tra nhanh kết nối Backend qua GET /health (theo openapi.yaml)
 * để biết có nên bật thanh giả lập Mock khi chưa có phiên đăng nhập hay không.
 */
export async function probeBackendAvailable() {
  if (USE_MOCK_API) return false
  try {
    const response = await fetch(`${API_BASE_URL}${HEALTH_PATH}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })
    return response.ok
  } catch {
    return false
  }
}

function validateReason(reason, requiredMessage) {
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
  if (trimmed.length > MAX_REASON_LENGTH) {
    throw new ApiError(`Lý do không được vượt quá ${MAX_REASON_LENGTH} ký tự.`, {
      status: 400,
      errorCode: 'INVALID_REQUEST',
    })
  }
  return trimmed
}

function assertMockActorPermission(actor, targetRoom, { requireSchoolAdmin = false } = {}) {
  const role = actor?.role
  if (role !== ADMIN_ROLE.SCHOOL_ADMIN && role !== ADMIN_ROLE.DEPARTMENT_ADMIN) {
    throw new ApiError('Bạn không có quyền thực hiện thao tác quản trị phòng học.', {
      status: 403,
      errorCode: 'FORBIDDEN',
    })
  }
  if (requireSchoolAdmin && role !== ADMIN_ROLE.SCHOOL_ADMIN) {
    throw new ApiError('Chỉ Admin trường mới có quyền khôi phục phòng đã lưu trữ.', {
      status: 403,
      errorCode: 'FORBIDDEN',
    })
  }
  if (role === ADMIN_ROLE.DEPARTMENT_ADMIN && targetRoom) {
    const scopeDepartmentId = actor?.departmentId || DEFAULT_MOCK_DEPARTMENT.departmentId
    if (!targetRoom.departmentId || targetRoom.departmentId !== scopeDepartmentId) {
      throw new ApiError(
        'Bạn không có quyền thao tác ngoài phạm vi khoa được phân công.',
        {
          status: 403,
          errorCode: 'DEPARTMENT_SCOPE_FORBIDDEN',
        },
      )
    }
  }
}

function filterMockRoomsByActor(rooms, actor, departmentId = '') {
  if (actor?.role === ADMIN_ROLE.DEPARTMENT_ADMIN) {
    const scopeDepartmentId = actor?.departmentId || DEFAULT_MOCK_DEPARTMENT.departmentId
    if (departmentId && departmentId !== scopeDepartmentId) {
      throw new ApiError(
        'Bạn không có quyền xem dữ liệu ngoài phạm vi khoa được phân công.',
        {
          status: 403,
          errorCode: 'DEPARTMENT_SCOPE_FORBIDDEN',
        },
      )
    }
    return rooms.filter((room) => room.departmentId === scopeDepartmentId)
  }

  if (departmentId) {
    return rooms.filter((room) => room.departmentId === departmentId)
  }
  return rooms
}

function resolveReopenedStatus(room) {
  return room.currentMembers >= room.maxMembers
    ? LIFECYCLE_ROOM_STATUS.FULL
    : LIFECYCLE_ROOM_STATUS.ACTIVE
}

function upsertMockRoom(rooms, fallbackSnapshot) {
  if (!fallbackSnapshot?.groupId) return rooms
  const exists = rooms.some((item) => item.groupId === fallbackSnapshot.groupId)
  if (exists) return rooms
  return [normalizeLifecycleRoom(fallbackSnapshot), ...rooms]
}

async function mutateMockRoom({
  groupId,
  actor,
  requireSchoolAdmin = false,
  fallbackSnapshot = null,
  updater,
}) {
  await mockDelay()
  const baseRooms = upsertMockRoom(readMockRooms(), fallbackSnapshot)
  const index = baseRooms.findIndex((room) => room.groupId === groupId)
  if (index === -1) {
    throw new ApiError('Không tìm thấy phòng học cần thao tác.', {
      status: 404,
      errorCode: 'GROUP_NOT_FOUND',
    })
  }

  const target = baseRooms[index]
  assertMockActorPermission(actor, target, { requireSchoolAdmin })

  const updated = normalizeLifecycleRoom(updater(target))
  const nextRooms = [...baseRooms]
  nextRooms[index] = updated
  writeMockRooms(nextRooms)
  return updated
}

/**
 * Lấy danh sách Khoa cho bộ lọc của Admin trường.
 * GET /api/study-groups/departments
 */
export async function fetchLifecycleDepartments({ useMock = false } = {}) {
  if (USE_MOCK_API || useMock) {
    return MOCK_DEPARTMENTS
  }

  try {
    const payload = await requestLifecycleApi(DEPARTMENTS_PATH)
    const items = Array.isArray(payload?.data) ? payload.data : []
    return items.map((item) => ({
      departmentId: item.departmentId || item.department_id,
      code: item.code || '',
      name: item.name || item.departmentName || '',
    }))
  } catch (error) {
    if (shouldFallbackToMock(error)) {
      return MOCK_DEPARTMENTS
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
  useMock = false,
  actor = null,
} = {}) {
  if (USE_MOCK_API || useMock) {
    await mockDelay(140)
    assertMockActorPermission(actor, null)
    const rooms = filterMockRoomsByActor(readMockRooms(), actor, departmentId)
    return {
      rooms,
      departments: MOCK_DEPARTMENTS,
      source: 'mock',
      fallbackReason: USE_MOCK_API ? 'ENV_MOCK_ENABLED' : 'MOCK_MODE_ACTIVE',
    }
  }

  try {
    const [statusResults, departments] = await Promise.all([
      Promise.all(
        LIFECYCLE_STATUS_LIST.map((statusValue) => {
          const query = new URLSearchParams({ status: statusValue })
          if (departmentId) query.set('department_id', departmentId)
          return requestLifecycleApi(`${ADMIN_GROUPS_PATH}?${query.toString()}`)
        }),
      ),
      fetchLifecycleDepartments({ useMock: false }),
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
      fallbackReason: null,
    }
  } catch (error) {
    if (shouldFallbackToMock(error)) {
      assertMockActorPermission(actor, null)
      const rooms = filterMockRoomsByActor(readMockRooms(), actor, departmentId)
      return {
        rooms,
        departments: MOCK_DEPARTMENTS,
        source: 'mock',
        fallbackReason:
          error.status === 0 ? 'BACKEND_OFFLINE' : 'BACKEND_T35_NOT_MOUNTED',
      }
    }
    throw error
  }
}

/**
 * Khóa phòng học -> Locked (bắt buộc nhập lý do).
 * POST /api/admin/study-groups/{group_id}/lock  { reason }
 */
export async function lockAdminRoom({
  groupId,
  reason,
  useMock = false,
  actor = null,
  roomSnapshot = null,
}) {
  const trimmedReason = validateReason(
    reason,
    'Bắt buộc nhập lý do khi khóa phòng học.',
  )

  const runMock = async (fallbackReason) => {
    const updated = await mutateMockRoom({
      groupId,
      actor,
      fallbackSnapshot: roomSnapshot,
      updater: (room) => {
        if (
          room.status !== LIFECYCLE_ROOM_STATUS.ACTIVE &&
          room.status !== LIFECYCLE_ROOM_STATUS.FULL
        ) {
          throw new ApiError(
            'Chỉ có thể khóa phòng đang hoạt động hoặc đã đủ chỗ.',
            { status: 409, errorCode: 'INVALID_GROUP_STATUS' },
          )
        }
        const nowIso = new Date().toISOString()
        return {
          ...room,
          status: LIFECYCLE_ROOM_STATUS.LOCKED,
          lockedAt: nowIso,
          lockReason: trimmedReason,
          updatedAt: nowIso,
        }
      },
    })
    return { room: updated, source: 'mock', fallbackReason }
  }

  if (USE_MOCK_API || useMock) {
    return runMock(USE_MOCK_API ? 'ENV_MOCK_ENABLED' : 'MOCK_MODE_ACTIVE')
  }

  try {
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
    return { room: updated, source: 'api', fallbackReason: null }
  } catch (error) {
    if (shouldFallbackToMock(error)) {
      return runMock(
        error.status === 0 ? 'BACKEND_OFFLINE' : 'BACKEND_T35_NOT_MOUNTED',
      )
    }
    throw error
  }
}

/**
 * Mở khóa phòng học đang Locked -> Active / Full.
 * POST /api/admin/study-groups/{group_id}/unlock
 */
export async function unlockAdminRoom({
  groupId,
  reason = '',
  useMock = false,
  actor = null,
  roomSnapshot = null,
}) {
  const trimmedReason = (reason || '').trim()
  if (trimmedReason.length > MAX_REASON_LENGTH) {
    throw new ApiError(`Ghi chú không được vượt quá ${MAX_REASON_LENGTH} ký tự.`, {
      status: 400,
      errorCode: 'INVALID_REQUEST',
    })
  }

  const runMock = async (fallbackReason) => {
    const updated = await mutateMockRoom({
      groupId,
      actor,
      fallbackSnapshot: roomSnapshot,
      updater: (room) => {
        if (room.status !== LIFECYCLE_ROOM_STATUS.LOCKED) {
          throw new ApiError('Phòng học hiện không ở trạng thái đang khóa.', {
            status: 409,
            errorCode: 'INVALID_GROUP_STATUS',
          })
        }
        const nowIso = new Date().toISOString()
        return {
          ...room,
          status: resolveReopenedStatus(room),
          lockedAt: null,
          lockReason: '',
          updatedAt: nowIso,
        }
      },
    })
    return { room: updated, source: 'mock', fallbackReason }
  }

  if (USE_MOCK_API || useMock) {
    return runMock(USE_MOCK_API ? 'ENV_MOCK_ENABLED' : 'MOCK_MODE_ACTIVE')
  }

  try {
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
    return { room: updated, source: 'api', fallbackReason: null }
  } catch (error) {
    if (shouldFallbackToMock(error)) {
      return runMock(
        error.status === 0 ? 'BACKEND_OFFLINE' : 'BACKEND_T35_NOT_MOUNTED',
      )
    }
    throw error
  }
}

/**
 * Giải tán phòng học -> Archived (lưu trữ tối thiểu 90 ngày, chặn thành viên truy cập — AC-09, BR-13).
 * POST /api/admin/study-groups/{group_id}/archive  { reason }
 */
export async function archiveAdminRoom({
  groupId,
  reason,
  useMock = false,
  actor = null,
  roomSnapshot = null,
}) {
  const trimmedReason = validateReason(
    reason,
    'Bắt buộc nhập lý do khi giải tán và lưu trữ phòng học.',
  )

  const runMock = async (fallbackReason) => {
    const updated = await mutateMockRoom({
      groupId,
      actor,
      fallbackSnapshot: roomSnapshot,
      updater: (room) => {
        if (room.status === LIFECYCLE_ROOM_STATUS.ARCHIVED) {
          throw new ApiError('Phòng học đã ở trạng thái lưu trữ (Archived).', {
            status: 409,
            errorCode: 'INVALID_GROUP_STATUS',
          })
        }
        const nowIso = new Date().toISOString()
        return {
          ...room,
          status: LIFECYCLE_ROOM_STATUS.ARCHIVED,
          lockedAt: null,
          lockReason: '',
          archivedAt: nowIso,
          archiveReason: trimmedReason,
          archiveSource: ARCHIVE_SOURCE.ADMIN_DISSOLVED,
          updatedAt: nowIso,
        }
      },
    })
    return { room: updated, source: 'mock', fallbackReason }
  }

  if (USE_MOCK_API || useMock) {
    return runMock(USE_MOCK_API ? 'ENV_MOCK_ENABLED' : 'MOCK_MODE_ACTIVE')
  }

  try {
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
    return { room: updated, source: 'api', fallbackReason: null }
  } catch (error) {
    if (shouldFallbackToMock(error)) {
      return runMock(
        error.status === 0 ? 'BACKEND_OFFLINE' : 'BACKEND_T35_NOT_MOUNTED',
      )
    }
    throw error
  }
}

/**
 * Khôi phục phòng Archived về hoạt động (CHỈ SchoolAdmin — OPEN-12, AC-09).
 * POST /api/admin/study-groups/{group_id}/restore  { reason }
 */
export async function restoreAdminRoom({
  groupId,
  reason,
  useMock = false,
  actor = null,
  roomSnapshot = null,
}) {
  const trimmedReason = validateReason(
    reason,
    'Vui lòng nhập ghi chú / lý do khôi phục phòng học.',
  )

  const runMock = async (fallbackReason) => {
    const updated = await mutateMockRoom({
      groupId,
      actor,
      requireSchoolAdmin: true,
      fallbackSnapshot: roomSnapshot,
      updater: (room) => {
        if (room.status !== LIFECYCLE_ROOM_STATUS.ARCHIVED) {
          throw new ApiError('Chỉ có thể khôi phục phòng đang ở trạng thái Archived.', {
            status: 409,
            errorCode: 'INVALID_GROUP_STATUS',
          })
        }
        const nowIso = new Date().toISOString()
        return {
          ...room,
          status: resolveReopenedStatus(room),
          archivedAt: null,
          archiveReason: '',
          archiveSource: null,
          inactivityWarnedAt: null,
          lastActivityAt: nowIso,
          restoredAt: nowIso,
          restoreReason: trimmedReason,
          updatedAt: nowIso,
        }
      },
    })
    return { room: updated, source: 'mock', fallbackReason }
  }

  if (USE_MOCK_API || useMock) {
    return runMock(USE_MOCK_API ? 'ENV_MOCK_ENABLED' : 'MOCK_MODE_ACTIVE')
  }

  try {
    const payload = await requestLifecycleApi(
      `${ADMIN_GROUPS_PATH}/${encodeURIComponent(groupId)}/restore`,
      {
        method: 'POST',
        body: { reason: trimmedReason },
      },
    )
    const nowIso = new Date().toISOString()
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
      lastActivityAt: nowIso,
      restoredAt: nowIso,
      restoreReason: trimmedReason,
    })
    return { room: updated, source: 'api', fallbackReason: null }
  } catch (error) {
    if (shouldFallbackToMock(error)) {
      return runMock(
        error.status === 0 ? 'BACKEND_OFFLINE' : 'BACKEND_T35_NOT_MOUNTED',
      )
    }
    throw error
  }
}
