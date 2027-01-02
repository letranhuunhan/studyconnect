// FR-MEMBER-01..04, FR-JOIN-06: Tầng gọi API quản lý thành viên & yêu cầu tham gia nhóm.
import { API_BASE_URL, ApiError, getAuthSession } from "./authApi";

// TODO(T-17): Xác nhận với Nguyên path thực tế theo chuẩn kebab-case số nhiều (/api/study-groups/...).
export const GROUP_MEMBER_ENDPOINTS = {
  members: (groupId) =>
    `/api/study-groups/${encodeURIComponent(groupId)}/members`,
  joinRequests: (groupId) =>
    `/api/study-groups/${encodeURIComponent(groupId)}/join-requests`,
  approveJoinRequest: (groupId, requestId) =>
    `/api/study-groups/${encodeURIComponent(groupId)}/join-requests/${encodeURIComponent(requestId)}/approve`,
  rejectJoinRequest: (groupId, requestId) =>
    `/api/study-groups/${encodeURIComponent(groupId)}/join-requests/${encodeURIComponent(requestId)}/reject`,
  memberRole: (groupId, userId) =>
    `/api/study-groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(userId)}/role`,
  removeMember: (groupId, userId) =>
    `/api/study-groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(userId)}`,
  transferLeadership: (groupId) =>
    `/api/study-groups/${encodeURIComponent(groupId)}/transfer-leadership`,
  leave: (groupId) =>
    `/api/study-groups/${encodeURIComponent(groupId)}/leave`,
};

export const GROUP_ROLES = {
  LEADER: "Leader",
  VICE_LEADER: "ViceLeader",
  MEMBER: "Member",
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
      return "Không tìm thấy nhóm hoặc thành viên yêu cầu.";
    case 409:
      return "Thao tác xung đột với trạng thái hiện tại của nhóm.";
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

  return payload?.data;
}

// FR-MEMBER-01: Lấy danh sách thành viên nhóm.
export function fetchGroupMembers(groupId, signal) {
  return requestEnvelope(
    GROUP_MEMBER_ENDPOINTS.members(groupId),
    { method: "GET", headers: buildHeaders(false), signal },
    "Không thể tải danh sách thành viên."
  );
}

// FR-JOIN-06: Lấy danh sách yêu cầu tham gia chờ duyệt.
export function fetchJoinRequests(groupId, signal) {
  return requestEnvelope(
    GROUP_MEMBER_ENDPOINTS.joinRequests(groupId),
    { method: "GET", headers: buildHeaders(false), signal },
    "Không thể tải danh sách yêu cầu tham gia."
  );
}

// FR-JOIN-06: Duyệt / từ chối yêu cầu xin vào nhóm (<= 3 tham số).
export function processJoinRequest({ groupId, requestId, action, reason }, signal) {
  const isApprove = action === "approve";
  const path = isApprove
    ? GROUP_MEMBER_ENDPOINTS.approveJoinRequest(groupId, requestId)
    : GROUP_MEMBER_ENDPOINTS.rejectJoinRequest(groupId, requestId);

  const init = {
    method: "POST",
    headers: buildHeaders(!isApprove && Boolean(reason)),
    signal,
  };

  if (!isApprove && reason) {
    init.body = JSON.stringify({ reason });
  }

  return requestEnvelope(
    path,
    init,
    isApprove ? "Duyệt yêu cầu thất bại." : "Từ chối yêu cầu thất bại."
  );
}

// FR-MEMBER-02: Bổ nhiệm / gỡ Phó nhóm (<= 3 tham số).
export function updateMemberRole({ groupId, userId, role }, signal) {
  return requestEnvelope(
    GROUP_MEMBER_ENDPOINTS.memberRole(groupId, userId),
    {
      method: "PATCH",
      headers: buildHeaders(true),
      body: JSON.stringify({ groupRole: role }),
      signal,
    },
    "Cập nhật vai trò thành viên thất bại."
  );
}

// Trục xuất thành viên khỏi nhóm (chỉ Trưởng nhóm).
export function removeMember({ groupId, userId }, signal) {
  return requestEnvelope(
    GROUP_MEMBER_ENDPOINTS.removeMember(groupId, userId),
    {
      method: "DELETE",
      headers: buildHeaders(false),
      signal,
    },
    "Trục xuất thành viên thất bại."
  );
}

// FR-MEMBER-03: Chuyển quyền Trưởng nhóm.
export function transferLeadership(groupId, newLeaderId, signal) {
  return requestEnvelope(
    GROUP_MEMBER_ENDPOINTS.transferLeadership(groupId),
    {
      method: "POST",
      headers: buildHeaders(true),
      body: JSON.stringify({ newLeaderId }),
      signal,
    },
    "Chuyển quyền Trưởng nhóm thất bại."
  );
}

// FR-MEMBER-04 / BR-10: Rời nhóm (Trưởng nhóm rời -> backend tự kế nhiệm).
export function leaveGroup(groupId, signal) {
  return requestEnvelope(
    GROUP_MEMBER_ENDPOINTS.leave(groupId),
    {
      method: "POST",
      headers: buildHeaders(true),
      signal,
    },
    "Rời nhóm thất bại."
  );
}
