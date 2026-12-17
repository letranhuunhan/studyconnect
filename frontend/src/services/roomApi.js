import { getAuthSession } from './authApi'

// TODO: Thay bằng API thật của TV-05 khi Backend bổ sung module rooms & waitlist
// (ví dụ GET /api/rooms, GET /api/rooms/:roomId, POST /api/rooms, POST /api/rooms/:roomId/join,
//  DELETE /api/rooms/:roomId/leave, POST /api/rooms/:roomId/waitlist, ...).
const CREATED_ROOMS_STORAGE_KEY = 'studyconnect_created_rooms'
const ROOMS_STATE_STORAGE_KEY = 'studyconnect_rooms_state_v1'
const MOCK_USER_PREFS_STORAGE_KEY = 'studyconnect_mock_user_prefs_v1'

export const MAX_WAITLIST_SIZE = 5
export const WAITLIST_HOLD_DURATION_MS = 24 * 60 * 60 * 1000
export const MAX_JOINED_GROUPS = 10
export const FULL_DEMO_ROOM_ID = 'room-010'

const BASE_EXTERNAL_JOINED_GROUPS = 3

export const ROOM_STATUS = {
  ACTIVE: 'Active',
  FULL: 'Full',
  PENDING_APPROVAL: 'Pending Approval',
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
  { value: 'all', label: 'Tất cả loại phòng' },
  { value: ROOM_PRIVACY.PUBLIC, label: 'Công khai' },
  { value: ROOM_PRIVACY.PRIVATE, label: 'Riêng tư' },
]

export const FACULTY_OPTIONS = [
  'Công nghệ Thông tin',
  'Toán - Tin học',
  'Điện tử - Viễn thông',
  'Vật lý - Vật lý Kỹ thuật',
  'Hóa học',
  'Sinh học - Công nghệ Sinh học',
  'Khoa học liên ngành',
]

export const MAJORS_BY_FACULTY = {
  'Công nghệ Thông tin': [
    'Khoa học Máy tính',
    'Kỹ thuật Phần mềm',
    'Hệ thống Thông tin',
    'Trí tuệ Nhân tạo',
    'An toàn Thông tin',
  ],
  'Toán - Tin học': ['Toán học', 'Toán ứng dụng', 'Khoa học Dữ liệu'],
  'Điện tử - Viễn thông': ['Kỹ thuật Điện tử - Viễn thông', 'Thiết kế Vi mạch'],
  'Vật lý - Vật lý Kỹ thuật': ['Vật lý Kỹ thuật', 'Vật lý Tin học'],
  'Hóa học': ['Hóa học', 'Công nghệ Kỹ thuật Hóa học'],
  'Sinh học - Công nghệ Sinh học': ['Công nghệ Sinh học', 'Sinh học'],
  'Khoa học liên ngành': ['Quản trị Công nghệ', 'Khoa học Môi trường'],
}

export const ALL_MAJORS = Array.from(
  new Set(Object.values(MAJORS_BY_FACULTY).flat()),
)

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

const SAMPLE_STUDENT_POOL = [
  { fullName: 'Nguyễn Minh Khôi', studentId: '22120042' },
  { fullName: 'Trần Thị Mai Anh', studentId: '22120088' },
  { fullName: 'Lê Hoàng Phúc', studentId: '22120115' },
  { fullName: 'Phạm Gia Bảo', studentId: '22120137' },
  { fullName: 'Võ Thị Thu Trang', studentId: '22120164' },
  { fullName: 'Đặng Quốc Hưng', studentId: '22120192' },
  { fullName: 'Bùi Ngọc Diệp', studentId: '22120205' },
  { fullName: 'Huỳnh Tấn Đạt', studentId: '22120231' },
  { fullName: 'Ngô Minh Thư', studentId: '22120249' },
  { fullName: 'Dương Quang Vinh', studentId: '22120276' },
  { fullName: 'Lý Thảo Nguyên', studentId: '22120304' },
  { fullName: 'Tạ Hoàng Long', studentId: '22120328' },
  { fullName: 'Phan Thanh Thảo', studentId: '22120351' },
  { fullName: 'Vũ Đức Anh', studentId: '22120379' },
  { fullName: 'Hồ Khánh Vân', studentId: '22120402' },
]

const EXTRA_WAITLIST_MOCK_POOL = [
  { userId: 'wl-mock-1', fullName: 'Đỗ Minh Quân', studentId: '22120312' },
  { userId: 'wl-mock-2', fullName: 'Phạm Thị Ngọc Ánh', studentId: '22120418' },
  { userId: 'wl-mock-3', fullName: 'Nguyễn Hữu Tín', studentId: '22120445' },
  { userId: 'wl-mock-4', fullName: 'Trần Khánh Huyền', studentId: '22120467' },
  { userId: 'wl-mock-5', fullName: 'Lê Quốc Khánh', studentId: '22120491' },
]

/**
 * Dữ liệu mẫu mô phỏng danh sách phòng học (10 phòng đa dạng Khoa/Ngành/Môn/Loại/Sĩ số).
 * Lưu ý nghiệp vụ (BR-07 / FR-GROUP-10 / OPEN-02 / OPEN-03):
 * - Phòng có trạng thái 'Full' (hoặc currentMembers >= maxMembers) sẽ được ẩn khỏi kết quả tìm kiếm chung,
 *   nhưng vẫn truy cập được qua link trực tiếp /rooms/:roomId để đăng ký Danh sách chờ (Waitlist).
 * - Phòng mới tạo sẽ có trạng thái 'Pending Approval' và không hiển thị trong danh sách Active cho đến khi Admin duyệt.
 */
