import { getAuthSession } from './authApi'

// TODO: Thay bằng API thật của TV-05 khi Backend bổ sung module rooms (ví dụ GET /api/rooms và POST /api/rooms).
const CREATED_ROOMS_STORAGE_KEY = 'studyconnect_created_rooms'

export const ROOM_STATUS = {
  ACTIVE: 'Active',
  FULL: 'Full',
  PENDING_APPROVAL: 'Pending Approval',
}

export const ROOM_PRIVACY = {
  PUBLIC: 'Public',
  PRIVATE: 'Private',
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

/**
 * Dữ liệu mẫu mô phỏng danh sách phòng học (10 phòng đa dạng Khoa/Ngành/Môn/Loại/Sĩ số).
 * Lưu ý nghiệp vụ (BR-07 / FR-GROUP-10):
 * - Phòng có trạng thái 'Full' (hoặc currentMembers >= maxMembers) sẽ được ẩn khỏi kết quả tìm kiếm.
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
    leaderName: 'Ngô Khánh Linh',
    createdAt: '2026-12-06T16:00:00.000Z',
  },
  {
    // Phòng này cố ý ở trạng thái Full (10/10) để kiểm chứng nghiệp vụ ẩn phòng Full khỏi tìm kiếm
    id: 'room-010',
    name: 'Luyện đề Mạng máy tính & Bảo mật Hệ thống',
    subject: 'Mạng máy tính',
    faculty: 'Công nghệ Thông tin',
    major: 'An toàn Thông tin',
    privacy: ROOM_PRIVACY.PUBLIC,
    currentMembers: 10,
    maxMembers: 10,
    description:
      'Phân tích gói tin Wireshark, cấu hình định tuyến và ôn tập kiến thức TCP/IP (phòng đã đủ sĩ số).',
    status: ROOM_STATUS.FULL,
    requireApproval: false,
    hasJoinCode: false,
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
  const activeRooms = MOCK_ROOMS.filter(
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
  // Mô phỏng độ trễ gọi API mạng
  await new Promise((resolve) => setTimeout(resolve, 180))

  const {
    keyword = '',
    subject = '',
    faculty = '',
    major = '',
    privacy = 'all',
  } = filters

  const normalizedKeyword = normalizeText(keyword)

  // Nghiệp vụ BR-07 & FR-GROUP-10: chỉ hiển thị phòng Active và còn chỗ (ẩn phòng Full & Pending Approval)
  const visibleActiveRooms = MOCK_ROOMS.filter(
    (room) =>
      room.status === ROOM_STATUS.ACTIVE &&
      room.currentMembers < room.maxMembers,
  )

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

  const hiddenFullCount = MOCK_ROOMS.filter(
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
  // Mô phỏng độ trễ gọi API mạng
  await new Promise((resolve) => setTimeout(resolve, 350))

  const session = getAuthSession()
  const isPrivate = payload.privacy === ROOM_PRIVACY.PRIVATE
  const trimmedJoinCode = isPrivate && payload.useJoinCode
    ? payload.joinCode.trim().toUpperCase()
    : ''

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

  // Lưu phòng vừa tạo vào localStorage để hiển thị trạng thái "Pending Approval" ngay trên giao diện
  savePendingCreatedRoom(createdRoom)

  return {
    success: true,
    message:
      'Yêu cầu tạo phòng học đã được ghi nhận và đang ở trạng thái Pending Approval (Chờ Admin duyệt).',
    data: createdRoom,
  }
}
