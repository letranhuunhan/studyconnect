import { ApiError, getAuthSession } from './authApi'
import { MOCK_ROOMS, USE_MOCK_API } from './roomApi'
import { encodePathId, requestStudyGroupApi } from './studyGroupHttp'

// Chế độ Mock (VITE_USE_MOCK_API=true): lịch rảnh lưu ở localStorage, dữ liệu thành viên giả.
// Chế độ thật: API T-29 (docs/api-contract):
//   GET /api/study-groups/{group_id}/availability
//   PUT /api/study-groups/{group_id}/availability/me   (thay toàn bộ lịch của bạn)
// day_of_week: 0 = Chủ nhật ... 6 = Thứ 7 (bảng availability_slots)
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

export function buildRangeKey({ dayOfWeek, startTime, endTime }) {
  return `${dayOfWeek}-${startTime}-${endTime}`
}

export function formatTimeRange({ startTime, endTime }) {
  return `${startTime}–${endTime}`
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
  return String(session.user?.userId || session.user?.id || FALLBACK_USER_ID)
}

export async function fetchMockAvailability(roomId) {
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
    preservedSlots: [],
  }
}

// [FR-TIME-01] [FR-TIME-04] Lưu/cập nhật khung giờ rảnh của thành viên
// [OPEN-11] Cập nhật lịch rảnh là tương tác hợp lệ reset mốc 14 ngày (Backend xử lý)
export async function saveMockAvailability({ roomId, slotKeys }) {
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
function toMinutes(time) {
  const [hours, minutes] = String(time).split(':').map(Number)
  return hours * 60 + (minutes || 0)
}

function formatMinutes(totalMinutes) {
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

// Chuẩn hóa, sắp xếp theo T2..CN và gộp các khoảng giờ chồng lấn hoặc liền kề trong cùng ngày
export function mergeRanges(ranges = []) {
  const rangesByDay = new Map()
  ranges.forEach((range) => {
    if (!range) return
    const dayOfWeek = Number(range.dayOfWeek)
    const startMinutes = toMinutes(range.startTime)
    const endMinutes = toMinutes(range.endTime)
    if (
      !Number.isInteger(dayOfWeek) ||
      dayOfWeek < 0 ||
      dayOfWeek > 6 ||
      !Number.isFinite(startMinutes) ||
      !Number.isFinite(endMinutes) ||
      startMinutes < 0 ||
      endMinutes > 23 * 60 + 59 ||
      startMinutes >= endMinutes
    ) {
      return
    }
    const existing = rangesByDay.get(dayOfWeek) ?? []
    existing.push({ startMinutes, endMinutes })
    rangesByDay.set(dayOfWeek, existing)
  })

  const merged = []
  Array.from(rangesByDay.keys())
    .sort((a, b) => getDayOrder(a) - getDayOrder(b))
    .forEach((dayOfWeek) => {
      const sorted = rangesByDay
        .get(dayOfWeek)
        .sort(
          (a, b) =>
            a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes,
        )
      let current = { ...sorted[0] }
      sorted.slice(1).forEach((next) => {
        if (next.startMinutes <= current.endMinutes) {
          current.endMinutes = Math.max(current.endMinutes, next.endMinutes)
        } else {
          merged.push({
            dayOfWeek,
            startTime: formatMinutes(current.startMinutes),
            endTime: formatMinutes(current.endMinutes),
          })
          current = { ...next }
        }
      })
      merged.push({
        dayOfWeek,
        startTime: formatMinutes(current.startMinutes),
        endTime: formatMinutes(current.endMinutes),
      })
    })
  return merged
}

// Backend lưu khoảng giờ liên tục; giao diện chia thành các ô 1 tiếng (07:00–22:00)
function expandRangeToSlotKeys({ dayOfWeek, startTime, endTime }) {
  const startMinutes = toMinutes(startTime)
  const endMinutes = toMinutes(endTime)
  return SCHEDULE_HOURS.filter(
    (hour) => hour * 60 >= startMinutes && (hour + 1) * 60 <= endMinutes,
  ).map((hour) => buildSlotKey(dayOfWeek, hour))
}

// Tách các phần khung giờ lẻ phút hoặc ngoài 07:00–22:00 mà lưới 1 giờ không biểu diễn được
export function extractUnrepresentedRanges(rawSlots = []) {
  const merged = mergeRanges(rawSlots)
  const unrepresented = []

  merged.forEach(({ dayOfWeek, startTime, endTime }) => {
    const startMinutes = toMinutes(startTime)
    const endMinutes = toMinutes(endTime)
    const coveredHours = SCHEDULE_HOURS.filter(
      (hour) => hour * 60 >= startMinutes && (hour + 1) * 60 <= endMinutes,
    )

    if (coveredHours.length === 0) {
      unrepresented.push({ dayOfWeek, startTime, endTime })
      return
    }

    const coveredStart = coveredHours[0] * 60
    const coveredEnd = (coveredHours[coveredHours.length - 1] + 1) * 60

    if (startMinutes < coveredStart) {
      unrepresented.push({
        dayOfWeek,
        startTime: formatMinutes(startMinutes),
        endTime: formatMinutes(coveredStart),
      })
    }
    if (coveredEnd < endMinutes) {
      unrepresented.push({
        dayOfWeek,
        startTime: formatMinutes(coveredEnd),
        endTime: formatMinutes(endMinutes),
      })
    }
  })

  return unrepresented
}

function buildRange(dayOfWeek, startHour, endHour) {
  const pad = (value) => String(value).padStart(2, '0')
  return {
    dayOfWeek,
    startTime: `${pad(startHour)}:00`,
    endTime: `${pad(endHour)}:00`,
  }
}

// Gộp các ô 1 tiếng liền kề trong cùng ngày thành khoảng liên tục để gửi lên backend
function mergeSlotKeysToRanges(slotKeys) {
  const hoursByDay = new Map()
  slotKeys.forEach((slotKey) => {
    const { dayOfWeek, hour } = parseSlotKey(slotKey)
    const existing = hoursByDay.get(dayOfWeek) ?? new Set()
    existing.add(hour)
    hoursByDay.set(dayOfWeek, existing)
  })

  const ranges = []
  hoursByDay.forEach((hours, dayOfWeek) => {
    const sorted = Array.from(hours).sort((a, b) => a - b)
    if (sorted.length === 0) return
    let startHour = sorted[0]
    let previousHour = sorted[0]
    sorted.slice(1).forEach((hour) => {
      if (hour !== previousHour + 1) {
        ranges.push(buildRange(dayOfWeek, startHour, previousHour + 1))
        startHour = hour
      }
      previousHour = hour
    })
    ranges.push(buildRange(dayOfWeek, startHour, previousHour + 1))
  })
  return ranges
}

// Gộp các ô đã chọn trên lưới với các khung giờ lẻ/ngoài lưới được bảo toàn trước khi PUT
export function buildAvailabilityPayloadRanges(slotKeys, preservedSlots = []) {
  return mergeRanges([...mergeSlotKeysToRanges(slotKeys), ...preservedSlots])
}

function extractUserPreservedSlots({ memberSlots = [] }, currentUserId) {
  const myRawSlots = memberSlots.filter(
    (item) => String(item.userId) === currentUserId,
  )
  return extractUnrepresentedRanges(myRawSlots)
}

function buildMembersFromSnapshot({ memberSlots = [] }, currentUser) {
  const rawById = new Map()
  memberSlots.forEach((item) => {
    const userId = String(item.userId)
    const entry = rawById.get(userId) ?? {
      userId,
      fullName: item.fullName,
      rawSlots: [],
    }
    entry.rawSlots.push(item)
    rawById.set(userId, entry)
  })
  if (!rawById.has(currentUser.userId)) {
    rawById.set(currentUser.userId, { ...currentUser, rawSlots: [] })
  }
  return Array.from(rawById.values(), ({ userId, fullName, rawSlots }) => {
    const slotKeySet = new Set()
    mergeRanges(rawSlots).forEach((range) => {
      expandRangeToSlotKeys(range).forEach((key) => slotKeySet.add(key))
    })
    return {
      userId,
      fullName,
      slots: Array.from(slotKeySet),
    }
  })
}

async function fetchRealAvailability(roomId) {
  const session = requireSession()
  const id = encodePathId(roomId)
  const [detail, availability] = await Promise.all([
    requestStudyGroupApi(`/api/study-groups/${id}`),
    requestStudyGroupApi(`/api/study-groups/${id}/availability`),
  ])
  const snapshot = availability?.data ?? {}
  const currentUser = {
    userId: getCurrentUserId(session),
    fullName: session.user?.fullName || 'Bạn',
  }
  const members = buildMembersFromSnapshot(snapshot, currentUser)
  const preservedSlots = extractUserPreservedSlots(snapshot, currentUser.userId)

  return {
    roomName: detail?.data?.name || 'Phòng học',
    currentUserId: currentUser.userId,
    totalMembers: Math.max(Number(snapshot.totalActiveMembers) || 0, members.length),
    members,
    preservedSlots,
  }
}

async function saveRealAvailability({ roomId, slotKeys, preservedSlots = [] }) {
  const session = requireSession()
  const payload = await requestStudyGroupApi(
    `/api/study-groups/${encodePathId(roomId)}/availability/me`,
    {
      method: 'PUT',
      body: { slots: buildAvailabilityPayloadRanges(slotKeys, preservedSlots) },
    },
  )
  // Phản hồi PUT chứa snapshot mới nhất của cả nhóm: dùng để đồng bộ lại giao diện
  const snapshot = payload?.data ?? {}
  const currentUser = {
    userId: getCurrentUserId(session),
    fullName: session.user?.fullName || 'Bạn',
  }
  const members = buildMembersFromSnapshot(snapshot, currentUser)
  const nextPreservedSlots = extractUserPreservedSlots(
    snapshot,
    currentUser.userId,
  )

  return {
    hasChanged: Boolean(snapshot.hasChanged),
    members,
    preservedSlots: nextPreservedSlots,
    totalMembers: Math.max(
      Number(snapshot.totalActiveMembers) || 0,
      members.length,
    ),
  }
}
export function fetchGroupAvailability(roomId) {
  return USE_MOCK_API ? fetchMockAvailability(roomId) : fetchRealAvailability(roomId)
}

export function saveMyAvailability(params) {
  return USE_MOCK_API ? saveMockAvailability(params) : saveRealAvailability(params)
}