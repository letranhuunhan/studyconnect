import { API_BASE_URL, ApiError, clearAuthSession, getAuthSession } from './authApi'

/*
 * Hàm gọi API dùng chung (envelope chuẩn docs/api-contract/API_Contract_4_Squads.md mục 1.2):
 *   thành công: { success: true, message, data }
 *   lỗi:        { success: false, errorCode, message, details? }
 * Token lấy từ getAuthSession() (key `studyconnect_access_token`).
 */
export async function requestApi(path, { method = 'GET', body, query } = {}) {
  const session = getAuthSession()
  let url = `${API_BASE_URL}${path}`
  if (query) {
    const params = new URLSearchParams()
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') params.set(key, String(value))
    })
    const queryString = params.toString()
    if (queryString) url += `?${queryString}`
  }

  let response
  try {
    response = await fetch(url, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(session?.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError('Không thể kết nối tới máy chủ. Hãy kiểm tra Backend đã chạy chưa.', {
      status: 0,
      errorCode: 'NETWORK_ERROR',
    })
  }

  let payload
  try {
    payload = await response.json()
  } catch {
    payload = null
  }

  if (!response.ok || payload?.success === false) {
    // [NFR-SEC-02] Token hết hạn/không hợp lệ: xóa ngay để /login không kẹt màn "Bạn đã đăng nhập"
    if (response.status === 401) clearAuthSession()
    const fallbackMessage =
      response.status === 401
        ? 'Phiên đăng nhập đã hết hạn hoặc bạn chưa đăng nhập.'
        : 'Yêu cầu thất bại. Vui lòng thử lại.'
    throw new ApiError(payload?.message || fallbackMessage, {
      status: response.status,
      errorCode: payload?.errorCode || 'HTTP_ERROR',
    })
  }
  return payload
}

export function pathId(value) {
  return encodeURIComponent(value)
}