export const MOCK_ROOMS = [
  {
    id: 'room-001',
    name: 'Ôn thi Cấu trúc Dữ liệu & Giải thuật — HK1',
    subject: 'Cấu trúc Dữ liệu & Giải thuật',
    faculty: 'Công nghệ Thông tin',
    major: 'Khoa học Máy tính',
    privacy: ROOM_PRIVACY.PUBLIC,
    currentMembers: 7,
    maxMembers: 12,
    description:
      'Luyện giải bài tập cây nhị phân, đồ thị, quy hoạch động và chữa đề thi cuối kỳ các năm trước vào tối thứ 3 & thứ 5.',
    status: ROOM_STATUS.ACTIVE,
    requireApproval: false,
    hasJoinCode: false,
    joinCode: '',
    leaderName: 'Nguyễn Minh Khoa',
    createdAt: '2026-11-28T08:30:00.000Z',
  },
  {
    id: 'room-002',
    name: 'Nhóm Đồ án Nhập môn Công nghệ Phần mềm',
    subject: 'Nhập môn Công nghệ Phần mềm',
    faculty: 'Công nghệ Thông tin',
    major: 'Kỹ thuật Phần mềm',
    privacy: ROOM_PRIVACY.PRIVATE,
    currentMembers: 4,
    maxMembers: 8,
    description:
      'Cùng phân tích SRS, thiết kế kiến trúc hệ thống, review Pull Request và thực hành quy trình Agile/Scrum cho đồ án môn học.',
    status: ROOM_STATUS.ACTIVE,
    requireApproval: true,
    hasJoinCode: true,
    joinCode: 'CNPM2026',
    leaderName: 'Trần Hoàng Nam',
    createdAt: '2026-11-29T13:15:00.000Z',
  },
  {
    id: 'room-003',
    name: 'Thực hành Thiết kế & Tối ưu Cơ sở Dữ liệu',
    subject: 'Cơ sở Dữ liệu',
    faculty: 'Công nghệ Thông tin',
    major: 'Hệ thống Thông tin',
    privacy: ROOM_PRIVACY.PUBLIC,
    currentMembers: 11,
    maxMembers: 20,
    description:
      'Chuẩn hóa ERD, luyện viết truy vấn SQL nâng cao trên PostgreSQL, đánh chỉ mục và phân tích kế hoạch thực thi truy vấn.',
    status: ROOM_STATUS.ACTIVE,
    requireApproval: false,
    hasJoinCode: false,
    joinCode: '',
    leaderName: 'Lê Thảo Vy',
    createdAt: '2026-11-30T09:00:00.000Z',
  },
  {
    id: 'room-004',
    name: 'Seminar Học máy & Mạng Nơ-ron cơ bản',
    subject: 'Học máy (Machine Learning)',
    faculty: 'Công nghệ Thông tin',
    major: 'Trí tuệ Nhân tạo',
    privacy: ROOM_PRIVACY.PRIVATE,
    currentMembers: 6,
    maxMembers: 10,
    description:
      'Đọc bài báo nhập môn, triển khai thuật toán hồi quy, phân lớp và mạng CNN bằng PyTorch theo lộ trình 8 tuần.',
    status: ROOM_STATUS.ACTIVE,
    requireApproval: true,
    hasJoinCode: false,
    joinCode: '',
    leaderName: 'Phạm Quốc Bảo',
    createdAt: '2026-12-01T14:20:00.000Z',
  },
  {
    id: 'room-005',
    name: 'Giải bài tập Xác suất Thống kê ứng dụng',
    subject: 'Xác suất Thống kê',
    faculty: 'Toán - Tin học',
    major: 'Khoa học Dữ liệu',
    privacy: ROOM_PRIVACY.PUBLIC,
    currentMembers: 14,
    maxMembers: 25,
    description:
      'Hệ thống lại phân phối xác suất, ước lượng tham số, kiểm định giả thuyết và thực hành phân tích dữ liệu với R/Python.',
    status: ROOM_STATUS.ACTIVE,
    requireApproval: false,
    hasJoinCode: false,
    joinCode: '',
    leaderName: 'Võ Ngọc Hân',
    createdAt: '2026-12-02T10:45:00.000Z',
  },
  {
    id: 'room-006',
    name: 'Ôn tập Giải tích 2 & Phương trình Vi phân',
    subject: 'Giải tích 2',
    faculty: 'Toán - Tin học',
    major: 'Toán ứng dụng',
    privacy: ROOM_PRIVACY.PUBLIC,
    currentMembers: 9,
    maxMembers: 18,
    description:
      'Tập trung giải tích hàm nhiều biến, tích phân bội, tích phân đường/mặt và tổng hợp bộ đề ôn giữa kỳ cho sinh viên năm nhất, năm hai.',
    status: ROOM_STATUS.ACTIVE,
    requireApproval: false,
    hasJoinCode: false,
    joinCode: '',
    leaderName: 'Đặng Gia Huy',
    createdAt: '2026-12-03T07:50:00.000Z',
  },
  {
    id: 'room-007',
    name: 'Lab Thiết kế Mạch số & Lập trình FPGA',
    subject: 'Kỹ thuật Số & FPGA',
    faculty: 'Điện tử - Viễn thông',
    major: 'Thiết kế Vi mạch',
    privacy: ROOM_PRIVACY.PRIVATE,
    currentMembers: 5,
    maxMembers: 12,
    description:
      'Trao đổi bài lab Verilog/SystemVerilog, mô phỏng dạng sóng trên ModelSim và chuẩn bị đồ án thiết kế vi mạch số.',
    status: ROOM_STATUS.ACTIVE,
    requireApproval: true,
    hasJoinCode: true,
    joinCode: 'FPGA2026',
    leaderName: 'Bùi Thanh Tùng',
    createdAt: '2026-12-04T15:10:00.000Z',
  },
  {
    id: 'room-008',
    name: 'Học nhóm Vật lý Đại cương & Thực hành Thí nghiệm',
    subject: 'Vật lý Đại cương',
    faculty: 'Vật lý - Vật lý Kỹ thuật',
    major: 'Vật lý Kỹ thuật',
    privacy: ROOM_PRIVACY.PUBLIC,
    currentMembers: 6,
    maxMembers: 15,
    description:
      'Ôn lý thuyết điện từ học, quang học, hướng dẫn xử lý sai số báo cáo thí nghiệm và giải bài tập chương trước mỗi buổi học.',
    status: ROOM_STATUS.ACTIVE,
    requireApproval: false,
    hasJoinCode: false,
    joinCode: '',
    leaderName: 'Huỳnh Anh Thư',
    createdAt: '2026-12-05T11:30:00.000Z',
  },
  {
    id: 'room-009',
    name: 'Thảo luận Cơ chế Phản ứng Hóa hữu cơ',
    subject: 'Hóa hữu cơ',
    faculty: 'Hóa học',
    major: 'Hóa học',
    privacy: ROOM_PRIVACY.PUBLIC,
    currentMembers: 8,
    maxMembers: 16,
    description:
      'Tổng hợp sơ đồ phản ứng hữu cơ, phân tích phổ IR/NMR và chuẩn bị bài thuyết trình seminar chuyên đề cuối kỳ.',
    status: ROOM_STATUS.ACTIVE,
    requireApproval: false,
    hasJoinCode: false,
    joinCode: '',
    leaderName: 'Ngô Khánh Linh',
    createdAt: '2026-12-06T16:00:00.000Z',
  },
  {
    // Phòng mẫu ở trạng thái Full (10/10) kèm 2 người chờ sẵn trong Waitlist để kiểm thử OPEN-02 & OPEN-03
    id: FULL_DEMO_ROOM_ID,
    name: 'Luyện đề Mạng máy tính & Bảo mật Hệ thống',
    subject: 'Mạng máy tính',
    faculty: 'Công nghệ Thông tin',
    major: 'An toàn Thông tin',
    privacy: ROOM_PRIVACY.PUBLIC,
    currentMembers: 10,
    maxMembers: 10,
    description:
      'Phân tích gói tin Wireshark, cấu hình định tuyến, thực hành bảo mật tầng mạng và ôn tập đề thi TCP/IP (phòng đã đủ sĩ số 10/10 — mở qua link trực tiếp để đăng ký Waitlist).',
    status: ROOM_STATUS.FULL,
    requireApproval: false,
    hasJoinCode: false,
    joinCode: '',
    leaderName: 'Trương Đức Mạnh',
    createdAt: '2026-12-06T18:00:00.000Z',
  },
]

