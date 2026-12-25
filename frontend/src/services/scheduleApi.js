import { ApiError, getAuthSession } from './authApi'
import { MOCK_ROOMS } from './roomApi'

// TODO: Thay bằng API thật của T-29 khi Backend bổ sung module lịch rảnh, ví dụ:
//   GET /api/study-groups/{groupId}/availability
//   PUT /api/study-groups/{groupId}/availability/me
// Bảng DB tương ứng: availability_slots (day_of_week: 0 = Chủ nhật ... 6 = Thứ 7)
const AVAILABILITY_STORAGE_KEY = 'studyconnect_availability'
const MOCK_DELAY_MS = 300
const FALLBACK_USER_ID = 'current-user'
const DEFAULT_BEST_SLOTS_LIMIT = 3

// Mỗi ô là 1 tiếng, từ SCHEDULE_START_HOUR đến trước SCHEDULE_END_HOUR
export const SCHEDULE_START_HOUR = 7
export const SCHEDULE_END_HOUR = 22
export const SCHEDULE_HOURS = Array.from(
  { length: SCHEDULE_END_HOUR - SCHEDULE_START_HOUR },
  (_, index) => SCHEDULE_START_HOUR + index,
)

// Hiển thị T2..CN; dayOfWeek theo DB: 0 = Chủ nhật, 1..6 = Thứ 2..Thứ 7
export const SCHEDULE_DAYS = [
  { dayOfWeek: 1, label: 'Thứ 2' },
  { dayOfWeek: 2, label: 'Thứ 3' },
  { dayOfWeek: 3, label: 'Thứ 4' },
  { dayOfWeek: 4, label: 'Thứ 5' },
  { dayOfWeek: 5, label: 'Thứ 6' },
  { dayOfWeek: 6, label: 'Thứ 7' },
  { dayOfWeek: 0, label: 'Chủ nhật' },
]

// Khóa ô giờ có dạng "<dayOfWeek>-<giờ bắt đầu>", ví dụ "1-19" = Thứ 2, 19:00–20:00
const MOCK_MEMBERS = [
  { userId: 'member-001', fullName: 'Nguyễn Minh Khoa', slots: ['1-19', '1-20', '3-19', '3-20', '5-19', '6-9', '6-10'] },
  { userId: 'member-002', fullName: 'Trần Thị Bình', slots: ['1-19', '2-19', '3-19', '3-20', '6-9'] },
  { userId: 'member-003', fullName: 'Lê Hoàng Cường', slots: ['1-20', '3-19', '3-20', '4-14', '6-10'] },
  { userId: 'member-004', fullName: 'Phạm Đức Dũng', slots: ['2-19', '3-19', '5-19', '5-20', '0-9'] },
  { userId: 'member-005', fullName: 'Võ Ngọc Hân', slots: ['1-19', '3-20', '4-14', '4-15', '0-9', '0-10'] },
]

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function buildSlotKey(dayOfWeek, hour) {
  return `${dayOfWeek}-${hour}`
}

export function parseSlotKey(slotKey) {
  const [dayOfWeek, hour] = slotKey.split('-').map(Number)
  return { dayOfWeek, hour }
}

export function getDayLabel(dayOfWeek) {
  return SCHEDULE_DAYS.find((day) => day.dayOfWeek === dayOfWeek)?.label ?? ''
}

export function formatHourRange(hour) {
  const pad = (value) => String(value).padStart(2, '0')
  return `${pad(hour)}:00–${pad(hour + 1)}:00`
}

// Thứ tự trong tuần để sắp xếp: Thứ 2 = 0 ... Chủ nhật = 6
function getDayOrder(dayOfWeek) {
  return (dayOfWeek + 6) % 7
}

// [FR-TIME-02] Tổng hợp số thành viên rảnh theo từng khung giờ
export function summarizeAvailability({ members, currentUserId, mySlotKeys }) {
  const summary = new Map()
  members.forEach((member) => {
    const slotKeys = member.userId === currentUserId ? mySlotKeys : member.slots
    slotKeys.forEach((slotKey) => {
      const entry = summary.get(slotKey) ?? { count: 0, names: [] }
      summary.set(slotKey, {
        count: entry.count + 1,
        names: [...entry.names, member.fullName],
      })
    })
  })
  return summary
}

// [FR-TIME-03] Các khung giờ có nhiều thành viên rảnh nhất
export function findBestSlots(summary, limit = DEFAULT_BEST_SLOTS_LIMIT) {
  return Array.from(summary, ([slotKey, entry]) => ({
    slotKey,
    ...parseSlotKey(slotKey),
    ...entry,
  }))
    .sort(
      (a, b) =>
        b.count - a.count ||
        getDayOrder(a.dayOfWeek) - getDayOrder(b.dayOfWeek) ||
        a.hour - b.hour,
    )
    .slice(0, limit)
}

function readAllSavedSlots() {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(AVAILABILITY_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function requireSession() {
  const session = getAuthSession()
  if (!session) {
    throw new ApiError('Bạn cần đăng nhập để xem lịch rảnh.', {
      status: 401,
      errorCode: 'UNAUTHORIZED',
    })
  }
  return session
}

function findRoom(roomId) {
  const room = MOCK_ROOMS.find((item) => item.id === roomId)
  if (!room) {
    throw new ApiError('Không tìm thấy phòng học.', {
      status: 404,
      errorCode: 'GROUP_NOT_FOUND',
    })
  }
  return room
}

function getCurrentUserId(session) {
  return session.user?.userId || FALLBACK_USER_ID
}

export async function fetchGroupAvailability(roomId) {
  await wait(MOCK_DELAY_MS)
  const session = requireSession()
  const room = findRoom(roomId)
  const currentUserId = getCurrentUserId(session)
  const mySlots = readAllSavedSlots()[roomId]?.[currentUserId] ?? []

  return {
    roomName: room.name,
    currentUserId,
    members: [
      ...MOCK_MEMBERS,
      {
        userId: currentUserId,
        fullName: session.user?.fullName || 'Bạn',
        slots: mySlots,
      },
    ],
  }
}

// [FR-TIME-01] [FR-TIME-04] Lưu/cập nhật khung giờ rảnh của thành viên
// [OPEN-11] Cập nhật lịch rảnh là tương tác hợp lệ reset mốc 14 ngày (Backend xử lý)
export async function saveMyAvailability({ roomId, slotKeys }) {
  await wait(MOCK_DELAY_MS)
  const session = requireSession()
  findRoom(roomId)
  const currentUserId = getCurrentUserId(session)

  try {
    const all = readAllSavedSlots()
    const next = {
      ...all,
      [roomId]: { ...(all[roomId] ?? {}), [currentUserId]: slotKeys },
    }
    window.localStorage.setItem(AVAILABILITY_STORAGE_KEY, JSON.stringify(next))
  } catch {
    throw new ApiError('Không thể lưu lịch rảnh trên trình duyệt này.', {
      status: 500,
      errorCode: 'STORAGE_ERROR',
    })
  }
}