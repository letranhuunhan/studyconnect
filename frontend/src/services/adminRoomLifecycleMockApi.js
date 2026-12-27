// Tầng dữ liệu mẫu và giả lập localStorage cho Quản lý vòng đời & Lưu trữ phòng học (T-36).
// CHỈ được gọi từ adminRoomLifecycleApi.js khi cờ VITE_USE_MOCK_API === 'true'.
import { ApiError } from './authApi'

export const LIFECYCLE_STORAGE_KEY = 'studyconnect_admin_room_lifecycle_v1'

const MS_PER_DAY = 24 * 60 * 60 * 1000

const ROLE = {
  SCHOOL_ADMIN: 'SchoolAdmin',
  DEPARTMENT_ADMIN: 'DepartmentAdmin',
}

const STATUS = {
  ACTIVE: 'Active',
  FULL: 'Full',
  LOCKED: 'Locked',
  ARCHIVED: 'Archived',
}

const ARCHIVE_SRC = {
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
  return new Date(
    Date.now() - days * MS_PER_DAY - extraHours * 60 * 60 * 1000,
  ).toISOString()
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
      purpose:
        'Hệ thống hóa kiến thức Đồ thị, Cây AVL, Quy hoạch động và giải đề cuối kỳ.',
      description:
        'Thảo luận tối thứ 3 & thứ 5 hàng tuần, chia sẻ tài liệu giải bài tập.',
      privacy: 'Public',
      currentMembers: 8,
      maxMembers: 12,
      requireApproval: false,
      status: STATUS.ACTIVE,
      leaderName: 'Nguyễn Minh Khoa',
      leaderEmail: '',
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
      purpose:
        'Phân tích gói tin Wireshark, cấu hình định tuyến và thực hành bài lab TCP/IP.',
      description:
        'Phòng đã đủ sĩ số tối đa và đang mở danh sách chờ (Waitlist).',
      privacy: 'Public',
      currentMembers: 10,
      maxMembers: 10,
      requireApproval: false,
      status: STATUS.FULL,
      leaderName: 'Trương Đức Mạnh',
      leaderEmail: '',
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
      purpose:
        'Ôn tập phân phối xác suất, kiểm định giả thuyết và phân tích dữ liệu với R/Python.',
      description: 'Nhóm đã nhận cảnh báo 14 ngày chưa có tương tác hợp lệ.',
      privacy: 'Public',
      currentMembers: 14,
      maxMembers: 25,
      requireApproval: false,
      status: STATUS.ACTIVE,
      leaderName: 'Võ Ngọc Hân',
      leaderEmail: '',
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
      purpose:
        'Trao đổi bài lab Verilog/SystemVerilog và mô phỏng dạng sóng trên ModelSim.',
      description: 'Phòng riêng tư dành cho nhóm đồ án thiết kế vi mạch số.',
      privacy: 'Private',
      currentMembers: 6,
      maxMembers: 12,
      requireApproval: true,
      status: STATUS.ACTIVE,
      leaderName: 'Bùi Thanh Tùng',
      leaderEmail: '',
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
      purpose:
        'Trao đổi kiến trúc REST API, React và thực hành tối ưu hiệu năng ứng dụng web.',
      description: 'Phòng đang tạm khóa để kiểm duyệt nội dung tệp bị báo cáo.',
      privacy: 'Public',
      currentMembers: 9,
      maxMembers: 15,
      requireApproval: true,
      status: STATUS.LOCKED,
      leaderName: 'Phạm Quốc Bảo',
      leaderEmail: '',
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
      purpose:
        'Luyện giải bài tập không gian véc-tơ, ánh xạ tuyến tính và chéo hóa ma trận.',
      description:
        'Đang tạm khóa do phát sinh tin nhắn spam cần Trưởng nhóm rà soát.',
      privacy: 'Public',
      currentMembers: 6,
      maxMembers: 10,
      requireApproval: false,
      status: STATUS.LOCKED,
      leaderName: 'Đặng Gia Huy',
      leaderEmail: '',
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
      purpose:
        'Phân tích SRS, thiết kế kiến trúc và thực hành quy trình Agile/Scrum.',
      description: 'Phòng đã giải tán và chuyển sang trạng thái lưu trữ.',
      privacy: 'Private',
      currentMembers: 6,
      maxMembers: 8,
      requireApproval: true,
      status: STATUS.ARCHIVED,
      leaderName: 'Trần Hoàng Nam',
      leaderEmail: '',
      createdAt: daysAgoIso(110),
      updatedAt: daysAgoIso(12),
      lastActivityAt: daysAgoIso(18),
      inactivityWarnedAt: null,
      lockedAt: null,
      lockReason: '',
      archivedAt: daysAgoIso(12),
      archiveReason:
        'Giải tán phòng theo quyết định kiểm duyệt do phát sinh trao đổi sai mục đích học tập sau khi kết thúc học phần.',
      archiveSource: ARCHIVE_SRC.ADMIN_DISSOLVED,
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
      purpose:
        'Đọc bài báo nhập môn và triển khai mạng CNN bằng PyTorch theo lộ trình 8 tuần.',
      description:
        'Tự động lưu trữ sau 21 ngày không phát sinh tương tác hợp lệ.',
      privacy: 'Private',
      currentMembers: 5,
      maxMembers: 10,
      requireApproval: true,
      status: STATUS.ARCHIVED,
      leaderName: 'Lê Thảo Vy',
      leaderEmail: '',
      createdAt: daysAgoIso(125),
      updatedAt: daysAgoIso(35),
      lastActivityAt: daysAgoIso(56),
      inactivityWarnedAt: daysAgoIso(42),
      lockedAt: null,
      lockReason: '',
      archivedAt: daysAgoIso(35),
      archiveReason:
        'Tự động lưu trữ sau 21 ngày (14 ngày cảnh báo + 7 ngày gia hạn) không phát sinh tương tác hợp lệ (BR-12).',
      archiveSource: ARCHIVE_SRC.AUTO_INACTIVE,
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
      purpose:
        'Ôn lý thuyết điện từ học, quang học và hướng dẫn xử lý sai số thí nghiệm.',
      description:
        'Phòng bị giải tán sau khi nhận báo cáo chuyển cấp từ Người kiểm duyệt.',
      privacy: 'Public',
      currentMembers: 4,
      maxMembers: 12,
      requireApproval: false,
      status: STATUS.ARCHIVED,
      leaderName: 'Huỳnh Anh Thư',
      leaderEmail: '',
      createdAt: daysAgoIso(75),
      updatedAt: daysAgoIso(5),
      lastActivityAt: daysAgoIso(9),
      inactivityWarnedAt: null,
      lockedAt: null,
      lockReason: '',
      archivedAt: daysAgoIso(5),
      archiveReason:
        'Giải tán phòng do vi phạm quy chế phòng học nội bộ sau báo cáo chuyển cấp (#R-189).',
      archiveSource: ARCHIVE_SRC.ADMIN_DISSOLVED,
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
      purpose:
        'Tổng hợp sơ đồ phản ứng hữu cơ và phân tích phổ IR/NMR cho chuyên đề cuối kỳ.',
      description:
        'Đã lưu trữ quá mốc tối thiểu 90 ngày, dữ liệu vẫn đang được bảo toàn.',
      privacy: 'Public',
      currentMembers: 8,
      maxMembers: 16,
      requireApproval: false,
      status: STATUS.ARCHIVED,
      leaderName: 'Ngô Khánh Linh',
      leaderEmail: '',
      createdAt: daysAgoIso(180),
      updatedAt: daysAgoIso(95),
      lastActivityAt: daysAgoIso(116),
      inactivityWarnedAt: daysAgoIso(102),
      lockedAt: null,
      lockReason: '',
      archivedAt: daysAgoIso(95),
      archiveReason:
        'Tự động lưu trữ sau 21 ngày không có tương tác hợp lệ khi kết thúc học kỳ trước (BR-12).',
      archiveSource: ARCHIVE_SRC.AUTO_INACTIVE,
      restoredAt: null,
      restoreReason: '',
    },
  ]
}

