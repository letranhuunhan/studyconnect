import { ApiError, getAuthSession } from './authApi'
import { MOCK_ROOMS, USE_MOCK_API } from './roomApi'
import { encodePathId, requestStudyGroupApi } from './studyGroupHttp'

// Chế độ thật dùng API T-29 (docs/api-contract):
//   GET  /api/study-groups/{group_id}/meetings/active
//   POST /api/study-groups/{group_id}/meetings                    (body: { title })
//   POST /api/study-groups/{group_id}/meetings/{meeting_id}/end   (chỉ người tạo hoặc Trưởng nhóm)
// [BR-16] [FR-CALL-04] Video call chỉ mô phỏng giao diện, không truyền media thực tế
const MOCK_DELAY_MS = 300
const MAX_MEETING_TITLE_LENGTH = 200 // khớp CreateMeetingRequest (backend)

const MOCK_PARTICIPANTS = [
  { userId: 'member-001', fullName: 'Nguyễn Minh Khoa', isHost: true, isMicOn: true, isCameraOn: true, isSharingScreen: false, isHandRaised: false },
  { userId: 'member-002', fullName: 'Trần Thị Bình', isHost: false, isMicOn: true, isCameraOn: true, isSharingScreen: false, isHandRaised: false },
  { userId: 'member-003', fullName: 'Lê Hoàng Cường', isHost: false, isMicOn: true, isCameraOn: false, isSharingScreen: false, isHandRaised: false },
  { userId: 'member-004', fullName: 'Phạm Đức Dũng', isHost: false, isMicOn: false, isCameraOn: true, isSharingScreen: false, isHandRaised: false },
]

// Kịch bản mô phỏng: các thành viên khác đổi trạng thái theo thời gian họp (xếp theo atSecond tăng dần)
const MOCK_MEETING_SCRIPT = [
  { atSecond: 6, userId: 'member-002', patch: { isHandRaised: true } },
  { atSecond: 12, userId: 'member-003', patch: { isMicOn: false } },
  { atSecond: 18, userId: 'member-002', patch: { isHandRaised: false } },
  { atSecond: 18, userId: 'member-004', patch: { isCameraOn: false } },
  { atSecond: 25, userId: 'member-001', patch: { isSharingScreen: true } },
  { atSecond: 45, userId: 'member-001', patch: { isSharingScreen: false } },
]

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function applyMeetingScript(participants, elapsedSeconds) {
  return participants.map((participant) => {
    const patch = MOCK_MEETING_SCRIPT.filter(
      (event) =>
        event.userId === participant.userId && event.atSecond <= elapsedSeconds,
    ).reduce((merged, event) => ({ ...merged, ...event.patch }), {})
    return { ...participant, ...patch }
  })
}
function getCurrentUserId() {
  const session = getAuthSession()
  return String(session?.user?.userId ?? session?.user?.id ?? '')
}

function buildParticipants(hostName) {
  return MOCK_PARTICIPANTS.map((participant, index) =>
    index === 0 && hostName ? { ...participant, fullName: hostName } : participant,
  )
}

// ---------------- Chế độ Mock ----------------
async function fetchMockMeeting(roomId) {
  await wait(MOCK_DELAY_MS)
  if (!getAuthSession()) {
    throw new ApiError('Bạn cần đăng nhập để vào phòng họp.', {
      status: 401,
      errorCode: 'UNAUTHORIZED',
    })
  }

  const room = MOCK_ROOMS.find((item) => item.id === roomId)
  if (!room) {
    throw new ApiError('Không tìm thấy phòng học.', {
      status: 404,
      errorCode: 'GROUP_NOT_FOUND',
    })
  }

  return {
    meetingId: `meeting-${room.id}`,
    roomId: room.id,
    roomName: room.name,
    title: `Họp nhóm: ${room.name}`,
    activeMeeting: null,
    participants: buildParticipants(room.leaderName),
  }
}

async function startMockMeeting({ meeting }) {
  await wait(MOCK_DELAY_MS)
  return {
    meetingId: meeting.meetingId,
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
// [BR-16] Backend chỉ lưu phiên họp; danh sách người tham gia và trạng thái mic/camera vẫn là mô phỏng
async function fetchRealMeeting(roomId) {
  if (!getAuthSession()) {
    throw new ApiError('Bạn cần đăng nhập để vào phòng họp.', {
      status: 401,
      errorCode: 'UNAUTHORIZED',
    })
  }

  const id = encodePathId(roomId)
  const [detail, active] = await Promise.all([
    requestStudyGroupApi(`/api/study-groups/${id}`),
    requestStudyGroupApi(`/api/study-groups/${id}/meetings/active`),
  ])
  const room = detail?.data ?? {}
  const roomName = room.name || 'Phòng học'
  const activeMeeting = active?.data ?? null

  return {
    roomId,
    roomName,
    title:
      activeMeeting?.title ||
      `Họp nhóm: ${roomName}`.slice(0, MAX_MEETING_TITLE_LENGTH),
    activeMeeting,
    participants: buildParticipants(activeMeeting?.createdByName || room.leaderName),
  }
}

async function startRealMeeting({ meeting }) {
  // Đã có phiên họp đang diễn ra: tham gia phiên đó, không tạo thêm (backend trả 409 nếu tạo trùng)
  if (meeting.activeMeeting) {
    const { meetingId, startedAt, createdBy } = meeting.activeMeeting
    return {
      meetingId,
      roomId: meeting.roomId,
      startedAt,
      isOwner: String(createdBy) === getCurrentUserId(),
    }
  }

  const payload = await requestStudyGroupApi(
    `/api/study-groups/${encodePathId(meeting.roomId)}/meetings`,
    { method: 'POST', body: { title: meeting.title } },
  )
  const created = payload?.data ?? {}
  return {
    meetingId: created.meetingId,
    roomId: meeting.roomId,
    startedAt: created.startedAt,
    isOwner: true,
  }
}

async function endRealMeeting({ meeting }) {
  // Chỉ người tạo phiên họp (hoặc Trưởng nhóm) được kết thúc; người khác chỉ rời khỏi giao diện
  if (!meeting?.isOwner) return null
  const payload = await requestStudyGroupApi(
    `/api/study-groups/${encodePathId(meeting.roomId)}/meetings/${encodePathId(meeting.meetingId)}/end`,
    { method: 'POST' },
  )
  return payload?.data ?? null
}

export function fetchSimulatedMeeting(roomId) {
  return USE_MOCK_API ? fetchMockMeeting(roomId) : fetchRealMeeting(roomId)
}

export function startSimulatedMeeting({ meeting }) {
  return USE_MOCK_API ? startMockMeeting({ meeting }) : startRealMeeting({ meeting })
}

export function endSimulatedMeeting({ meeting }) {
  return USE_MOCK_API ? endMockMeeting({ meeting }) : endRealMeeting({ meeting })
}
