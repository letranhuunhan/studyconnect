// Tầng dữ liệu mẫu và giả lập localStorage cho phòng học — CHỈ dùng khi VITE_USE_MOCK_API === 'true'

const CREATED_ROOMS_STORAGE_KEY = 'studyconnect_created_rooms'
const ROOMS_STATE_STORAGE_KEY = 'studyconnect_rooms_state_v1'
const MOCK_USER_PREFS_STORAGE_KEY = 'studyconnect_mock_user_prefs_v1'

const MAX_WAITLIST_SIZE = 5
const WAITLIST_HOLD_DURATION_MS = 24 * 60 * 60 * 1000
const MAX_JOINED_GROUPS = 10
const BASE_EXTERNAL_JOINED_GROUPS = 3

export const FULL_DEMO_ROOM_ID = 'room-010'

const MOCK_ROOM_STATUS = {
  ACTIVE: 'Active',
  FULL: 'Full',
  PENDING_APPROVAL: 'Pending Approval',
  LOCKED: 'Locked',
  ARCHIVED: 'Archived',
  REJECTED: 'Rejected',
}

const MOCK_ROOM_PRIVACY = {
  PUBLIC: 'Public',
  PRIVATE: 'Private',
}

const MOCK_WAITLIST_STATUS = {
  WAITING: 'waiting',
  HOLDING: 'holding',
}

const GROUP_ROLE_LABELS = {
  Leader: 'Trưởng nhóm',
  ViceLeader: 'Phó nhóm',
  Member: 'Thành viên',
}

const SAMPLE_STUDENT_POOL = [
  { fullName: 'Nguyễn Minh Khôi' },
  { fullName: 'Trần Thị Mai Anh' },
  { fullName: 'Lê Hoàng Phúc' },
  { fullName: 'Phạm Gia Bảo' },
  { fullName: 'Võ Thị Thu Trang' },
  { fullName: 'Đặng Quốc Hưng' },
  { fullName: 'Bùi Ngọc Diệp' },
  { fullName: 'Huỳnh Tấn Đạt' },
  { fullName: 'Ngô Minh Thư' },
  { fullName: 'Dương Quang Vinh' },
  { fullName: 'Lý Thảo Nguyên' },
  { fullName: 'Tạ Hoàng Long' },
  { fullName: 'Phan Thanh Thảo' },
  { fullName: 'Vũ Đức Anh' },
  { fullName: 'Hồ Khánh Vân' },
]

const EXTRA_WAITLIST_MOCK_POOL = [
  { userId: 'wl-mock-1', fullName: 'Đỗ Minh Quân' },
  { userId: 'wl-mock-2', fullName: 'Phạm Thị Ngọc Ánh' },
  { userId: 'wl-mock-3', fullName: 'Nguyễn Hữu Tín' },
  { userId: 'wl-mock-4', fullName: 'Trần Khánh Huyền' },
  { userId: 'wl-mock-5', fullName: 'Lê Quốc Khánh' },
]

/**
 * Dữ liệu mẫu chỉ dùng khi VITE_USE_MOCK_API === 'true'.
 * Nghiệp vụ (BR-07 / FR-GROUP-10 / OPEN-02 / OPEN-03):
 * - Phòng Full được ẩn khỏi kết quả tìm kiếm chung, nhưng vẫn mở được qua link trực tiếp /rooms/:roomId (OPEN-03)
 *   để đăng ký Danh sách chờ tối đa 5 người & giữ chỗ 24h (OPEN-02).
 * - Phòng mới tạo ở trạng thái Pending Approval cho đến khi Admin duyệt.
 */
