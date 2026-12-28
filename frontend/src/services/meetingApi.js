import { ApiError, getAuthSession } from './authApi'
import { MOCK_ROOMS, USE_MOCK_API } from './roomApi'
import { encodePathId, requestStudyGroupApi } from './studyGroupHttp'

// Chế độ thật dùng API T-29 (docs/api-contract):
//   GET  /api/study-groups/{group_id}/meetings/active
//   POST /api/study-groups/{group_id}/meetings                    (body: { title })
//   POST /api/study-groups/{group_id}/meetings/{meeting_id}/end   (người tạo phiên hoặc Trưởng nhóm)
//   GET  /api/study-groups/{group_id}/members                     (danh sách thành viên thật)
// [BR-16] [FR-CALL-04] Video call chỉ mô phỏng giao diện, không truyền media thực tế.
// Trạng thái mic/camera/giơ tay/chia sẻ của người khác chỉ là kịch bản mô phỏng.
const MOCK_DELAY_MS = 300
const MAX_MEETING_TITLE_LENGTH = 200 // khớp CreateMeetingRequest (backend)
const GROUP_ROLE_LEADER = 'Leader'
const ERROR_MEETING_ALREADY_ACTIVE = 'MEETING_ALREADY_ACTIVE'
const ERROR_MEETING_ALREADY_ENDED = 'MEETING_ALREADY_ENDED'

function createParticipant({ userId, fullName, isHost = false }) {
  return {
    userId,
    fullName,
    isHost,
    isMicOn: true,
    isCameraOn: true,
    isSharingScreen: false,
    isHandRaised: false,
  }
}

// Người tham gia mô phỏng (không gồm bản thân)
const MOCK_PARTICIPANTS = [
  createParticipant({ userId: 'member-001', fullName: 'Nguyễn Minh Khoa' }),
  createParticipant({ userId: 'member-002', fullName: 'Trần Thị Bình' }),
  createParticipant({ userId: 'member-003', fullName: 'Lê Hoàng Cường' }),
  createParticipant({ userId: 'member-004', fullName: 'Phạm Đức Dũng' }),
]

// Kịch bản mô phỏng theo THỨ TỰ người khác (participantIndex), không phụ thuộc userId cụ thể,
// nên dùng được cho cả dữ liệu giả và thành viên thật. Xếp theo atSecond tăng dần.
const MOCK_MEETING_SCRIPT = [
  { atSecond: 6, participantIndex: 1, patch: { isHandRaised: true } },
  { atSecond: 12, participantIndex: 2, patch: { isMicOn: false } },
  { atSecond: 18, participantIndex: 1, patch: { isHandRaised: false } },
  { atSecond: 18, participantIndex: 3, patch: { isCameraOn: false } },
  { atSecond: 25, participantIndex: 0, patch: { isSharingScreen: true } },
  { atSecond: 45, participantIndex: 0, patch: { isSharingScreen: false } },
]

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function applyMeetingScript(participants, elapsedSeconds) {
  return participants.map((participant, index) => {
    const patch = MOCK_MEETING_SCRIPT.filter(
      (event) =>
        event.participantIndex === index && event.atSecond <= elapsedSeconds,
    ).reduce((merged, event) => ({ ...merged, ...event.patch }), {})
    return { ...participant, ...patch }
  })
}

function getCurrentUserId() {
  const session = getAuthSession()
  return String(session?.user?.userId ?? session?.user?.id ?? '')
}

function buildMeetingTitle(roomName) {
  return `Họp nhóm: ${roomName}`.slice(0, MAX_MEETING_TITLE_LENGTH)
}

function requireLogin() {
  if (!getAuthSession()) {
    throw new ApiError('Bạn cần đăng nhập để vào phòng họp.', {
      status: 401,
      errorCode: 'UNAUTHORIZED',
    })
  }
}

// ---------------- Chế độ Mock ----------------
async function fetchMockMeeting(roomId) {
  await wait(MOCK_DELAY_MS)
  requireLogin()

  const room = MOCK_ROOMS.find((item) => item.id === roomId)
  if (!room) {
    throw new ApiError('Không tìm thấy phòng học.', {
      status: 404,
      errorCode: 'GROUP_NOT_FOUND',
    })
  }

  return {
    roomId: room.id,
    roomName: room.name,
    title: buildMeetingTitle(room.name),
    activeMeeting: null,
    isLeader: false,
    memberCount: MOCK_PARTICIPANTS.length + 1,
    participants: MOCK_PARTICIPANTS.map((participant, index) =>
      index === 0 ? { ...participant, fullName: room.leaderName } : participant,
    ),
  }
}

