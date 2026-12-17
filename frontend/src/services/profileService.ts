export const ACCESS_TOKEN_STORAGE_KEY = "studyconnect_access_token";

export interface PrivacySettings {
  show_student_code: boolean;
  show_bio: boolean;
}

export interface DepartmentOption {
  department_id: string;
  name: string;
}

export interface ApiEnvelope<T> {
  success: boolean;
  message?: string | null;
  data: T;
}

export interface MyProfileData {
  id: string;
  full_name: string;
  email: string;
  student_code: string | null;
  department_id: string | null;
  department_name: string | null;
  major: string | null;
  cohort_year: number | null;
  bio: string | null;
  privacy_settings: PrivacySettings;
  departments?: DepartmentOption[];
}

export interface MemberProfileData {
  id: string;
  full_name: string;
  department_name?: string | null;
  major?: string | null;
  cohort_year?: number | null;
  // FR-PROFILE-03: Server không trả key khi bị ẩn; trả null khi chưa cập nhật.
  student_code?: string | null;
  bio?: string | null;
}

export interface UpdateMyProfilePayload {
  full_name: string;
  student_code: string | null;
  department_id: string | null;
  major: string | null;
  cohort_year: number | null;
  bio: string | null;
}

export class ApiError extends Error {
  status: number;
  isNetworkError: boolean;

  constructor(message: string, status: number, isNetworkError = false) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.isNetworkError = isNetworkError;
  }
}

// FR-PROFILE-00: Đọc base URL từ biến môi trường, không hard-code URL trong mã nguồn.
function getApiBaseUrl(): string {
  const rawUrl = import.meta.env.VITE_API_BASE_URL;
  if (!rawUrl || typeof rawUrl !== "string" || rawUrl.trim() === "") {
    throw new ApiError(
      "Thiếu cấu hình VITE_API_BASE_URL trong tệp môi trường (.env).",
      0,
      false
    );
  }
  return rawUrl.trim().replace(/\/+$/, "");
}

function buildHeaders(includeJson = true): Record<string, string> {
  const headers: Record<string, string> = {};
  if (includeJson) {
    headers["Content-Type"] = "application/json";
  }
  const token = localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY);
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  return headers;
}

function getDefaultStatusMessage(status: number, fallback: string): string {
  switch (status) {
    case 401:
      return "Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.";
    case 403:
      return "Bạn không có quyền thực hiện thao tác này.";
    case 404:
      return "Không tìm thấy thông tin hồ sơ yêu cầu.";
    case 409:
      return "Mã số sinh viên đã tồn tại trên hệ thống.";
    default:
      if (status >= 500) {
        return "Máy chủ đang gặp sự cố. Vui lòng thử lại sau.";
      }
      return fallback;
  }
}

async function parseHttpError(
  res: Response,
  fallbackMessage: string
): Promise<never> {
  let serverMessage: string | undefined;

  try {
    const body = (await res.json()) as Partial<ApiEnvelope<unknown>> & {
      detail?: string;
    };
    if (typeof body?.message === "string" && body.message.trim() !== "") {
      serverMessage = body.message.trim();
    } else if (typeof body?.detail === "string" && body.detail.trim() !== "") {
      serverMessage = body.detail.trim();
    }
  } catch (parseErr) {
    // Không nuốt lỗi parse nếu cần chẩn đoán; giữ thông báo mặc định theo HTTP status.
    void parseErr;
  }

  const message =
    res.status === 401 || res.status === 403 || res.status === 404
      ? getDefaultStatusMessage(res.status, serverMessage || fallbackMessage)
      : serverMessage || getDefaultStatusMessage(res.status, fallbackMessage);

  throw new ApiError(message, res.status, false);
}

async function executeRequest<T>(
  path: string,
  init: RequestInit,
  fallbackErrorMessage: string
): Promise<T> {
  const baseUrl = getApiBaseUrl();

  let res: Response;
  try {
    res = await fetch(`${baseUrl}${path}`, init);
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    throw new ApiError(
      "Không có kết nối mạng hoặc không thể kết nối tới máy chủ. Vui lòng kiểm tra lại kết nối.",
      0,
      true
    );
  }

  if (!res.ok) {
    await parseHttpError(res, fallbackErrorMessage);
  }

  const envelope = (await res.json()) as ApiEnvelope<T>;
  // FR-PROFILE-00: Kiểm tra cờ res.success theo chuẩn JSON chung của team.
  if (typeof envelope?.success === "boolean" && !envelope.success) {
    throw new ApiError(
      envelope.message || fallbackErrorMessage,
      res.status,
      false
    );
  }

  return envelope.data;
}

// FR-PROFILE-01: Lấy thông tin hồ sơ cá nhân hiện tại.
export function fetchMyProfile(signal?: AbortSignal): Promise<MyProfileData> {
  return executeRequest<MyProfileData>(
    "/api/users/me",
    {
      method: "GET",
      headers: buildHeaders(false),
      signal,
    },
    "Không thể tải hồ sơ cá nhân."
  );
}

// FR-PROFILE-02: Cập nhật thông tin hồ sơ cá nhân.
export function updateMyProfile(
  payload: UpdateMyProfilePayload,
  signal?: AbortSignal
): Promise<MyProfileData> {
  return executeRequest<MyProfileData>(
    "/api/users/me",
    {
      method: "PUT",
      headers: buildHeaders(true),
      body: JSON.stringify(payload),
      signal,
    },
    "Lưu hồ sơ thất bại."
  );
}

// FR-PROFILE-04: Cập nhật cài đặt quyền riêng tư (show_student_code, show_bio).
export function updateMyPrivacy(
  privacySettings: PrivacySettings,
  signal?: AbortSignal
): Promise<PrivacySettings> {
  return executeRequest<PrivacySettings>(
    "/api/users/me/privacy",
    {
      method: "PATCH",
      headers: buildHeaders(true),
      body: JSON.stringify({ privacy_settings: privacySettings }),
      signal,
    },
    "Cập nhật quyền riêng tư thất bại."
  );
}

// FR-PROFILE-03: Xem hồ sơ thành viên khác (đã được lọc trường riêng tư ở server).
export function fetchMemberProfile(
  userId: string,
  signal?: AbortSignal
): Promise<MemberProfileData> {
  return executeRequest<MemberProfileData>(
    `/api/users/${encodeURIComponent(userId)}`,
    {
      method: "GET",
      headers: buildHeaders(false),
      signal,
    },
    "Không thể tải hồ sơ thành viên."
  );
}