function normalizeText(value) {
  return (value || '')
    .toString()
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function buildInitialMembersForRoom(room, roomIndex) {
  const createdTime = new Date(room.createdAt || '2026-12-01T08:00:00.000Z').getTime()
  const members = [
    {
      id: `${room.id}-leader`,
      fullName: room.leaderName || 'Trưởng nhóm',
      studentId: `211200${String(11 + roomIndex).padStart(2, '0')}`,
      role: 'Trưởng nhóm',
      joinedAt: new Date(createdTime).toISOString(),
    },
  ]

  const targetCount = Math.max(1, Number(room.currentMembers) || 1)
  for (let i = 1; i < targetCount; i += 1) {
    const sample =
      SAMPLE_STUDENT_POOL[(roomIndex * 3 + i - 1) % SAMPLE_STUDENT_POOL.length]
    members.push({
      id: `${room.id}-member-${i}`,
      fullName: sample.fullName,
      studentId: sample.studentId,
      role: i === 1 ? 'Phó nhóm' : 'Thành viên',
      joinedAt: new Date(createdTime + i * 3600 * 1000 * 6).toISOString(),
    })
  }

  return members
}

function buildInitialWaitlistForRoom(room) {
  if (room.id !== FULL_DEMO_ROOM_ID) {
    return []
  }

  const baseTime = Date.now() - 3 * 60 * 60 * 1000
  return [
    {
      id: 'wl-seed-1',
      userId: EXTRA_WAITLIST_MOCK_POOL[0].userId,
      fullName: EXTRA_WAITLIST_MOCK_POOL[0].fullName,
      studentId: EXTRA_WAITLIST_MOCK_POOL[0].studentId,
      joinedAt: new Date(baseTime).toISOString(),
      status: WAITLIST_STATUS.WAITING,
      holdExpiresAt: null,
    },
    {
      id: 'wl-seed-2',
      userId: EXTRA_WAITLIST_MOCK_POOL[1].userId,
      fullName: EXTRA_WAITLIST_MOCK_POOL[1].fullName,
      studentId: EXTRA_WAITLIST_MOCK_POOL[1].studentId,
      joinedAt: new Date(baseTime + 45 * 60 * 1000).toISOString(),
      status: WAITLIST_STATUS.WAITING,
      holdExpiresAt: null,
    },
  ]
}

function createSeedRoomState(room, index) {
  const members = buildInitialMembersForRoom(room, index)
  const waitlist = buildInitialWaitlistForRoom(room)
  return {
    ...room,
    members,
    currentMembers: members.length,
    waitlist,
    pendingJoinRequests: [],
  }
}

export function getCurrentStudentProfile() {
  const session = getAuthSession()
  if (session?.user) {
    return {
      id: session.user.id || session.user.email || 'student-current',
      fullName: session.user.fullName || 'Sinh viên HCMUS',
      studentId: session.user.studentId || '22120108',
      email: session.user.email || 'student@student.hcmus.edu.vn',
      isAuthenticated: true,
    }
  }

  return {
    id: 'student-current',
    fullName: 'Sinh viên HCMUS',
    studentId: '22120108',
    email: '22120108@student.hcmus.edu.vn',
    isAuthenticated: false,
  }
}

function readMockUserPrefs() {
  if (typeof window === 'undefined') {
    return { simulateGroupLimitReached: false }
  }
  try {
    const raw = window.localStorage.getItem(MOCK_USER_PREFS_STORAGE_KEY)
    if (!raw) return { simulateGroupLimitReached: false }
    const parsed = JSON.parse(raw)
    return {
      simulateGroupLimitReached: Boolean(parsed?.simulateGroupLimitReached),
    }
  } catch {
    return { simulateGroupLimitReached: false }
  }
}

function writeMockUserPrefs(prefs) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(MOCK_USER_PREFS_STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    // Bỏ qua nếu localStorage bị giới hạn quyền ghi
  }
}

function loadRoomsStateMap() {
  const seedMap = {}
  MOCK_ROOMS.forEach((room, index) => {
    seedMap[room.id] = createSeedRoomState(room, index)
  })

  if (typeof window === 'undefined') {
    return seedMap
  }

  try {
    const raw = window.localStorage.getItem(ROOMS_STATE_STORAGE_KEY)
    if (!raw) {
      window.localStorage.setItem(ROOMS_STATE_STORAGE_KEY, JSON.stringify(seedMap))
      return seedMap
    }

    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') {
      return seedMap
    }

    // Đảm bảo tất cả phòng mẫu mới bổ sung đều tồn tại trong state
    const merged = { ...seedMap, ...parsed }
    Object.keys(seedMap).forEach((roomId) => {
      if (!Array.isArray(merged[roomId]?.members)) {
        merged[roomId] = seedMap[roomId]
      }
      if (!Array.isArray(merged[roomId]?.waitlist)) {
        merged[roomId].waitlist = seedMap[roomId].waitlist
      }
      if (!Array.isArray(merged[roomId]?.pendingJoinRequests)) {
        merged[roomId].pendingJoinRequests = []
      }
    })
    return merged
  } catch {
    return seedMap
  }
}

function saveRoomsStateMap(stateMap) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(ROOMS_STATE_STORAGE_KEY, JSON.stringify(stateMap))
  } catch {
    // Bỏ qua nếu localStorage bị giới hạn quyền ghi
  }
}

function promoteNextWaitlistEntries(room, nowMs) {
  const waitlist = Array.isArray(room.waitlist) ? [...room.waitlist] : []
  const memberCount = Array.isArray(room.members) ? room.members.length : room.currentMembers

  let activeHoldingCount = waitlist.filter(
    (entry) =>
      entry.status === WAITLIST_STATUS.HOLDING &&
      entry.holdExpiresAt &&
      new Date(entry.holdExpiresAt).getTime() > nowMs,
  ).length

  let availableForHold = Math.max(0, room.maxMembers - memberCount - activeHoldingCount)

  if (availableForHold > 0) {
    for (let i = 0; i < waitlist.length && availableForHold > 0; i += 1) {
      if (waitlist[i].status === WAITLIST_STATUS.WAITING) {
        waitlist[i] = {
          ...waitlist[i],
          status: WAITLIST_STATUS.HOLDING,
          holdExpiresAt: new Date(nowMs + WAITLIST_HOLD_DURATION_MS).toISOString(),
        }
        activeHoldingCount += 1
        availableForHold -= 1
      }
    }
  }

  return waitlist
}

