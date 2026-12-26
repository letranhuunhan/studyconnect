import { API_BASE_URL, ApiError, getAuthSession } from "./authApi";

export const DELETE_WINDOW_MS = 15 * 60 * 1000;

export const GROUP_CHAT_ENDPOINTS = {
  messages: (groupId) =>
    `/api/study-groups/${encodeURIComponent(groupId)}/messages`,
  deleteMessage: (groupId, messageId) =>
    `/api/study-groups/${encodeURIComponent(groupId)}/messages/${encodeURIComponent(messageId)}`,
};

function buildHeaders(includeJson = true) {
  const headers = {};
  if (includeJson) {
    headers["Content-Type"] = "application/json";
  }
  const session = getAuthSession?.();
  const token = session?.accessToken || session?.token;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function getStatusMessage(status, fallback) {
  switch (status) {
    case 401:
      return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
    case 403:
      return "Bạn không có quyền thực hiện thao tác này.";
    case 404:
      return "Không tìm thấy nhóm hoặc tin nhắn.";
    case 409:
    case 422:
      return "Tin nhắn đã quá thời hạn 15 phút để xóa.";
    default:
      return status >= 500
        ? "Máy chủ đang gặp sự cố. Vui lòng thử lại sau."
        : fallback;
  }
}

async function requestEnvelope(path, init, fallbackMessage) {
  const baseUrl = String(API_BASE_URL || "").replace(/\/+$/, "");

  let res;
  try {
    res = await fetch(`${baseUrl}${path}`, init);
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    throw new ApiError(
      "Không có kết nối mạng hoặc không thể kết nối tới máy chủ.",
      { status: 0, errorCode: "NETWORK_ERROR" }
    );
  }

  let payload = null;
  try {
    payload = await res.json();
  } catch (parseErr) {
    void parseErr;
  }

  const errorCode =
    payload?.errorCode ||
    payload?.error_code ||
    payload?.code ||
    (res.ok ? undefined : `HTTP_${res.status}`);

  if (!res.ok) {
    const message =
      payload?.message ||
      payload?.detail ||
      getStatusMessage(res.status, fallbackMessage);
    throw new ApiError(message, { status: res.status, errorCode });
  }

  if (payload && typeof payload.success === "boolean" && !payload.success) {
    throw new ApiError(payload.message || fallbackMessage, {
      status: res.status,
      errorCode: errorCode || "API_ERROR",
    });
  }

  return payload?.data ?? payload;
}

export function canDeleteWithin15Minutes(createdAt, nowMs = Date.now()) {
  if (!createdAt) return false;
  const createdMs = new Date(createdAt).getTime();
  if (Number.isNaN(createdMs)) return false;
  const elapsed = nowMs - createdMs;
  return elapsed >= 0 && elapsed <= DELETE_WINDOW_MS;
}

export function getRemainingDeleteSeconds(createdAt, nowMs = Date.now()) {
  if (!createdAt) return 0;
  const createdMs = new Date(createdAt).getTime();
  if (Number.isNaN(createdMs)) return 0;
  const remainingMs = DELETE_WINDOW_MS - (nowMs - createdMs);
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
}

export function fetchGroupMessages(groupId, signal) {
  return requestEnvelope(
    GROUP_CHAT_ENDPOINTS.messages(groupId),
    { method: "GET", headers: buildHeaders(false), signal },
    "Không thể tải lịch sử chat nhóm."
  );
}

export function sendGroupMessage(groupId, content, signal) {
  return requestEnvelope(
    GROUP_CHAT_ENDPOINTS.messages(groupId),
    {
      method: "POST",
      headers: buildHeaders(true),
      body: JSON.stringify({ content }),
      signal,
    },
    "Gửi tin nhắn thất bại."
  );
}

export function deleteGroupMessage(groupId, messageId, signal) {
  return requestEnvelope(
    GROUP_CHAT_ENDPOINTS.deleteMessage(groupId, messageId),
    {
      method: "DELETE",
      headers: buildHeaders(false),
      signal,
    },
    "Xóa tin nhắn thất bại."
  );
}
