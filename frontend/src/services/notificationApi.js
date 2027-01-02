import { API_BASE_URL, getAuthSession } from './authApi'

function getBaseUrl() {
  if (!API_BASE_URL || typeof API_BASE_URL !== 'string' || API_BASE_URL.trim() === '') {
    throw new Error('Thiếu cấu hình API_BASE_URL trong authApi.js.')
  }
  return API_BASE_URL.trim().replace(/\/+$/, '')
}

function buildAuthHeaders() {
  const headers = { 'Content-Type': 'application/json' }
  const session = getAuthSession?.()
  const token =
    session?.accessToken ||
    session?.token ||
    ''

  if (token) {
    headers.Authorization = `Bearer ${token}`
  }
  return headers
}


function normalizeNotification(item, index) {
  return {
    id: item?.notificationId ?? `notif-${index}`,
    title: item?.title || 'Thông báo mới',
    body: item?.body ?? '',
    linkUrl: item?.linkUrl ?? null,
    isRead: Boolean(item?.isRead ?? false),
    createdAt: item?.createdAt ?? '',
  }
}

export async function fetchNotifications(signal, { page = 1, limit = 20, isRead } = {}) {
  const baseUrl = getBaseUrl()
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  })
  if (typeof isRead === 'boolean') {
    params.set('is_read', String(isRead))
  }

  const res = await fetch(`${baseUrl}/api/notifications?${params.toString()}`, {
    method: 'GET',
    headers: buildAuthHeaders(),
    signal,
  })

  if (!res.ok) {
    throw new Error(`Không thể tải thông báo (${res.status}).`)
  }

  const json = await res.json()
  const payload = json?.data ?? json
  const rawList = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.items)
      ? payload.items
      : Array.isArray(json?.items)
        ? json.items
        : []

  const listUnreadCount =
    typeof payload?.unreadCount === 'number'
      ? Math.max(0, payload.unreadCount)
      : null

  return {
    items: rawList.map(normalizeNotification),
    unreadCount: listUnreadCount,
  }
}

export async function fetchUnreadNotificationCount(signal, fallbackItems = []) {
  const baseUrl = getBaseUrl()
  try {
    const res = await fetch(`${baseUrl}/api/notifications/unread-count`, {
       method: 'GET',
      headers: buildAuthHeaders(),
      signal,
    })

    if (!res.ok) {
      return fallbackItems.filter((item) => !item.isRead).length
    }

    const json = await res.json()
    const payload = json?.data ?? json
    const count =
      typeof payload === 'number'
        ? payload
        : (payload?.unreadCount ?? payload?.unread_count ?? payload?.count)

    if (typeof count === 'number' && !Number.isNaN(count)) {
      return Math.max(0, count)
    }

    return fallbackItems.filter((item) => !item.isRead).length
  } catch (err) {
    if (err?.name === 'AbortError') throw err
    return fallbackItems.filter((item) => !item.isRead).length
  }
}

export async function markNotificationAsRead(notificationId, signal) {
  const baseUrl = getBaseUrl()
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

  const json = await res.json()
  const payload = json?.data ?? json
  return {
    unreadCount:
      typeof payload?.unreadCount === 'number' ? Math.max(0, payload.unreadCount) : null,
  }
}

export async function markAllNotificationsAsRead(signal) {
  const baseUrl = getBaseUrl()
  const res = await fetch(`${baseUrl}/api/notifications/read-all`, {
    method: 'PATCH',
    headers: buildAuthHeaders(),
    signal,
  })

  if (!res.ok) {
    throw new Error('Đánh dấu tất cả đã đọc thất bại.')
  }

  const json = await res.json()
  const payload = json?.data ?? json
  return {
    updatedCount: Number(payload?.updatedCount ?? 0),
    unreadCount:
      typeof payload?.unreadCount === 'number' ? Math.max(0, payload.unreadCount) : 0,
  }
}

export async function deleteNotification(notificationId, signal) {
  const baseUrl = getBaseUrl()
  const res = await fetch(
    `${baseUrl}/api/notifications/${encodeURIComponent(notificationId)}`,
    {
      method: 'DELETE',
      headers: buildAuthHeaders(),
      signal,
    },
  )

  if (!res.ok) {
    throw new Error('Xóa thông báo thất bại.')
  }

  const json = await res.json()
  const payload = json?.data ?? json
  return {
    unreadCount:
      typeof payload?.unreadCount === 'number' ? Math.max(0, payload.unreadCount) : null,
  }
}

export async function deleteAllNotifications(signal) {
  const baseUrl = getBaseUrl()
  const res = await fetch(`${baseUrl}/api/notifications`, {
    method: 'DELETE',
    headers: buildAuthHeaders(),
    signal,
  })

  if (!res.ok) {
    throw new Error('Xóa tất cả thông báo thất bại.')
  }

  const json = await res.json()
  const payload = json?.data ?? json
  return {
    deletedCount: Number(payload?.deletedCount ?? 0),
    unreadCount:
      typeof payload?.unreadCount === 'number' ? Math.max(0, payload.unreadCount) : 0,
  }
}