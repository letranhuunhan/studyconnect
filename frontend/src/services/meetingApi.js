import { ApiError, getAuthSession } from './authApi'
import { MOCK_ROOMS } from './roomApi'

// TODO(T-29): Thay bằng API thật theo API Contract (bảng simulated_meetings):
//   GET  /api/study-groups/{group_id}/meetings/active            (lấy phiên họp đang diễn ra)
//   POST /api/study-groups/{group_id}/meetings                   (bắt đầu phiên họp; xác nhận lại với T-29)
//   POST /api/study-groups/{group_id}/meetings/{meeting_id}/end  (kết thúc phiên họp)
// Khi nối API thật, startSimulatedMeeting/endSimulatedMeeting cần thêm tham số group_id.
// [BR-16] [FR-CALL-04] Video call chỉ mô phỏng giao diện, không truyền media thực tế
const MOCK_DELAY_MS = 300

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

export async function fetchSimulatedMeeting(roomId) {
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
    participants: MOCK_PARTICIPANTS.map((participant, index) =>
      index === 0 ? { ...participant, fullName: room.leaderName } : participant,
    ),
  }
}

export async function startSimulatedMeeting({ meetingId }) {
  await wait(MOCK_DELAY_MS)
  return { meetingId, status: 'In Progress', startedAt: new Date().toISOString() }
}

export async function endSimulatedMeeting({ meetingId }) {
  await wait(MOCK_DELAY_MS)
  return { meetingId, status: 'Ended', endedAt: new Date().toISOString() }
}