function mockDelay(ms = 160) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function readMockRooms(normalizeLifecycleRoom) {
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

function assertMockActorPermission(
  actor,
  targetRoom,
  { requireSchoolAdmin = false } = {},
) {
  const role = actor?.role
  if (role !== ROLE.SCHOOL_ADMIN && role !== ROLE.DEPARTMENT_ADMIN) {
    throw new ApiError(
      'Bạn không có quyền thực hiện thao tác quản trị phòng học.',
      { status: 403, errorCode: 'FORBIDDEN' },
    )
  }
  if (requireSchoolAdmin && role !== ROLE.SCHOOL_ADMIN) {
    throw new ApiError(
      'Chỉ Admin trường mới có quyền khôi phục phòng đã lưu trữ.',
      { status: 403, errorCode: 'FORBIDDEN' },
    )
  }
  if (role === ROLE.DEPARTMENT_ADMIN && targetRoom) {
    const scopeDepartmentId =
      actor?.departmentId || DEFAULT_MOCK_DEPARTMENT.departmentId
    if (
      !targetRoom.departmentId ||
      targetRoom.departmentId !== scopeDepartmentId
    ) {
      throw new ApiError(
        'Bạn không có quyền thao tác ngoài phạm vi khoa được phân công.',
        { status: 403, errorCode: 'DEPARTMENT_SCOPE_FORBIDDEN' },
      )
    }
  }
}

function filterMockRoomsByActor(rooms, actor, departmentId = '') {
  if (actor?.role === ROLE.DEPARTMENT_ADMIN) {
    const scopeDepartmentId =
      actor?.departmentId || DEFAULT_MOCK_DEPARTMENT.departmentId
    if (departmentId && departmentId !== scopeDepartmentId) {
      throw new ApiError(
        'Bạn không có quyền xem dữ liệu ngoài phạm vi khoa được phân công.',
        { status: 403, errorCode: 'DEPARTMENT_SCOPE_FORBIDDEN' },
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
  return room.currentMembers >= room.maxMembers ? STATUS.FULL : STATUS.ACTIVE
}

function upsertMockRoom(rooms, fallbackSnapshot, normalizeLifecycleRoom) {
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
  normalizeLifecycleRoom,
  updater,
}) {
  await mockDelay()
  const baseRooms = upsertMockRoom(
    readMockRooms(normalizeLifecycleRoom),
    fallbackSnapshot,
    normalizeLifecycleRoom,
  )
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

export function mockResetLifecycleRooms() {
  const seeded = buildSeedMockRooms()
  writeMockRooms(seeded)
  return seeded
}

export async function mockFetchLifecycleRooms(
  { departmentId = '', actor = null },
  normalizeLifecycleRoom,
) {
  await mockDelay(140)
  assertMockActorPermission(actor, null)
  const rooms = filterMockRoomsByActor(
    readMockRooms(normalizeLifecycleRoom),
    actor,
    departmentId,
  )
  return {
    rooms,
    departments: MOCK_DEPARTMENTS,
    source: 'mock',
  }
}

export async function mockLockAdminRoom(
  { groupId, trimmedReason, actor = null, roomSnapshot = null },
  normalizeLifecycleRoom,
) {
  const updated = await mutateMockRoom({
    groupId,
    actor,
    fallbackSnapshot: roomSnapshot,
    normalizeLifecycleRoom,
    updater: (room) => {
      if (room.status !== STATUS.ACTIVE && room.status !== STATUS.FULL) {
        throw new ApiError(
          'Chỉ có thể khóa phòng đang hoạt động hoặc đã đủ chỗ.',
          { status: 409, errorCode: 'INVALID_GROUP_STATUS' },
        )
      }
      const nowIso = new Date().toISOString()
      return {
        ...room,
        status: STATUS.LOCKED,
        lockedAt: nowIso,
        lockReason: trimmedReason,
        updatedAt: nowIso,
      }
    },
  })
  return { room: updated, source: 'mock' }
}

export async function mockUnlockAdminRoom(
  { groupId, actor = null, roomSnapshot = null },
  normalizeLifecycleRoom,
) {
  const updated = await mutateMockRoom({
    groupId,
    actor,
    fallbackSnapshot: roomSnapshot,
    normalizeLifecycleRoom,
    updater: (room) => {
      if (room.status !== STATUS.LOCKED) {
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
  return { room: updated, source: 'mock' }
}

export async function mockArchiveAdminRoom(
  { groupId, trimmedReason, actor = null, roomSnapshot = null },
  normalizeLifecycleRoom,
) {
  const updated = await mutateMockRoom({
    groupId,
    actor,
    fallbackSnapshot: roomSnapshot,
    normalizeLifecycleRoom,
    updater: (room) => {
      if (room.status === STATUS.ARCHIVED) {
        throw new ApiError('Phòng học đã ở trạng thái lưu trữ (Archived).', {
          status: 409,
          errorCode: 'INVALID_GROUP_STATUS',
        })
      }
      const nowIso = new Date().toISOString()
      return {
        ...room,
        status: STATUS.ARCHIVED,
        lockedAt: null,
        lockReason: '',
        archivedAt: nowIso,
        archiveReason: trimmedReason,
        archiveSource: ARCHIVE_SRC.ADMIN_DISSOLVED,
        updatedAt: nowIso,
      }
    },
  })
  return { room: updated, source: 'mock' }
}

export async function mockRestoreAdminRoom(
  { groupId, trimmedReason, actor = null, roomSnapshot = null },
  normalizeLifecycleRoom,
) {
  const updated = await mutateMockRoom({
    groupId,
    actor,
    requireSchoolAdmin: true,
    fallbackSnapshot: roomSnapshot,
    normalizeLifecycleRoom,
    updater: (room) => {
      if (room.status !== STATUS.ARCHIVED) {
        throw new ApiError(
          'Chỉ có thể khôi phục phòng đang ở trạng thái Archived.',
          { status: 409, errorCode: 'INVALID_GROUP_STATUS' },
        )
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
  return { room: updated, source: 'mock' }
}