async function startMockMeeting({ meeting }) {
  await wait(MOCK_DELAY_MS)
  return {
    meetingId: `meeting-${meeting.roomId}`,
    roomId: meeting.roomId,
    startedAt: new Date().toISOString(),
    isOwner: true,
  }
}

async function endMockMeeting() {
  await wait(MOCK_DELAY_MS)
  return null
}

// ---------------- Chế độ thật: API T-29 ----------------
async function fetchActiveMeeting(roomId) {
  const payload = await requestStudyGroupApi(
    `/api/study-groups/${encodePathId(roomId)}/meetings/active`,
  )
  return payload?.data ?? null
}

async function fetchRealMembers(roomId) {
  const payload = await requestStudyGroupApi(
    `/api/study-groups/${encodePathId(roomId)}/members`,
  )
  return Array.isArray(payload?.data?.items) ? payload.data.items : []
}

function toJoinedMeeting({ meetingId, startedAt }, roomId, isOwner) {
  return { meetingId, roomId, startedAt, isOwner }
}

async function fetchRealMeeting(roomId) {
  requireLogin()

  const id = encodePathId(roomId)
  const [detail, activeMeeting, members] = await Promise.all([
    requestStudyGroupApi(`/api/study-groups/${id}`),
    fetchActiveMeeting(roomId),
    fetchRealMembers(roomId),
  ])

  const roomName = detail?.data?.name || 'Phòng học'
  const currentUserId = getCurrentUserId()
  const self = members.find((item) => String(item.userId) === currentUserId)
  // Chủ phiên chỉ xác định khi đã có phiên đang diễn ra; chưa có thì người bấm "Tham gia" sẽ là chủ phiên
  const hostUserId = activeMeeting ? String(activeMeeting.createdBy) : ''

  // Loại chính mình khỏi danh sách "người khác" để không hiện 2 lần
  const participants = members
    .filter((item) => String(item.userId) !== currentUserId)
    .map((item) =>
      createParticipant({
        userId: String(item.userId),
        fullName: item.fullName || 'Thành viên',
        isHost: String(item.userId) === hostUserId,
      }),
    )

  return {
    roomId,
    roomName,
    title: activeMeeting?.title || buildMeetingTitle(roomName),
    activeMeeting,
    isLeader: self?.groupRole === GROUP_ROLE_LEADER,
    memberCount: members.length,
    participants,
  }
}

async function startRealMeeting({ meeting }) {
  // Đã có phiên đang diễn ra: tham gia phiên đó, không tạo thêm
  if (meeting.activeMeeting) {
    return toJoinedMeeting(
      meeting.activeMeeting,
      meeting.roomId,
      String(meeting.activeMeeting.createdBy) === getCurrentUserId(),
    )
  }

  try {
    const payload = await requestStudyGroupApi(
      `/api/study-groups/${encodePathId(meeting.roomId)}/meetings`,
      { method: 'POST', body: { title: meeting.title } },
    )
    return toJoinedMeeting(payload?.data ?? {}, meeting.roomId, true)
  } catch (error) {
    // Người khác vừa mở phiên họp: lấy phiên đó và tham gia thay vì báo lỗi
    const isAlreadyActive =
      error instanceof ApiError &&
      error.errorCode === ERROR_MEETING_ALREADY_ACTIVE
    if (isAlreadyActive) {
      const active = await fetchActiveMeeting(meeting.roomId)
      if (active) {
        return toJoinedMeeting(
          active,
          meeting.roomId,
          String(active.createdBy) === getCurrentUserId(),
        )
      }
    }
    throw error
  }
}

async function endRealMeeting({ meeting }) {
  try {
    const payload = await requestStudyGroupApi(
      `/api/study-groups/${encodePathId(meeting.roomId)}/meetings/${encodePathId(meeting.meetingId)}/end`,
      { method: 'POST' },
    )
    return payload?.data ?? null
  } catch (error) {
    // Phiên đã được kết thúc trước đó (ví dụ bởi Trưởng nhóm): coi như đã xong
    const isAlreadyEnded =
      error instanceof ApiError &&
      error.errorCode === ERROR_MEETING_ALREADY_ENDED
    if (isAlreadyEnded) return null
    throw error
  }
}

export function fetchSimulatedMeeting(roomId) {
  return USE_MOCK_API ? fetchMockMeeting(roomId) : fetchRealMeeting(roomId)
}

export function startSimulatedMeeting({ meeting }) {
  return USE_MOCK_API
    ? startMockMeeting({ meeting })
    : startRealMeeting({ meeting })
}

export function endSimulatedMeeting({ meeting }) {
  return USE_MOCK_API ? endMockMeeting({ meeting }) : endRealMeeting({ meeting })
}