function reconcileRoomWaitlistAndStatus(room) {
  const nowMs = Date.now()
  const members = Array.isArray(room.members) ? room.members : []
  let waitlist = Array.isArray(room.waitlist) ? [...room.waitlist] : []

  // Loại bỏ các suất giữ chỗ đã hết hạn 24h
  waitlist = waitlist.filter((entry) => {
    if (entry.status !== WAITLIST_STATUS.HOLDING) return true
    if (!entry.holdExpiresAt) return false
    return new Date(entry.holdExpiresAt).getTime() > nowMs
  })

  // Nếu phòng còn chỗ trống và vẫn có người chờ, tự động cấp suất giữ chỗ 24h theo thứ tự #1 (OPEN-03)
  waitlist = promoteNextWaitlistEntries({ ...room, members, waitlist }, nowMs)

  const holdingCount = waitlist.filter(
    (entry) => entry.status === WAITLIST_STATUS.HOLDING,
  ).length
  const effectiveOccupied = members.length + holdingCount

  let nextStatus = room.status
  if (room.status !== ROOM_STATUS.PENDING_APPROVAL) {
    nextStatus =
      effectiveOccupied >= room.maxMembers ? ROOM_STATUS.FULL : ROOM_STATUS.ACTIVE
  }

  return {
    ...room,
    members,
    currentMembers: members.length,
    waitlist,
    status: nextStatus,
  }
}

function getAllReconciledRoomsMap() {
  const map = loadRoomsStateMap()
  let hasChanged = false

  Object.keys(map).forEach((roomId) => {
    const before = JSON.stringify(map[roomId])
    const updated = reconcileRoomWaitlistAndStatus(map[roomId])
    if (JSON.stringify(updated) !== before) {
      map[roomId] = updated
      hasChanged = true
    }
  })

  if (hasChanged) {
    saveRoomsStateMap(map)
  }

  return map
}

function computeGroupLimitState(roomsMap, currentUser) {
  const prefs = readMockUserPrefs()
  const joinedMockRoomsCount = Object.values(roomsMap).filter((room) =>
    (room.members || []).some((member) => member.id === currentUser.id),
  ).length

  const actualJoinedCount = BASE_EXTERNAL_JOINED_GROUPS + joinedMockRoomsCount
  const joinedCount = prefs.simulateGroupLimitReached
    ? MAX_JOINED_GROUPS
    : Math.min(MAX_JOINED_GROUPS, actualJoinedCount)

  return {
    joinedCount,
    maxGroups: MAX_JOINED_GROUPS,
    isAtLimit: joinedCount >= MAX_JOINED_GROUPS,
    simulateGroupLimitReached: prefs.simulateGroupLimitReached,
  }
}

function buildRoomDetailPayload(room, roomsMap, currentUser) {
  const members = Array.isArray(room.members) ? room.members : []
  const waitlist = Array.isArray(room.waitlist) ? room.waitlist : []
  const pendingJoinRequests = Array.isArray(room.pendingJoinRequests)
    ? room.pendingJoinRequests
    : []

  const isMember = members.some((member) => member.id === currentUser.id)
  const pendingRequest =
    pendingJoinRequests.find((req) => req.userId === currentUser.id) || null
  const waitlistIndex = waitlist.findIndex(
    (entry) => entry.userId === currentUser.id,
  )
  const myWaitlistEntry = waitlistIndex >= 0 ? waitlist[waitlistIndex] : null

  const holdingCount = waitlist.filter(
    (entry) => entry.status === WAITLIST_STATUS.HOLDING,
  ).length
  const openUnreservedSlots = Math.max(
    0,
    room.maxMembers - members.length - holdingCount,
  )
  const isEffectivelyFull =
    room.status === ROOM_STATUS.FULL || openUnreservedSlots === 0

  const groupLimit = computeGroupLimitState(roomsMap, currentUser)

  return {
    room: {
      ...room,
      currentMembers: members.length,
      holdingSlotsCount: holdingCount,
      openUnreservedSlots,
      isEffectivelyFull,
    },
    currentUser,
    membership: {
      isMember,
      hasPendingRequest: Boolean(pendingRequest),
      pendingRequest,
    },
    waitlistInfo: {
      entries: waitlist,
      count: waitlist.length,
      maxSize: MAX_WAITLIST_SIZE,
      isFull: waitlist.length >= MAX_WAITLIST_SIZE,
      isUserInWaitlist: waitlistIndex >= 0,
      userPosition: waitlistIndex >= 0 ? waitlistIndex + 1 : null,
      userEntry: myWaitlistEntry,
      isUserHoldingSlot: myWaitlistEntry?.status === WAITLIST_STATUS.HOLDING,
      holdExpiresAt: myWaitlistEntry?.holdExpiresAt || null,
    },
    groupLimit,
  }
}