export const MOCK_ROOMS = [
  {
    id: 'room-001',
    name: 'Ôn thi Cấu trúc Dữ liệu & Giải thuật — HK1',
    subject: 'Cấu trúc Dữ liệu & Giải thuật',
    faculty: 'Công nghệ Thông tin',
    major: 'Khoa học Máy tính',
    privacy: MOCK_ROOM_PRIVACY.PUBLIC,
    currentMembers: 7,
    maxMembers: 12,
    description:
      'Luyện giải bài tập cây nhị phân, đồ thị, quy hoạch động và chữa đề thi cuối kỳ các năm trước vào tối thứ 3 & thứ 5.',
    status: MOCK_ROOM_STATUS.ACTIVE,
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
    privacy: MOCK_ROOM_PRIVACY.PRIVATE,
    currentMembers: 4,
    maxMembers: 8,
    description:
      'Cùng phân tích SRS, thiết kế kiến trúc hệ thống, review Pull Request và thực hành quy trình Agile/Scrum cho đồ án môn học.',
    status: MOCK_ROOM_STATUS.ACTIVE,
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
    privacy: MOCK_ROOM_PRIVACY.PUBLIC,
    currentMembers: 11,
    maxMembers: 20,
    description:
      'Chuẩn hóa ERD, luyện viết truy vấn SQL nâng cao trên PostgreSQL, đánh chỉ mục và phân tích kế hoạch thực thi truy vấn.',
    status: MOCK_ROOM_STATUS.ACTIVE,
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
    privacy: MOCK_ROOM_PRIVACY.PRIVATE,
    currentMembers: 6,
    maxMembers: 10,
    description:
      'Đọc bài báo nhập môn, triển khai thuật toán hồi quy, phân lớp và mạng CNN bằng PyTorch theo lộ trình 8 tuần.',
    status: MOCK_ROOM_STATUS.ACTIVE,
    requireApproval: true,
    hasJoinCode: true,
    joinCode: 'ML2026',
    leaderName: 'Phạm Quốc Bảo',
    createdAt: '2026-12-01T14:20:00.000Z',
  },
  {
    id: 'room-005',
    name: 'Giải bài tập Xác suất Thống kê ứng dụng',
    subject: 'Xác suất Thống kê',
    faculty: 'Toán - Tin học',
    major: 'Khoa học Dữ liệu',
    privacy: MOCK_ROOM_PRIVACY.PUBLIC,
    currentMembers: 14,
    maxMembers: 25,
    description:
      'Hệ thống lại phân phối xác suất, ước lượng tham số, kiểm định giả thuyết và thực hành phân tích dữ liệu với R/Python.',
    status: MOCK_ROOM_STATUS.ACTIVE,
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
    privacy: MOCK_ROOM_PRIVACY.PUBLIC,
    currentMembers: 9,
    maxMembers: 18,
    description:
      'Tập trung giải tích hàm nhiều biến, tích phân bội, tích phân đường/mặt và tổng hợp bộ đề ôn giữa kỳ cho sinh viên năm nhất, năm hai.',
    status: MOCK_ROOM_STATUS.ACTIVE,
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
    privacy: MOCK_ROOM_PRIVACY.PRIVATE,
    currentMembers: 5,
    maxMembers: 12,
    description:
      'Trao đổi bài lab Verilog/SystemVerilog, mô phỏng dạng sóng trên ModelSim và chuẩn bị đồ án thiết kế vi mạch số.',
    status: MOCK_ROOM_STATUS.ACTIVE,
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
    privacy: MOCK_ROOM_PRIVACY.PUBLIC,
    currentMembers: 6,
    maxMembers: 15,
    description:
      'Ôn lý thuyết điện từ học, quang học, hướng dẫn xử lý sai số báo cáo thí nghiệm và giải bài tập chương trước mỗi buổi học.',
    status: MOCK_ROOM_STATUS.ACTIVE,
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
    privacy: MOCK_ROOM_PRIVACY.PUBLIC,
    currentMembers: 8,
    maxMembers: 16,
    description:
      'Tổng hợp sơ đồ phản ứng hữu cơ, phân tích phổ IR/NMR và chuẩn bị bài thuyết trình seminar chuyên đề cuối kỳ.',
    status: MOCK_ROOM_STATUS.ACTIVE,
    requireApproval: false,
    hasJoinCode: false,
    joinCode: '',
    leaderName: 'Ngô Khánh Linh',
    createdAt: '2026-12-06T16:00:00.000Z',
  },
  {
    // Phòng mẫu ở trạng thái Full (10/10) kèm 2 người chờ sẵn trong Waitlist để kiểm thử OPEN-02 & OPEN-03 ở chế độ Mock
    id: FULL_DEMO_ROOM_ID,
    name: 'Luyện đề Mạng máy tính & Bảo mật Hệ thống',
    subject: 'Mạng máy tính',
    faculty: 'Công nghệ Thông tin',
    major: 'An toàn Thông tin',
    privacy: MOCK_ROOM_PRIVACY.PUBLIC,
    currentMembers: 10,
    maxMembers: 10,
    description:
      'Phân tích gói tin Wireshark, cấu hình định tuyến, thực hành bảo mật tầng mạng và ôn tập đề thi TCP/IP (phòng đã đủ sĩ số 10/10 — mở qua link trực tiếp để đăng ký Waitlist).',
    status: MOCK_ROOM_STATUS.FULL,
    requireApproval: false,
    hasJoinCode: false,
    joinCode: '',
    leaderName: 'Trương Đức Mạnh',
    createdAt: '2026-12-06T18:00:00.000Z',
  },
]

function formatRoleLabel(role) {
  return GROUP_ROLE_LABELS[role] || role || 'Thành viên'
}

