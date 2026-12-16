const ACCESS_TOKEN_STORAGE_KEY = 'studyconnect_access_token'

function getApiBaseUrl() {
  const rawUrl = import.meta.env.VITE_API_BASE_URL
  if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.trim() === '') {
    throw new Error('Thiếu cấu hình VITE_API_BASE_URL trong môi trường.')
  }
  return rawUrl.trim().replace(/\/+$/, '')
}

function buildAuthHeaders() {
  const headers = { 'Content-Type': 'application/json' }
  const token = localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY)
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }
  return headers
}

function normalizeNotification(item, index) {
  return {
    id: item?.id ?? item?.notificationId ?? `notif-${index}`,
    title: item?.title || 'Thông báo mới',
    message: item?.message || item?.content || '',
    createdAt: item?.createdAt || item?.created_at || '',
    isRead: Boolean(item?.isRead ?? item?.is_read ?? false),
    link: item?.link || item?.targetUrl || null,
  }
}

export async function fetchNotifications(signal) {
  const baseUrl = getApiBaseUrl()
  const res = await fetch(`${baseUrl}/api/notifications`, {
    method: 'GET',
    headers: buildAuthHeaders(),
    signal,
  })

  if (!res.ok) {
    throw new Error(`Không thể tải thông báo (${res.status}).`)
  }

  const json = await res.json()
  const rawList = Array.isArray(json)
    ? json
    : Array.isArray(json?.data)
      ? json.data
      : Array.isArray(json?.data?.items)
        ? json.data.items
        : []

  return rawList.map(normalizeNotification)
}

export async function markNotificationAsRead(notificationId, signal) {
  const baseUrl = getApiBaseUrl()
  const res = await fetch(
    `${baseUrl}/api/notifications/${encodeURIComponent(notificationId)}/read`,
    {
      method: 'PATCH',
      headers: buildAuthHeaders(),
      signal,
    },
  )

  if (!res.ok) {
    throw new Error('Cập nhật trạng thái thông báo thất bại.')
  }
}

export async function markAllNotificationsAsRead(signal) {
  const baseUrl = getApiBaseUrl()
  const res = await fetch(`${baseUrl}/api/notifications/read-all`, {
    method: 'PATCH',
    headers: buildAuthHeaders(),
    signal,
  })

  if (!res.ok) {
    throw new Error('Đánh dấu tất cả đã đọc thất bại.')
  }
}