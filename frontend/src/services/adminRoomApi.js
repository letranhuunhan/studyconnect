import { API_BASE_URL, ApiError, clearAuthSession, getAuthSession } from './authApi'
import { ROOM_STATUS } from './roomApi'

// Khớp router backend: backend/app/modules/admin_groups/controller.py
const ADMIN_GROUPS_PATH = '/api/admin/study-groups'

async function requestAdminApi(path, { method = 'GET', body } = {}) {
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
      'Không thể kết nối tới máy chủ. Hãy kiểm tra Backend đã chạy chưa.',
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
    if (response.status === 401) clearAuthSession()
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

/** GET /api/admin/study-groups?status=... (mặc định: Pending Approval) */
export async function fetchAdminRooms({
  status = ROOM_STATUS.PENDING_APPROVAL,
} = {}) {
  const query = new URLSearchParams({ status })
  const payload = await requestAdminApi(
    `${ADMIN_GROUPS_PATH}?${query.toString()}`,
  )
  return payload?.data?.items ?? []
}

/** POST /api/admin/study-groups/{groupId}/approve  { note } */
export async function approveAdminRoom({ groupId, note }) {
  const trimmedNote = note?.trim()
  const payload = await requestAdminApi(
    `${ADMIN_GROUPS_PATH}/${encodeURIComponent(groupId)}/approve`,
    {
      method: 'POST',
      body: trimmedNote ? { note: trimmedNote } : undefined,
    },
  )
  return payload?.data
}

/** POST /api/admin/study-groups/{groupId}/reject  { rejection_reason } */
export async function rejectAdminRoom({ groupId, reason }) {
  const trimmedReason = reason?.trim()
  // [FR-GROUP-04] Từ chối phòng bắt buộc phải có lý do
  if (!trimmedReason) {
    throw new ApiError('Bắt buộc nhập lý do khi từ chối phòng học.', {
      status: 400,
      errorCode: 'REJECTION_REASON_REQUIRED',
    })
  }

  const payload = await requestAdminApi(
    `${ADMIN_GROUPS_PATH}/${encodeURIComponent(groupId)}/reject`,
    {
      method: 'POST',
      body: { rejection_reason: trimmedReason },
    },
  )
  return payload?.data
}