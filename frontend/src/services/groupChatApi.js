import {
  API_BASE_URL,
  ApiError,
  buildLoginPath,
  clearAuthSession,
  getAuthSession,
} from './authApi'

export const DELETE_WINDOW_MS = 15 * 60 * 1000

const messagesPath = (groupId) =>
  `/api/study-groups/${encodeURIComponent(groupId)}/messages`

export function getAccessToken() {
  const session = getAuthSession?.()
  return session?.accessToken || session?.token || ''
}

export function redirectToLogin() {
  clearAuthSession()
  const back = window.location.pathname + window.location.search
  window.location.assign(buildLoginPath(back))
}

function getStatusMessage(status, errorCode, fallback) {
  if (errorCode === 'MESSAGE_DELETE_WINDOW_EXPIRED') {
    return 'Tin nhắn đã quá thời hạn 15 phút để thu hồi.'
  }
  if (status === 401)
    return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
  if (status === 403) return 'Bạn không có quyền thực hiện thao tác này.'
  if (status === 404) return 'Không tìm thấy nhóm hoặc tin nhắn.'
  if (status >= 500) return 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau.'
  return fallback
}

async function request(path, { method = 'GET', body, signal } = {}, fallback) {
  const baseUrl = String(API_BASE_URL || '').replace(/\/+$/, '')
  const headers = {}
  if (body) headers['Content-Type'] = 'application/json'
  const token = getAccessToken()
  if (token) headers.Authorization = `Bearer ${token}`

  let res
  try {
    res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      signal,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch (err) {
    if (err?.name === 'AbortError') throw err
    throw new ApiError(
      'Không thể kết nối tới máy chủ. Vui lòng kiểm tra mạng.',
      {
        status: 0,
        errorCode: 'NETWORK_ERROR',
      },
    )
  }

  const payload = await res.json().catch(() => null)

  if (!res.ok || payload?.success === false) {
    const errorCode = payload?.errorCode || `HTTP_${res.status}`
    const serverMessage = payload?.message

    if (res.status === 401) redirectToLogin()

    throw new ApiError(
      serverMessage || getStatusMessage(res.status, errorCode, fallback),
      { status: res.status, errorCode },
    )
  }

  return payload?.data ?? payload
}

/** Server là nơi quyết định cuối cùng; client chỉ dùng để ẩn/hiện nút. */
export function getRemainingDeleteSeconds(
  msg,
  nowMs = Date.now(),
  windowMinutes,
) {
  if (msg?.canDelete === false) return 0
  const createdMs = new Date(msg?.createdAt ?? msg?.created_at).getTime()
  if (Number.isNaN(createdMs)) return 0
  const windowMs = windowMinutes ? windowMinutes * 60 * 1000 : DELETE_WINDOW_MS
  // elapsed âm (đồng hồ client chậm) vẫn hợp lệ, và không hiển thị quá cửa sổ
  const remainingMs = Math.min(windowMs, windowMs - (nowMs - createdMs))
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0
}

export function fetchGroupMessages(groupId, { before, after, signal } = {}) {
  const query = new URLSearchParams()
  if (before) query.set('before', before)
  if (after) query.set('after', after)
  const suffix = query.toString() ? `?${query}` : ''
  return request(
    `${messagesPath(groupId)}${suffix}`,
    { signal },
    'Không thể tải tin nhắn nhóm.',
  )
}

export function sendGroupMessage(groupId, content) {
  return request(
    messagesPath(groupId),
    { method: 'POST', body: { content } },
    'Gửi tin nhắn thất bại.',
  )
}

export function deleteGroupMessage(groupId, messageId) {
  return request(
    `${messagesPath(groupId)}/${encodeURIComponent(messageId)}`,
    { method: 'DELETE' },
    'Thu hồi tin nhắn thất bại.',
  )
}
