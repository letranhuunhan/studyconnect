import { API_BASE_URL, ApiError, clearAuthSession, getAuthSession } from './authApi'

export function encodePathId(value) {
  return encodeURIComponent(String(value ?? '').trim())
}

// Gọi API /api/study-groups/... có gắn Bearer token; lỗi trả về dạng ApiError
export async function requestStudyGroupApi(path, { method = 'GET', body } = {}) {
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
    // Phiên hết hạn: xóa để trang /login không báo "đã đăng nhập" rồi quay lại vòng lặp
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