export function getPendingCreatedRooms() {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(CREATED_ROOMS_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function savePendingCreatedRoom(room) {
  if (typeof window === 'undefined') return
  try {
    const existing = getPendingCreatedRooms()
    const next = [room, ...existing]
    window.localStorage.setItem(CREATED_ROOMS_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Bỏ qua nếu localStorage bị giới hạn quyền ghi
  }
}

export function getAvailableFilterOptions() {
  const roomsMap = getAllReconciledRoomsMap()
  const activeRooms = Object.values(roomsMap).filter(
    (room) =>
      room.status === ROOM_STATUS.ACTIVE &&
      room.currentMembers < room.maxMembers,
  )

  const subjects = Array.from(
    new Set(activeRooms.map((room) => room.subject)),
  ).sort((a, b) => a.localeCompare(b, 'vi'))

  const faculties = Array.from(
    new Set([...FACULTY_OPTIONS, ...activeRooms.map((room) => room.faculty)]),
  )

  return {
    subjects,
    faculties,
    majorsByFaculty: MAJORS_BY_FACULTY,
    allMajors: ALL_MAJORS,
  }
}

/**
 * Tìm kiếm và lọc danh sách phòng học đang hoạt động & còn chỗ.
 * TODO: Thay bằng API thật của TV-05 (ví dụ: GET /api/rooms?q=...&subject=...&faculty=...&major=...&privacy=...).
 */
export async function searchRooms(filters = {}) {
  await new Promise((resolve) => setTimeout(resolve, 160))

  const {
    keyword = '',
    subject = '',
    faculty = '',
    major = '',
    privacy = 'all',
  } = filters

  const normalizedKeyword = normalizeText(keyword)
  const allRooms = Object.values(getAllReconciledRoomsMap())

  // Nghiệp vụ BR-07 & FR-GROUP-10 & OPEN-02: chỉ hiển thị phòng Active và còn chỗ chưa giữ (ẩn phòng Full & Pending Approval)
  const visibleActiveRooms = allRooms.filter((room) => {
    const holdingCount = (room.waitlist || []).filter(
      (entry) => entry.status === WAITLIST_STATUS.HOLDING,
    ).length
    const hasOpenSlot = room.currentMembers + holdingCount < room.maxMembers
    return room.status === ROOM_STATUS.ACTIVE && hasOpenSlot
  })

  const filteredRooms = visibleActiveRooms.filter((room) => {
    if (subject && room.subject !== subject) return false
    if (faculty && room.faculty !== faculty) return false
    if (major && room.major !== major) return false
    if (privacy && privacy !== 'all' && room.privacy !== privacy) return false

    if (normalizedKeyword) {
      const searchable = normalizeText(
        `${room.name} ${room.subject} ${room.faculty} ${room.major} ${room.description} ${room.leaderName}`,
      )
      if (!searchable.includes(normalizedKeyword)) return false
    }

    return true
  })

  const hiddenFullCount = allRooms.filter(
    (room) =>
      room.status === ROOM_STATUS.FULL ||
      room.currentMembers >= room.maxMembers,
  ).length

  return {
    success: true,
    data: {
      rooms: filteredRooms,
      total: filteredRooms.length,
      totalActiveAvailable: visibleActiveRooms.length,
      hiddenFullCount,
    },
  }
}

/**
 * Tạo yêu cầu lập phòng học mới (mặc định trạng thái Pending Approval theo BR-05 / FR-GROUP-03).
 * TODO: Thay bằng API thật của TV-05 (ví dụ: POST /api/rooms).
 */
export async function createRoom(payload) {
  await new Promise((resolve) => setTimeout(resolve, 350))

  const session = getAuthSession()
  const isPrivate = payload.privacy === ROOM_PRIVACY.PRIVATE
  const trimmedJoinCode =
    isPrivate && payload.useJoinCode ? payload.joinCode.trim().toUpperCase() : ''

  const createdRoom = {
    id: `room-pending-${Date.now()}`,
    name: payload.name.trim(),
    subject: payload.subject.trim(),
    faculty: payload.faculty.trim(),
    major: payload.major.trim(),
    privacy: isPrivate ? ROOM_PRIVACY.PRIVATE : ROOM_PRIVACY.PUBLIC,
    maxMembers: Number(payload.maxMembers),
    currentMembers: 1,
    description: payload.description.trim(),
    requireApproval: isPrivate ? Boolean(payload.requireApproval) : false,
    hasJoinCode: Boolean(trimmedJoinCode),
    joinCode: trimmedJoinCode,
    purposeCommitted: Boolean(payload.purposeCommitted),
    status: ROOM_STATUS.PENDING_APPROVAL,
    leaderName: session?.user?.fullName || 'Bạn (Trưởng nhóm dự kiến)',
    createdAt: new Date().toISOString(),
  }

  savePendingCreatedRoom(createdRoom)

  return {
    success: true,
    message:
      'Yêu cầu tạo phòng học đã được ghi nhận và đang ở trạng thái Pending Approval (Chờ Admin duyệt).',
    data: createdRoom,
  }
}

/**
 * Lấy chi tiết phòng học theo ID — BAO GỒM CẢ PHÒNG ĐANG FULL (OPEN-02) và Pending Approval.
 * TODO: Thay bằng API thật của TV-05 (ví dụ: GET /api/rooms/:roomId).
 */
export async function getRoomById(roomId) {
  await new Promise((resolve) => setTimeout(resolve, 140))

  const currentUser = getCurrentStudentProfile()
  const roomsMap = getAllReconciledRoomsMap()

  let targetRoom = roomsMap[roomId]

  // Hỗ trợ mở link trực tiếp cho phòng mới tạo đang ở trạng thái Pending Approval
  if (!targetRoom) {
    const pendingRoom = getPendingCreatedRooms().find((item) => item.id === roomId)
    if (pendingRoom) {
      targetRoom = {
        ...pendingRoom,
        members: [
          {
            id: currentUser.id,
            fullName: pendingRoom.leaderName || currentUser.fullName,
            studentId: currentUser.studentId,
            role: 'Trưởng nhóm dự kiến',
            joinedAt: pendingRoom.createdAt,
          },
        ],
        waitlist: [],
        pendingJoinRequests: [],
      }
    }
  }

  if (!targetRoom) {
    return {
      success: false,
      code: 'ROOM_NOT_FOUND',
      message: 'Không tìm thấy phòng học này hoặc đường dẫn không hợp lệ.',
    }
  }

  return {
    success: true,
    data: buildRoomDetailPayload(targetRoom, roomsMap, currentUser),
  }
}

/**
 * Tham gia phòng học còn chỗ (kiểm tra giới hạn < 10 nhóm theo OPEN-04, hỗ trợ phòng Public & Private).
 * TODO: Thay bằng API thật của TV-05 (ví dụ: POST /api/rooms/:roomId/join).
 */
export async function joinRoom(roomId, options = {}) {
  await new Promise((resolve) => setTimeout(resolve, 200))

  const currentUser = getCurrentStudentProfile()
  const roomsMap = getAllReconciledRoomsMap()
  const room = roomsMap[roomId]

  if (!room) {
    return {
      success: false,
      code: 'ROOM_NOT_FOUND',
      message: 'Không tìm thấy phòng học.',
    }
  }

  if (room.status === ROOM_STATUS.PENDING_APPROVAL) {
    return {
      success: false,
      code: 'ROOM_PENDING',
      message: 'Phòng đang chờ Admin phê duyệt nên chưa thể tham gia.',
    }
  }

  if (room.members.some((member) => member.id === currentUser.id)) {
    return {
      success: false,
      code: 'ALREADY_MEMBER',
      message: 'Bạn đã là thành viên của phòng học này.',
    }
  }

  const groupLimit = computeGroupLimitState(roomsMap, currentUser)
  if (groupLimit.isAtLimit) {
    return {
      success: false,
      code: 'GROUP_LIMIT_REACHED',
      message: `Bạn đã tham gia ${groupLimit.joinedCount}/${MAX_JOINED_GROUPS} nhóm học (giới hạn < 10 nhóm — OPEN-04). Vui lòng rời bớt nhóm trước khi tham gia phòng mới.`,
    }
  }

  const holdingCount = room.waitlist.filter(
    (entry) => entry.status === WAITLIST_STATUS.HOLDING,
  ).length
  const openUnreservedSlots = Math.max(
    0,
    room.maxMembers - room.members.length - holdingCount,
  )

  if (openUnreservedSlots <= 0) {
    return {
      success: false,
      code: 'ROOM_FULL',
      message:
        'Phòng đã đủ sĩ số (hoặc suất trống đang được giữ cho hàng chờ). Bạn có thể đăng ký vào Danh sách chờ (Waitlist).',
    }
  }

  // Xử lý phòng Riêng tư (Join Code hoặc Gửi yêu cầu duyệt)
  if (room.privacy === ROOM_PRIVACY.PRIVATE) {
    const mode = options.mode || (room.hasJoinCode ? 'code' : 'request')

    if (mode === 'code' && room.hasJoinCode) {
      const providedCode = (options.joinCode || '').trim().toUpperCase()
      if (!providedCode) {
        return {
          success: false,
          code: 'JOIN_CODE_REQUIRED',
          message: 'Vui lòng nhập mã tham gia (Join Code) của phòng riêng tư.',
        }
      }
      if (providedCode !== (room.joinCode || '').toUpperCase()) {
        return {
          success: false,
          code: 'INVALID_JOIN_CODE',
          message: 'Mã tham gia không chính xác. Vui lòng kiểm tra lại với Trưởng nhóm.',
        }
      }
      // Nhập đúng Join Code -> vào phòng trực tiếp
    } else if (room.requireApproval) {
      const alreadyRequested = room.pendingJoinRequests.some(
        (req) => req.userId === currentUser.id,
      )
      if (alreadyRequested) {
        return {
          success: false,
          code: 'ALREADY_REQUESTED',
          message: 'Bạn đã gửi yêu cầu tham gia phòng này và đang chờ Trưởng nhóm duyệt.',
        }
      }

      const nextRoom = {
        ...room,
        pendingJoinRequests: [
          ...room.pendingJoinRequests,
          {
            userId: currentUser.id,
            fullName: currentUser.fullName,
            studentId: currentUser.studentId,
            note: (options.note || '').trim(),
            requestedAt: new Date().toISOString(),
          },
        ],
      }

      roomsMap[roomId] = reconcileRoomWaitlistAndStatus(nextRoom)
      saveRoomsStateMap(roomsMap)

      return {
        success: true,
        pendingApproval: true,
        message: 'Đã gửi yêu cầu tham gia thành công. Trưởng nhóm sẽ xem xét phê duyệt.',
        data: buildRoomDetailPayload(roomsMap[roomId], roomsMap, currentUser),
      }
    }
  }

  const nextRoom = {
    ...room,
    members: [
      ...room.members,
      {
        id: currentUser.id,
        fullName: currentUser.fullName,
        studentId: currentUser.studentId,
        role: 'Thành viên',
        joinedAt: new Date().toISOString(),
      },
    ],
    pendingJoinRequests: room.pendingJoinRequests.filter(
      (req) => req.userId !== currentUser.id,
    ),
    waitlist: room.waitlist.filter((entry) => entry.userId !== currentUser.id),
  }

  roomsMap[roomId] = reconcileRoomWaitlistAndStatus(nextRoom)
  saveRoomsStateMap(roomsMap)

  return {
    success: true,
    message: 'Tham gia phòng học thành công! Chào mừng bạn đến với nhóm.',
    data: buildRoomDetailPayload(roomsMap[roomId], roomsMap, currentUser),
  }
}

/**
 * Hủy yêu cầu tham gia đang chờ duyệt ở phòng riêng tư.
 * TODO: Thay bằng API thật của TV-05 (ví dụ: DELETE /api/rooms/:roomId/join-requests/me).
 */
export async function cancelJoinRequest(roomId) {
  await new Promise((resolve) => setTimeout(resolve, 150))

  const currentUser = getCurrentStudentProfile()
  const roomsMap = getAllReconciledRoomsMap()
  const room = roomsMap[roomId]

  if (!room) {
    return { success: false, message: 'Không tìm thấy phòng học.' }
  }

  const nextRoom = {
    ...room,
    pendingJoinRequests: room.pendingJoinRequests.filter(
      (req) => req.userId !== currentUser.id,
    ),
  }

  roomsMap[roomId] = reconcileRoomWaitlistAndStatus(nextRoom)
  saveRoomsStateMap(roomsMap)

  return {
    success: true,
    message: 'Đã hủy yêu cầu tham gia phòng học.',
    data: buildRoomDetailPayload(roomsMap[roomId], roomsMap, currentUser),
  }
}

/**
 * Rời khỏi phòng học hiện tại. Nếu phòng có người trong Waitlist, tự động kích hoạt giữ chỗ 24h cho vị trí #1 (OPEN-03).
 * TODO: Thay bằng API thật của TV-05 (ví dụ: DELETE /api/rooms/:roomId/leave).
 */
export async function leaveRoom(roomId) {
  await new Promise((resolve) => setTimeout(resolve, 180))

  const currentUser = getCurrentStudentProfile()
  const roomsMap = getAllReconciledRoomsMap()
  const room = roomsMap[roomId]

  if (!room) {
    return { success: false, message: 'Không tìm thấy phòng học.' }
  }

  const isMember = room.members.some((member) => member.id === currentUser.id)
  if (!isMember) {
    return {
      success: false,
      message: 'Bạn hiện không phải là thành viên của phòng này.',
    }
  }

  const nextRoom = {
    ...room,
    members: room.members.filter((member) => member.id !== currentUser.id),
  }

  roomsMap[roomId] = reconcileRoomWaitlistAndStatus(nextRoom)
  saveRoomsStateMap(roomsMap)

  return {
    success: true,
    message: 'Bạn đã rời khỏi phòng học thành công.',
    data: buildRoomDetailPayload(roomsMap[roomId], roomsMap, currentUser),
  }
}

/**
 * Đăng ký vào Danh sách chờ (Waitlist tối đa 5 người, kiểm tra giới hạn < 10 nhóm OPEN-04).
 * TODO: Thay bằng API thật của TV-05 (ví dụ: POST /api/rooms/:roomId/waitlist).
 */
export async function joinWaitlist(roomId) {
  await new Promise((resolve) => setTimeout(resolve, 180))

  const currentUser = getCurrentStudentProfile()
  const roomsMap = getAllReconciledRoomsMap()
  const room = roomsMap[roomId]

  if (!room) {
    return { success: false, message: 'Không tìm thấy phòng học.' }
  }

  if (room.members.some((member) => member.id === currentUser.id)) {
    return {
      success: false,
      code: 'ALREADY_MEMBER',
      message: 'Bạn đã là thành viên trong phòng này.',
    }
  }

  if (room.waitlist.some((entry) => entry.userId === currentUser.id)) {
    return {
      success: false,
      code: 'ALREADY_IN_WAITLIST',
      message: 'Bạn đã có tên trong danh sách chờ của phòng này.',
    }
  }

  const groupLimit = computeGroupLimitState(roomsMap, currentUser)
  if (groupLimit.isAtLimit) {
    return {
      success: false,
      code: 'GROUP_LIMIT_REACHED',
      message: `Bạn đã tham gia ${groupLimit.joinedCount}/${MAX_JOINED_GROUPS} nhóm học (giới hạn < 10 nhóm — OPEN-04), nên không thể đăng ký thêm vào Danh sách chờ.`,
    }
  }

  if (room.waitlist.length >= MAX_WAITLIST_SIZE) {
    return {
      success: false,
      code: 'WAITLIST_FULL',
      message: `Danh sách chờ đã đủ tối đa ${MAX_WAITLIST_SIZE}/${MAX_WAITLIST_SIZE} người.`,
    }
  }

  const holdingCount = room.waitlist.filter(
    (entry) => entry.status === WAITLIST_STATUS.HOLDING,
  ).length
  const openUnreservedSlots = Math.max(
    0,
    room.maxMembers - room.members.length - holdingCount,
  )

  if (openUnreservedSlots > 0 && room.status === ROOM_STATUS.ACTIVE) {
    return {
      success: false,
      code: 'ROOM_NOT_FULL',
      message: 'Phòng hiện vẫn còn chỗ trống, bạn có thể tham gia phòng trực tiếp.',
    }
  }

  const nextEntry = {
    id: `wl-${Date.now()}`,
    userId: currentUser.id,
    fullName: currentUser.fullName,
    studentId: currentUser.studentId,
    joinedAt: new Date().toISOString(),
    status: WAITLIST_STATUS.WAITING,
    holdExpiresAt: null,
  }

  const nextRoom = {
    ...room,
    waitlist: [...room.waitlist, nextEntry],
  }

  roomsMap[roomId] = reconcileRoomWaitlistAndStatus(nextRoom)
  saveRoomsStateMap(roomsMap)

  const position =
    roomsMap[roomId].waitlist.findIndex((entry) => entry.userId === currentUser.id) +
    1

  return {
    success: true,
    message: `Đăng ký Danh sách chờ thành công! Bạn đang ở vị trí #${position}/${MAX_WAITLIST_SIZE}.`,
    data: buildRoomDetailPayload(roomsMap[roomId], roomsMap, currentUser),
  }
}

/**
 * Rời khỏi Danh sách chờ (Hủy chờ).
 * TODO: Thay bằng API thật của TV-05 (ví dụ: DELETE /api/rooms/:roomId/waitlist/me).
 */
export async function leaveWaitlist(roomId) {
  await new Promise((resolve) => setTimeout(resolve, 160))

  const currentUser = getCurrentStudentProfile()
  const roomsMap = getAllReconciledRoomsMap()
  const room = roomsMap[roomId]

  if (!room) {
    return { success: false, message: 'Không tìm thấy phòng học.' }
  }

  const exists = room.waitlist.some((entry) => entry.userId === currentUser.id)
  if (!exists) {
    return {
      success: false,
      message: 'Bạn không nằm trong danh sách chờ của phòng này.',
    }
  }

  const nextRoom = {
    ...room,
    waitlist: room.waitlist.filter((entry) => entry.userId !== currentUser.id),
  }

  roomsMap[roomId] = reconcileRoomWaitlistAndStatus(nextRoom)
  saveRoomsStateMap(roomsMap)

  return {
    success: true,
    message: 'Đã hủy đăng ký khỏi Danh sách chờ.',
    data: buildRoomDetailPayload(roomsMap[roomId], roomsMap, currentUser),
  }
}

/**
 * Xác nhận vào phòng trong thời hạn giữ chỗ 24 giờ (OPEN-03).
 * TODO: Thay bằng API thật của TV-05 (ví dụ: POST /api/rooms/:roomId/waitlist/confirm).
 */
export async function confirmWaitlistSlot(roomId) {
  await new Promise((resolve) => setTimeout(resolve, 200))

  const currentUser = getCurrentStudentProfile()
  const roomsMap = getAllReconciledRoomsMap()
  const room = roomsMap[roomId]

  if (!room) {
    return { success: false, message: 'Không tìm thấy phòng học.' }
  }

  const entry = room.waitlist.find((item) => item.userId === currentUser.id)
  if (!entry || entry.status !== WAITLIST_STATUS.HOLDING) {
    return {
      success: false,
      code: 'HOLD_NOT_ACTIVE',
      message:
        'Suất giữ chỗ 24 giờ của bạn chưa được kích hoạt hoặc đã hết hạn.',
    }
  }

  const groupLimit = computeGroupLimitState(roomsMap, currentUser)
  if (groupLimit.isAtLimit) {
    return {
      success: false,
      code: 'GROUP_LIMIT_REACHED',
      message: `Bạn đã đạt giới hạn ${groupLimit.joinedCount}/${MAX_JOINED_GROUPS} nhóm (OPEN-04). Vui lòng rời ít nhất 1 nhóm trước khi xác nhận vào phòng.`,
    }
  }

  const nextRoom = {
    ...room,
    members: [
      ...room.members,
      {
        id: currentUser.id,
        fullName: currentUser.fullName,
        studentId: currentUser.studentId,
        role: 'Thành viên',
        joinedAt: new Date().toISOString(),
      },
    ],
    waitlist: room.waitlist.filter((item) => item.userId !== currentUser.id),
  }

  roomsMap[roomId] = reconcileRoomWaitlistAndStatus(nextRoom)
  saveRoomsStateMap(roomsMap)

  return {
    success: true,
    message:
      'Xác nhận suất giữ chỗ thành công! Bạn đã chính thức trở thành thành viên của phòng.',
    data: buildRoomDetailPayload(roomsMap[roomId], roomsMap, currentUser),
  }
}

/**
 * Từ chối suất giữ chỗ 24 giờ và nhường suất cho người tiếp theo trong hàng chờ (OPEN-03).
 * TODO: Thay bằng API thật của TV-05 (ví dụ: POST /api/rooms/:roomId/waitlist/decline).
 */
export async function declineWaitlistSlot(roomId) {
  await new Promise((resolve) => setTimeout(resolve, 180))

  const currentUser = getCurrentStudentProfile()
  const roomsMap = getAllReconciledRoomsMap()
  const room = roomsMap[roomId]

  if (!room) {
    return { success: false, message: 'Không tìm thấy phòng học.' }
  }

  const entry = room.waitlist.find((item) => item.userId === currentUser.id)
  if (!entry || entry.status !== WAITLIST_STATUS.HOLDING) {
    return {
      success: false,
      message: 'Bạn hiện không có suất giữ chỗ 24 giờ để từ chối.',
    }
  }

  const nextRoom = {
    ...room,
    waitlist: room.waitlist.filter((item) => item.userId !== currentUser.id),
  }

  roomsMap[roomId] = reconcileRoomWaitlistAndStatus(nextRoom)
  saveRoomsStateMap(roomsMap)

  const nextHolder = roomsMap[roomId].waitlist.find(
    (item) => item.status === WAITLIST_STATUS.HOLDING,
  )

  return {
    success: true,
    message: nextHolder
      ? `Bạn đã từ chối suất giữ chỗ. Hệ thống đã tự động chuyển suất giữ chỗ 24h cho ${nextHolder.fullName}.`
      : 'Bạn đã từ chối suất giữ chỗ. Phòng hiện đã mở lại 1 chỗ trống.',
    data: buildRoomDetailPayload(roomsMap[roomId], roomsMap, currentUser),
  }
}

/**
 * Mô phỏng 1 thành viên trong phòng rời đi để kích hoạt cơ chế giữ chỗ 24h cho vị trí #1 trong Waitlist (OPEN-03).
 * TODO: Chỉ dùng ở chế độ mock để kiểm thử luồng OPEN-03 trên Frontend trước khi có sự kiện thật từ Backend TV-05.
 */
export async function simulateMemberLeave(roomId, options = {}) {
  await new Promise((resolve) => setTimeout(resolve, 180))

  const currentUser = getCurrentStudentProfile()
  const roomsMap = getAllReconciledRoomsMap()
  const room = roomsMap[roomId]

  if (!room) {
    return { success: false, message: 'Không tìm thấy phòng học.' }
  }

  let nextMembers = [...room.members]
  let departedName = ''

  if (!options.promoteCurrentUser) {
    // Chọn 1 thành viên mẫu (không phải Trưởng nhóm và không phải người dùng hiện tại) để rời phòng
    const removableIndex = [...room.members]
      .reverse()
      .findIndex(
        (member) =>
          member.role !== 'Trưởng nhóm' && member.id !== currentUser.id,
      )

    if (removableIndex !== -1) {
      const actualIndex = room.members.length - 1 - removableIndex
      departedName = nextMembers[actualIndex].fullName
      nextMembers.splice(actualIndex, 1)
    }
  }

  let nextWaitlist = [...room.waitlist]

  // Tùy chọn kiểm thử nhanh: đưa người dùng hiện tại lên vị trí #1 và kích hoạt giữ chỗ 24h ngay
  // (giữ nguyên các sinh viên mẫu phía sau để reviewer test luôn luồng "Từ chối suất -> nhường người kế tiếp")
  if (options.promoteCurrentUser) {
    const userIndex = nextWaitlist.findIndex(
      (entry) => entry.userId === currentUser.id,
    )
    if (userIndex === -1) {
      return {
        success: false,
        message: 'Hãy đăng ký vào Danh sách chờ trước khi mô phỏng tới lượt giữ chỗ 24h.',
      }
    }

    const userEntry = {
      ...nextWaitlist[userIndex],
      status: WAITLIST_STATUS.WAITING,
      holdExpiresAt: null,
    }
    const otherEntries = nextWaitlist
      .filter((entry) => entry.userId !== currentUser.id)
      .map((entry) => ({
        ...entry,
        status: WAITLIST_STATUS.WAITING,
        holdExpiresAt: null,
      }))

    nextWaitlist = [userEntry, ...otherEntries]

    // Đảm bảo phòng còn đúng 1 chỗ trống (9/10) để suất giữ chỗ 24h chỉ cấp cho vị trí #1 (người dùng)
    while (nextMembers.length >= room.maxMembers && nextMembers.length > 1) {
      const fallbackIndex = [...nextMembers]
        .reverse()
        .findIndex(
          (member) =>
            member.role !== 'Trưởng nhóm' && member.id !== currentUser.id,
        )
      if (fallbackIndex === -1) break
      const realIndex = nextMembers.length - 1 - fallbackIndex
      departedName = departedName || nextMembers[realIndex].fullName
      nextMembers.splice(realIndex, 1)
    }
  } else if (!departedName) {
    return {
      success: false,
      message: 'Không còn thành viên mẫu nào để mô phỏng rời phòng.',
    }
  }

  const nextRoom = {
    ...room,
    members: nextMembers,
    waitlist: nextWaitlist,
  }

  roomsMap[roomId] = reconcileRoomWaitlistAndStatus(nextRoom)
  saveRoomsStateMap(roomsMap)

  const newHolders = roomsMap[roomId].waitlist.filter(
    (entry) => entry.status === WAITLIST_STATUS.HOLDING,
  )
  const isUserHolding = newHolders.some(
    (entry) => entry.userId === currentUser.id,
  )

  let message = departedName
    ? `Mô phỏng: ${departedName} vừa rời phòng.`
    : 'Đã cập nhật trạng thái hàng chờ.'

  if (isUserHolding) {
    message += ' Đã tới lượt bạn — suất giữ chỗ 24:00:00 đã được kích hoạt!'
  } else if (newHolders.length > 0) {
    message += ` Suất giữ chỗ 24h đã được cấp cho #1 (${newHolders[0].fullName}).`
  } else {
    message += ' Phòng hiện đã có chỗ trống.'
  }

  return {
    success: true,
    message,
    data: buildRoomDetailPayload(roomsMap[roomId], roomsMap, currentUser),
  }
}

/**
 * Công tắc mock kiểm thử giới hạn < 10 nhóm (OPEN-04).
 * TODO: Chỉ dùng ở chế độ mock để kiểm thử OPEN-04 trên Frontend.
 */
export async function setMockGroupLimitReached(roomId, reached) {
  writeMockUserPrefs({ simulateGroupLimitReached: Boolean(reached) })
  return getRoomById(roomId)
}

/**
 * Mô phỏng điền đầy Danh sách chờ 5/5 để kiểm thử trạng thái tự động khóa nút đăng ký Waitlist.
 * TODO: Chỉ dùng ở chế độ mock để kiểm thử giới hạn tối đa 5 người chờ.
 */
export async function simulateFillWaitlist(roomId) {
  await new Promise((resolve) => setTimeout(resolve, 140))

  const currentUser = getCurrentStudentProfile()
  const roomsMap = getAllReconciledRoomsMap()
  const room = roomsMap[roomId]

  if (!room) {
    return { success: false, message: 'Không tìm thấy phòng học.' }
  }

  const existingIds = new Set(room.waitlist.map((entry) => entry.userId))
  const nextWaitlist = [...room.waitlist]

  for (const mockCandidate of EXTRA_WAITLIST_MOCK_POOL) {
    if (nextWaitlist.length >= MAX_WAITLIST_SIZE) break
    if (existingIds.has(mockCandidate.userId)) continue
    nextWaitlist.push({
      id: `wl-fill-${mockCandidate.userId}-${Date.now()}`,
      userId: mockCandidate.userId,
      fullName: mockCandidate.fullName,
      studentId: mockCandidate.studentId,
      joinedAt: new Date().toISOString(),
      status: WAITLIST_STATUS.WAITING,
      holdExpiresAt: null,
    })
    existingIds.add(mockCandidate.userId)
  }

  roomsMap[roomId] = reconcileRoomWaitlistAndStatus({
    ...room,
    waitlist: nextWaitlist,
  })
  saveRoomsStateMap(roomsMap)

  return {
    success: true,
    message: `Đã điền đầy Danh sách chờ (${roomsMap[roomId].waitlist.length}/${MAX_WAITLIST_SIZE}) để kiểm thử trạng thái khóa nút đăng ký.`,
    data: buildRoomDetailPayload(roomsMap[roomId], roomsMap, currentUser),
  }
}

/**
 * Đặt lại dữ liệu mock của 1 phòng về trạng thái ban đầu để thuận tiện kiểm thử lại từ đầu.
 * TODO: Chỉ dùng ở chế độ mock.
 */
export async function resetMockRoomState(roomId) {
  await new Promise((resolve) => setTimeout(resolve, 140))

  const seedIndex = MOCK_ROOMS.findIndex((item) => item.id === roomId)
  if (seedIndex === -1) {
    return { success: false, message: 'Không thể đặt lại phòng này.' }
  }

  const roomsMap = loadRoomsStateMap()
  roomsMap[roomId] = createSeedRoomState(MOCK_ROOMS[seedIndex], seedIndex)
  saveRoomsStateMap(roomsMap)
  writeMockUserPrefs({ simulateGroupLimitReached: false })

  const currentUser = getCurrentStudentProfile()
  return {
    success: true,
    message: 'Đã đặt lại dữ liệu mẫu của phòng về trạng thái ban đầu.',
    data: buildRoomDetailPayload(roomsMap[roomId], roomsMap, currentUser),
  }
}