function normalizeText(value) {
  return (value || '')
    .toString()
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function buildInitialMembersForRoom(room, roomIndex) {
  const createdTime = new Date(
    room.createdAt || '2026-12-01T08:00:00.000Z',
  ).getTime()
  const members = [
    {
      id: `${room.id}-leader`,
      userId: `${room.id}-leader`,
      fullName: room.leaderName || 'Trưởng nhóm',
      groupRole: 'Leader',
      role: 'Trưởng nhóm',
      departmentName: room.faculty,
      major: room.major,
      joinedAt: new Date(createdTime).toISOString(),
    },
  ]

  const targetCount = Math.max(1, Number(room.currentMembers) || 1)
  for (let i = 1; i < targetCount; i += 1) {
    const sample =
      SAMPLE_STUDENT_POOL[(roomIndex * 3 + i - 1) % SAMPLE_STUDENT_POOL.length]
    const rawRole = i === 1 ? 'ViceLeader' : 'Member'
    members.push({
      id: `${room.id}-member-${i}`,
      userId: `${room.id}-member-${i}`,
      fullName: sample.fullName,
      groupRole: rawRole,
      role: formatRoleLabel(rawRole),
      departmentName: room.faculty,
      major: room.major,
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
      joinedAt: new Date(baseTime).toISOString(),
      status: MOCK_WAITLIST_STATUS.WAITING,
      isInvited: false,
      holdExpiresAt: null,
    },
    {
      id: 'wl-seed-2',
      userId: EXTRA_WAITLIST_MOCK_POOL[1].userId,
      fullName: EXTRA_WAITLIST_MOCK_POOL[1].fullName,
      joinedAt: new Date(baseTime + 45 * 60 * 1000).toISOString(),
      status: MOCK_WAITLIST_STATUS.WAITING,
      isInvited: false,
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
    window.localStorage.setItem(
      MOCK_USER_PREFS_STORAGE_KEY,
      JSON.stringify(prefs),
    )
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
      window.localStorage.setItem(
        ROOMS_STATE_STORAGE_KEY,
        JSON.stringify(seedMap),
      )
      return seedMap
    }

    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') {
      return seedMap
    }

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
    window.localStorage.setItem(
      ROOMS_STATE_STORAGE_KEY,
      JSON.stringify(stateMap),
    )
  } catch {
    // Bỏ qua nếu localStorage bị giới hạn quyền ghi
  }
}

function promoteNextWaitlistEntries(room, nowMs) {
  const waitlist = Array.isArray(room.waitlist) ? [...room.waitlist] : []
  const memberCount = Array.isArray(room.members)
    ? room.members.length
    : room.currentMembers

  let activeHoldingCount = waitlist.filter(
    (entry) =>
      entry.status === MOCK_WAITLIST_STATUS.HOLDING &&
      entry.holdExpiresAt &&
      new Date(entry.holdExpiresAt).getTime() > nowMs,
  ).length

  let availableForHold = Math.max(
    0,
    room.maxMembers - memberCount - activeHoldingCount,
  )

  if (availableForHold > 0) {
    for (let i = 0; i < waitlist.length && availableForHold > 0; i += 1) {
      if (waitlist[i].status === MOCK_WAITLIST_STATUS.WAITING) {
        waitlist[i] = {
          ...waitlist[i],
          status: MOCK_WAITLIST_STATUS.HOLDING,
          isInvited: true,
          holdExpiresAt: new Date(
            nowMs + WAITLIST_HOLD_DURATION_MS,
          ).toISOString(),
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

  // Loại bỏ các suất giữ chỗ đã hết hạn 24h (OPEN-02)
  waitlist = waitlist.filter((entry) => {
    if (entry.status !== MOCK_WAITLIST_STATUS.HOLDING) return true
    if (!entry.holdExpiresAt) return false
    return new Date(entry.holdExpiresAt).getTime() > nowMs
  })

  // Nếu phòng còn chỗ trống và vẫn có người chờ, tự động cấp suất giữ chỗ 24h cho vị trí #1 (OPEN-02)
  waitlist = promoteNextWaitlistEntries({ ...room, members, waitlist }, nowMs)

  const holdingCount = waitlist.filter(
    (entry) => entry.status === MOCK_WAITLIST_STATUS.HOLDING,
  ).length
  const effectiveOccupied = members.length + holdingCount

  let nextStatus = room.status
  if (
    room.status === MOCK_ROOM_STATUS.ACTIVE ||
    room.status === MOCK_ROOM_STATUS.FULL
  ) {
    nextStatus =
      effectiveOccupied >= room.maxMembers
        ? MOCK_ROOM_STATUS.FULL
        : MOCK_ROOM_STATUS.ACTIVE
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

function computeMockGroupLimitState(roomsMap, currentUser) {
  if (!currentUser) {
    return null
  }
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

function buildMockRoomDetailPayload(room, roomsMap, currentUser) {
  const members = Array.isArray(room.members) ? room.members : []
  const waitlist = Array.isArray(room.waitlist) ? room.waitlist : []
  const pendingJoinRequests = Array.isArray(room.pendingJoinRequests)
    ? room.pendingJoinRequests
    : []

  const isAuthenticated = Boolean(currentUser)
  const myMember = currentUser
    ? members.find((member) => member.id === currentUser.id) || null
    : null
  const isMember = Boolean(myMember)
  const isAdmin =
    currentUser?.role === 'SchoolAdmin' ||
    currentUser?.role === 'DepartmentAdmin'
  const pendingRequest = currentUser
    ? pendingJoinRequests.find((req) => req.userId === currentUser.id) || null
    : null
  const waitlistIndex = currentUser
    ? waitlist.findIndex((entry) => entry.userId === currentUser.id)
    : -1
  const myWaitlistEntry = waitlistIndex >= 0 ? waitlist[waitlistIndex] : null

  const holdingCount = waitlist.filter(
    (entry) => entry.status === MOCK_WAITLIST_STATUS.HOLDING,
  ).length
  const openUnreservedSlots = Math.max(
    0,
    room.maxMembers - members.length - holdingCount,
  )
  const isEffectivelyFull =
    room.status === MOCK_ROOM_STATUS.FULL || openUnreservedSlots === 0

  // Phân quyền xem danh sách thành viên & Waitlist khớp Backend (NFR-SEC-04)
  const canViewMembers = isMember || isAdmin
  const canViewWaitlistEntries = isMember || waitlistIndex >= 0

  // Không trả joinCode ra UI để tránh lộ mã mời phòng Private
  const safeRoom = { ...room }
  delete safeRoom.joinCode

  const sanitizedMembers = canViewMembers
    ? members.map((member) => ({
        id: member.id,
        userId: member.userId || member.id,
        fullName: member.fullName,
        avatarUrl: member.avatarUrl || null,
        groupRole: member.groupRole || 'Member',
        role: member.role || formatRoleLabel(member.groupRole),
        departmentName: member.departmentName || room.faculty || null,
        major: member.major || room.major || null,
        joinedAt: member.joinedAt || null,
      }))
    : []

  const sanitizedWaitlist = canViewWaitlistEntries
    ? waitlist.map((entry, idx) => ({
        id: entry.id,
        requestId: entry.id,
        userId: entry.userId,
        fullName: entry.fullName,
        waitlistPosition: idx + 1,
        status: entry.status,
        isInvited: entry.status === MOCK_WAITLIST_STATUS.HOLDING,
        holdExpiresAt: entry.holdExpiresAt || null,
        joinedAt: entry.joinedAt || null,
      }))
    : []

  return {
    room: {
      ...safeRoom,
      members: sanitizedMembers,
      currentMembers: members.length,
      holdingSlotsCount: holdingCount,
      openUnreservedSlots,
      isEffectivelyFull,
    },
    currentUser,
    isAuthenticated,
    membersAccess: {
      canViewMembers,
      accessNotice: canViewMembers
        ? ''
        : isAuthenticated
          ? 'Chỉ thành viên đang hoạt động của phòng mới có quyền xem danh sách thành viên chi tiết.'
          : 'Đăng nhập và tham gia phòng để xem danh sách thành viên chi tiết.',
    },
    membership: {
      isMember,
      groupRole: myMember?.groupRole || null,
      hasPendingRequest: Boolean(pendingRequest),
      pendingRequest,
    },
    waitlistInfo: {
      entries: sanitizedWaitlist,
      canViewEntries: canViewWaitlistEntries,
      accessNotice: canViewWaitlistEntries
        ? ''
        : 'Chi tiết thứ tự hàng chờ chỉ hiển thị cho thành viên phòng hoặc sinh viên đang trong danh sách chờ.',
      count: waitlist.length,
      maxSize: MAX_WAITLIST_SIZE,
      isFull: waitlist.length >= MAX_WAITLIST_SIZE,
      isUserInWaitlist: waitlistIndex >= 0,
      userPosition: waitlistIndex >= 0 ? waitlistIndex + 1 : null,
      userEntry: myWaitlistEntry
        ? {
            id: myWaitlistEntry.id,
            userId: myWaitlistEntry.userId,
            fullName: myWaitlistEntry.fullName,
            status: myWaitlistEntry.status,
            holdExpiresAt: myWaitlistEntry.holdExpiresAt || null,
          }
        : null,
      isUserHoldingSlot:
        myWaitlistEntry?.status === MOCK_WAITLIST_STATUS.HOLDING,
      holdExpiresAt: myWaitlistEntry?.holdExpiresAt || null,
    },
    groupLimit: computeMockGroupLimitState(roomsMap, currentUser),
  }
}

export function mockGetPendingCreatedRooms() {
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
    const existing = mockGetPendingCreatedRooms()
    const next = [room, ...existing]
    window.localStorage.setItem(CREATED_ROOMS_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Bỏ qua nếu localStorage bị giới hạn quyền ghi
  }
}

export function mockGetDepartments(facultyOptions) {
  return facultyOptions.map((name, index) => ({
    departmentId: name,
    code: `DEPT-${index + 1}`,
    name,
  }))
}

export function mockGetAvailableFilterOptions({
  faculties: defaultFaculties,
  majorsByFaculty,
  allMajors,
}) {
  const roomsMap = getAllReconciledRoomsMap()
  const activeRooms = Object.values(roomsMap).filter(
    (room) =>
      room.status === MOCK_ROOM_STATUS.ACTIVE &&
      room.currentMembers < room.maxMembers,
  )

  const subjects = Array.from(
    new Set(activeRooms.map((room) => room.subject)),
  ).sort((a, b) => a.localeCompare(b, 'vi'))

  const faculties = Array.from(
    new Set([...defaultFaculties, ...activeRooms.map((room) => room.faculty)]),
  )

  return {
    subjects,
    faculties,
    majorsByFaculty,
    allMajors,
  }
}

export async function mockSearchRooms(filters = {}) {
  const {
    keyword = '',
    subject = '',
    faculty = '',
    major = '',
    privacy = 'all',
  } = filters

  await new Promise((resolve) => setTimeout(resolve, 160))

  const normalizedKeyword = normalizeText(keyword)
  const allRooms = Object.values(getAllReconciledRoomsMap())

  // BR-07 / FR-GROUP-10 / OPEN-03: chỉ hiển thị phòng Active và còn chỗ chưa giữ (ẩn phòng Full & Pending Approval)
  const visibleActiveRooms = allRooms.filter((room) => {
    const holdingCount = (room.waitlist || []).filter(
      (entry) => entry.status === MOCK_WAITLIST_STATUS.HOLDING,
    ).length
    const hasOpenSlot = room.currentMembers + holdingCount < room.maxMembers
    return room.status === MOCK_ROOM_STATUS.ACTIVE && hasOpenSlot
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
      room.status === MOCK_ROOM_STATUS.FULL ||
      room.currentMembers >= room.maxMembers,
  ).length

  return {
    success: true,
    data: {
      rooms: filteredRooms.map((item) => {
        const clean = { ...item }
        delete clean.joinCode
        return clean
      }),
      total: filteredRooms.length,
      totalActiveAvailable: visibleActiveRooms.length,
      hiddenFullCount,
    },
  }
}

export async function mockCreateRoom(payload, currentUser) {
  const isPrivate = payload.privacy === MOCK_ROOM_PRIVACY.PRIVATE
  const trimmedInviteCode = isPrivate
    ? (payload.inviteCode ?? payload.joinCode ?? '').trim()
    : ''

  await new Promise((resolve) => setTimeout(resolve, 350))

  const createdRoom = {
    id: `room-pending-${Date.now()}`,
    name: payload.name.trim(),
    subject: payload.subject.trim(),
    faculty: payload.faculty.trim(),
    major: payload.major.trim(),
    privacy: isPrivate ? MOCK_ROOM_PRIVACY.PRIVATE : MOCK_ROOM_PRIVACY.PUBLIC,
    maxMembers: Number(payload.maxMembers),
    currentMembers: 1,
    description: payload.description.trim(),
    requireApproval: isPrivate ? Boolean(payload.requireApproval) : false,
    hasJoinCode: Boolean(trimmedInviteCode),
    joinCode: trimmedInviteCode.toUpperCase(),
    purposeCommitted: Boolean(payload.purposeCommitted),
    status: MOCK_ROOM_STATUS.PENDING_APPROVAL,
    leaderName: currentUser.fullName,
    createdAt: new Date().toISOString(),
  }

  savePendingCreatedRoom(createdRoom)

  return {
    success: true,
    message:
      'Yêu cầu tạo phòng học đã được ghi nhận và đang ở trạng thái Pending Approval (Chờ Admin duyệt).',
    data: {
      ...createdRoom,
      joinCode: undefined,
    },
  }
}

export async function mockGetRoomById(roomId, currentUser) {
  await new Promise((resolve) => setTimeout(resolve, 140))

  const roomsMap = getAllReconciledRoomsMap()
  let targetRoom = roomsMap[roomId]

  if (!targetRoom) {
    const pendingRoom = mockGetPendingCreatedRooms().find(
      (item) => item.id === roomId,
    )
    if (pendingRoom) {
      targetRoom = {
        ...pendingRoom,
        members: currentUser
          ? [
              {
                id: currentUser.id,
                userId: currentUser.id,
                fullName: pendingRoom.leaderName || currentUser.fullName,
                groupRole: 'Leader',
                role: 'Trưởng nhóm dự kiến',
                departmentName: pendingRoom.faculty,
                major: pendingRoom.major,
                joinedAt: pendingRoom.createdAt,
              },
            ]
          : [],
        waitlist: [],
        pendingJoinRequests: [],
      }
    }
  }

  if (!targetRoom) {
    return {
      success: false,
      status: 404,
      code: 'GROUP_NOT_FOUND',
      message: 'Không tìm thấy phòng học này hoặc đường dẫn không hợp lệ.',
    }
  }

  return {
    success: true,
    data: buildMockRoomDetailPayload(targetRoom, roomsMap, currentUser),
  }
}

export async function mockJoinRoom(roomId, options = {}, currentUser) {
  const providedInviteCode = (
    options.inviteCode ??
    options.joinCode ??
    ''
  ).trim()

  await new Promise((resolve) => setTimeout(resolve, 200))

  const roomsMap = getAllReconciledRoomsMap()
  const room = roomsMap[roomId]

  if (!room) {
    return {
      success: false,
      status: 404,
      code: 'GROUP_NOT_FOUND',
      message: 'Không tìm thấy phòng học.',
    }
  }

  if (
    room.status !== MOCK_ROOM_STATUS.ACTIVE &&
    room.status !== MOCK_ROOM_STATUS.FULL
  ) {
    return {
      success: false,
      status: 409,
      code: 'GROUP_NOT_JOINABLE',
      message: 'Phòng học hiện không ở trạng thái cho phép tham gia.',
    }
  }

  if (room.members.some((member) => member.id === currentUser.id)) {
    return {
      success: false,
      status: 409,
      code: 'ALREADY_MEMBER',
      message: 'Bạn đã là thành viên của phòng học này.',
      data: buildMockRoomDetailPayload(room, roomsMap, currentUser),
    }
  }

  const groupLimit = computeMockGroupLimitState(roomsMap, currentUser)
  if (groupLimit?.isAtLimit) {
    return {
      success: false,
      status: 409,
      code: 'MAX_GROUPS_REACHED',
      message: `Bạn đã tham gia ${groupLimit.joinedCount}/${MAX_JOINED_GROUPS} nhóm học (giới hạn < 10 nhóm — BR-03 / AC-03). Vui lòng rời bớt nhóm trước khi tham gia phòng mới.`,
    }
  }

  const holdingCount = room.waitlist.filter(
    (entry) => entry.status === MOCK_WAITLIST_STATUS.HOLDING,
  ).length
  const openUnreservedSlots = Math.max(
    0,
    room.maxMembers - room.members.length - holdingCount,
  )

  if (openUnreservedSlots <= 0) {
    return {
      success: false,
      status: 409,
      code: 'GROUP_FULL_USE_WAITLIST',
      forceWaitlistMode: true,
      message:
        'Phòng đã đủ sĩ số (hoặc suất trống đang được giữ cho hàng chờ). Bạn có thể đăng ký vào Danh sách chờ (Waitlist).',
      data: buildMockRoomDetailPayload(room, roomsMap, currentUser),
    }
  }

  // Phòng Riêng tư: xác thực mã mời trước, sau đó kiểm tra requireApproval (giống Backend)
  if (room.privacy === MOCK_ROOM_PRIVACY.PRIVATE) {
    const expectedCode = (room.joinCode || '').trim().toUpperCase()
    if (expectedCode) {
      if (!providedInviteCode) {
        return {
          success: false,
          status: 403,
          code: 'INVALID_INVITE_CODE',
          message: 'Vui lòng nhập mã mời (Invite Code) của phòng riêng tư.',
        }
      }
      if (providedInviteCode.toUpperCase() !== expectedCode) {
        return {
          success: false,
          status: 403,
          code: 'INVALID_INVITE_CODE',
          message:
            'Mã mời phòng riêng tư không chính xác. Vui lòng kiểm tra lại với Trưởng nhóm.',
        }
      }
    }

    if (room.requireApproval) {
      const alreadyRequested = room.pendingJoinRequests.some(
        (req) => req.userId === currentUser.id,
      )
      if (alreadyRequested) {
        return {
          success: false,
          status: 409,
          code: 'JOIN_REQUEST_EXISTS',
          message:
            'Bạn đã gửi yêu cầu tham gia phòng này và đang chờ Trưởng nhóm duyệt.',
        }
      }

      const nextRoom = {
        ...room,
        pendingJoinRequests: [
          ...room.pendingJoinRequests,
          {
            userId: currentUser.id,
            fullName: currentUser.fullName,
            requestedAt: new Date().toISOString(),
          },
        ],
      }

      roomsMap[roomId] = reconcileRoomWaitlistAndStatus(nextRoom)
      saveRoomsStateMap(roomsMap)

      return {
        success: true,
        pendingApproval: true,
        message:
          'Đã gửi yêu cầu tham gia thành công. Trưởng nhóm sẽ xem xét phê duyệt.',
        data: buildMockRoomDetailPayload(
          roomsMap[roomId],
          roomsMap,
          currentUser,
        ),
      }
    }
  }

  const nextRoom = {
    ...room,
    members: [
      ...room.members,
      {
        id: currentUser.id,
        userId: currentUser.id,
        fullName: currentUser.fullName,
        groupRole: 'Member',
        role: 'Thành viên',
        departmentName: room.faculty,
        major: room.major,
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
    data: buildMockRoomDetailPayload(roomsMap[roomId], roomsMap, currentUser),
  }
}

export async function mockCancelJoinRequest(roomId, currentUser) {
  await new Promise((resolve) => setTimeout(resolve, 150))

  const roomsMap = getAllReconciledRoomsMap()
  const room = roomsMap[roomId]

  if (!room) {
    return {
      success: false,
      status: 404,
      code: 'GROUP_NOT_FOUND',
      message: 'Không tìm thấy phòng học.',
    }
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
    data: buildMockRoomDetailPayload(roomsMap[roomId], roomsMap, currentUser),
  }
}

export async function mockLeaveRoom(roomId, currentUser) {
  await new Promise((resolve) => setTimeout(resolve, 180))

  const roomsMap = getAllReconciledRoomsMap()
  const room = roomsMap[roomId]

  if (!room) {
    return {
      success: false,
      status: 404,
      code: 'GROUP_NOT_FOUND',
      message: 'Không tìm thấy phòng học.',
    }
  }

  const isMember = room.members.some((member) => member.id === currentUser.id)
  if (!isMember) {
    return {
      success: false,
      status: 403,
      code: 'NOT_GROUP_MEMBER',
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
    data: buildMockRoomDetailPayload(roomsMap[roomId], roomsMap, currentUser),
  }
}

export async function mockJoinWaitlist(roomId, options = {}, currentUser) {
  const providedInviteCode = (
    options?.inviteCode ??
    options?.joinCode ??
    ''
  ).trim()

  await new Promise((resolve) => setTimeout(resolve, 180))

  const roomsMap = getAllReconciledRoomsMap()
  const room = roomsMap[roomId]

  if (!room) {
    return {
      success: false,
      status: 404,
      code: 'GROUP_NOT_FOUND',
      message: 'Không tìm thấy phòng học.',
    }
  }

  if (room.members.some((member) => member.id === currentUser.id)) {
    return {
      success: false,
      status: 409,
      code: 'ALREADY_MEMBER',
      message: 'Bạn đã là thành viên trong phòng này.',
      data: buildMockRoomDetailPayload(room, roomsMap, currentUser),
    }
  }

  if (room.waitlist.some((entry) => entry.userId === currentUser.id)) {
    return {
      success: false,
      status: 409,
      code: 'JOIN_REQUEST_EXISTS',
      message: 'Bạn đã có tên trong danh sách chờ của phòng này.',
    }
  }

  if (room.privacy === MOCK_ROOM_PRIVACY.PRIVATE) {
    const expectedCode = (room.joinCode || '').trim().toUpperCase()
    if (
      expectedCode &&
      (!providedInviteCode ||
        providedInviteCode.toUpperCase() !== expectedCode)
    ) {
      return {
        success: false,
        status: 403,
        code: 'INVALID_INVITE_CODE',
        message:
          'Mã mời phòng riêng tư không chính xác. Vui lòng kiểm tra lại với Trưởng nhóm.',
      }
    }
  }

  const groupLimit = computeMockGroupLimitState(roomsMap, currentUser)
  if (groupLimit?.isAtLimit) {
    return {
      success: false,
      status: 409,
      code: 'MAX_GROUPS_REACHED',
      message: `Bạn đã tham gia ${groupLimit.joinedCount}/${MAX_JOINED_GROUPS} nhóm học (giới hạn < 10 nhóm — BR-03 / AC-03), nên không thể đăng ký thêm vào Danh sách chờ.`,
    }
  }

  if (room.waitlist.length >= MAX_WAITLIST_SIZE) {
    return {
      success: false,
      status: 409,
      code: 'WAITLIST_FULL',
      message: `Danh sách chờ đã đủ tối đa ${MAX_WAITLIST_SIZE}/${MAX_WAITLIST_SIZE} người (OPEN-02).`,
      data: buildMockRoomDetailPayload(room, roomsMap, currentUser),
    }
  }

  const holdingCount = room.waitlist.filter(
    (entry) => entry.status === MOCK_WAITLIST_STATUS.HOLDING,
  ).length
  const openUnreservedSlots = Math.max(
    0,
    room.maxMembers - room.members.length - holdingCount,
  )

  if (openUnreservedSlots > 0 && room.status === MOCK_ROOM_STATUS.ACTIVE) {
    return {
      success: false,
      status: 409,
      code: 'GROUP_NOT_FULL',
      message:
        'Phòng hiện vẫn còn chỗ trống, bạn có thể tham gia phòng trực tiếp.',
      data: buildMockRoomDetailPayload(room, roomsMap, currentUser),
    }
  }

  const nextEntry = {
    id: `wl-${Date.now()}`,
    userId: currentUser.id,
    fullName: currentUser.fullName,
    joinedAt: new Date().toISOString(),
    status: MOCK_WAITLIST_STATUS.WAITING,
    isInvited: false,
    holdExpiresAt: null,
  }

  const nextRoom = {
    ...room,
    waitlist: [...room.waitlist, nextEntry],
  }

  roomsMap[roomId] = reconcileRoomWaitlistAndStatus(nextRoom)
  saveRoomsStateMap(roomsMap)

  const position =
    roomsMap[roomId].waitlist.findIndex(
      (entry) => entry.userId === currentUser.id,
    ) + 1

  return {
    success: true,
    message: `Đăng ký Danh sách chờ thành công! Bạn đang ở vị trí #${position}/${MAX_WAITLIST_SIZE}.`,
    data: buildMockRoomDetailPayload(roomsMap[roomId], roomsMap, currentUser),
  }
}

export async function mockLeaveWaitlist(roomId, currentUser) {
  await new Promise((resolve) => setTimeout(resolve, 160))

  const roomsMap = getAllReconciledRoomsMap()
  const room = roomsMap[roomId]

  if (!room) {
    return {
      success: false,
      status: 404,
      code: 'GROUP_NOT_FOUND',
      message: 'Không tìm thấy phòng học.',
    }
  }

  const exists = room.waitlist.some((entry) => entry.userId === currentUser.id)
  if (!exists) {
    return {
      success: false,
      status: 404,
      code: 'JOIN_REQUEST_NOT_FOUND',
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
    data: buildMockRoomDetailPayload(roomsMap[roomId], roomsMap, currentUser),
  }
}

export async function mockConfirmWaitlistSlot(roomId, currentUser) {
  await new Promise((resolve) => setTimeout(resolve, 200))

  const roomsMap = getAllReconciledRoomsMap()
  const room = roomsMap[roomId]

  if (!room) {
    return {
      success: false,
      status: 404,
      code: 'GROUP_NOT_FOUND',
      message: 'Không tìm thấy phòng học.',
    }
  }

  const entry = room.waitlist.find((item) => item.userId === currentUser.id)
  if (!entry || entry.status !== MOCK_WAITLIST_STATUS.HOLDING) {
    return {
      success: false,
      status: 403,
      code: 'NO_ACTIVE_WAITLIST_OFFER',
      message:
        'Suất giữ chỗ 24 giờ của bạn chưa được kích hoạt hoặc đã hết hạn.',
      data: buildMockRoomDetailPayload(room, roomsMap, currentUser),
    }
  }

  const groupLimit = computeMockGroupLimitState(roomsMap, currentUser)
  if (groupLimit?.isAtLimit) {
    return {
      success: false,
      status: 409,
      code: 'MAX_GROUPS_REACHED',
      message: `Bạn đã đạt giới hạn ${groupLimit.joinedCount}/${MAX_JOINED_GROUPS} nhóm (BR-03 / AC-03). Vui lòng rời ít nhất 1 nhóm trước khi xác nhận vào phòng.`,
    }
  }

  const nextRoom = {
    ...room,
    members: [
      ...room.members,
      {
        id: currentUser.id,
        userId: currentUser.id,
        fullName: currentUser.fullName,
        groupRole: 'Member',
        role: 'Thành viên',
        departmentName: room.faculty,
        major: room.major,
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
    data: buildMockRoomDetailPayload(roomsMap[roomId], roomsMap, currentUser),
  }
}

export async function mockDeclineWaitlistSlot(roomId, currentUser) {
  await new Promise((resolve) => setTimeout(resolve, 180))

  const roomsMap = getAllReconciledRoomsMap()
  const room = roomsMap[roomId]

  if (!room) {
    return {
      success: false,
      status: 404,
      code: 'GROUP_NOT_FOUND',
      message: 'Không tìm thấy phòng học.',
    }
  }

  const entry = room.waitlist.find((item) => item.userId === currentUser.id)
  if (!entry || entry.status !== MOCK_WAITLIST_STATUS.HOLDING) {
    return {
      success: false,
      status: 403,
      code: 'NO_ACTIVE_WAITLIST_OFFER',
      message: 'Bạn hiện không có suất giữ chỗ 24 giờ để từ chối.',
      data: buildMockRoomDetailPayload(room, roomsMap, currentUser),
    }
  }

  const nextRoom = {
    ...room,
    waitlist: room.waitlist.filter((item) => item.userId !== currentUser.id),
  }

  roomsMap[roomId] = reconcileRoomWaitlistAndStatus(nextRoom)
  saveRoomsStateMap(roomsMap)

  const nextHolder = roomsMap[roomId].waitlist.find(
    (item) => item.status === MOCK_WAITLIST_STATUS.HOLDING,
  )

  return {
    success: true,
    message: nextHolder
      ? `Bạn đã từ chối suất giữ chỗ. Hệ thống đã tự động chuyển suất giữ chỗ 24h cho ${nextHolder.fullName}.`
      : 'Bạn đã từ chối suất giữ chỗ. Phòng hiện đã mở lại 1 chỗ trống.',
    data: buildMockRoomDetailPayload(roomsMap[roomId], roomsMap, currentUser),
  }
}

export async function mockSimulateMemberLeave(
  roomId,
  options = {},
  currentUser,
) {
  await new Promise((resolve) => setTimeout(resolve, 180))

  const roomsMap = getAllReconciledRoomsMap()
  const room = roomsMap[roomId]

  if (!room) {
    return { success: false, message: 'Không tìm thấy phòng học.' }
  }

  let nextMembers = [...room.members]
  let departedName = ''

  if (!options.promoteCurrentUser) {
    const removableIndex = [...room.members]
      .reverse()
      .findIndex(
        (member) =>
          member.groupRole !== 'Leader' &&
          member.role !== 'Trưởng nhóm' &&
          member.id !== currentUser?.id,
      )

    if (removableIndex !== -1) {
      const actualIndex = room.members.length - 1 - removableIndex
      departedName = nextMembers[actualIndex].fullName
      nextMembers.splice(actualIndex, 1)
    }
  }

  let nextWaitlist = [...room.waitlist]

  if (options.promoteCurrentUser) {
    if (!currentUser) {
      return {
        success: false,
        status: 401,
        code: 'AUTH_REQUIRED',
        requiresAuth: true,
        message:
          'Vui lòng đăng nhập và đăng ký Danh sách chờ trước khi mô phỏng tới lượt giữ chỗ 24h.',
      }
    }
    const userIndex = nextWaitlist.findIndex(
      (entry) => entry.userId === currentUser.id,
    )
    if (userIndex === -1) {
      return {
        success: false,
        message:
          'Hãy đăng ký vào Danh sách chờ trước khi mô phỏng tới lượt giữ chỗ 24h.',
      }
    }

    const userEntry = {
      ...nextWaitlist[userIndex],
      status: MOCK_WAITLIST_STATUS.WAITING,
      isInvited: false,
      holdExpiresAt: null,
    }
    const otherEntries = nextWaitlist
      .filter((entry) => entry.userId !== currentUser.id)
      .map((entry) => ({
        ...entry,
        status: MOCK_WAITLIST_STATUS.WAITING,
        isInvited: false,
        holdExpiresAt: null,
      }))

    nextWaitlist = [userEntry, ...otherEntries]

    while (nextMembers.length >= room.maxMembers && nextMembers.length > 1) {
      const fallbackIndex = [...nextMembers]
        .reverse()
        .findIndex(
          (member) =>
            member.groupRole !== 'Leader' &&
            member.role !== 'Trưởng nhóm' &&
            member.id !== currentUser.id,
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
    (entry) => entry.status === MOCK_WAITLIST_STATUS.HOLDING,
  )
  const isUserHolding = Boolean(
    currentUser &&
      newHolders.some((entry) => entry.userId === currentUser.id),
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
    data: buildMockRoomDetailPayload(roomsMap[roomId], roomsMap, currentUser),
  }
}

export async function mockSetGroupLimitReached(roomId, reached, currentUser) {
  writeMockUserPrefs({ simulateGroupLimitReached: Boolean(reached) })
  return mockGetRoomById(roomId, currentUser)
}

export async function mockSimulateFillWaitlist(roomId, currentUser) {
  await new Promise((resolve) => setTimeout(resolve, 140))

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
      joinedAt: new Date().toISOString(),
      status: MOCK_WAITLIST_STATUS.WAITING,
      isInvited: false,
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
    data: buildMockRoomDetailPayload(roomsMap[roomId], roomsMap, currentUser),
  }
}

export async function mockResetRoomState(roomId, currentUser) {
  await new Promise((resolve) => setTimeout(resolve, 140))

  const seedIndex = MOCK_ROOMS.findIndex((item) => item.id === roomId)
  if (seedIndex === -1) {
    return { success: false, message: 'Không thể đặt lại phòng này.' }
  }

  const roomsMap = loadRoomsStateMap()
  roomsMap[roomId] = createSeedRoomState(MOCK_ROOMS[seedIndex], seedIndex)
  saveRoomsStateMap(roomsMap)
  writeMockUserPrefs({ simulateGroupLimitReached: false })

  return {
    success: true,
    message: 'Đã đặt lại dữ liệu mẫu của phòng về trạng thái ban đầu.',
    data: buildMockRoomDetailPayload(roomsMap[roomId], roomsMap, currentUser),
  }
}
