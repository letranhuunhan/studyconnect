import {
  ALLOWED_EMAIL_DOMAINS,
  API_BASE_URL,
  clearAuthSession,
  getAuthSession,
} from "./authApi";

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
  contribution_label?: string | null;
  average_contribution_score?: number | null;
  privacy_settings: PrivacySettings;
  departments?: DepartmentOption[];
}

export interface MemberProfileData {
  id: string;
  full_name: string;
  department_name?: string | null;
  major?: string | null;
  cohort_year?: number | null;
  contribution_label?: string | null;
  average_contribution_score?: number | null;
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

export function getAllowedEmailDomains(): string[] {
  return Array.isArray(ALLOWED_EMAIL_DOMAINS) ? ALLOWED_EMAIL_DOMAINS : [];
}

function getApiBaseUrl(): string {
  const rawUrl = API_BASE_URL || import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";
  return String(rawUrl).trim().replace(/\/+$/, "");
}

function getBearerToken(): string {
  const session = getAuthSession?.();
  if (session?.accessToken) return String(session.accessToken);
  if (session?.token) return String(session.token);
  return localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY) || "";
}

function buildHeaders(includeJson = true): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (includeJson) {
    headers["Content-Type"] = "application/json";
  }
  const token = getBearerToken();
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
  if (res.status === 401) {
    clearAuthSession();
  }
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
  if (typeof envelope?.success === "boolean" && !envelope.success) {
    throw new ApiError(
      envelope.message || fallbackErrorMessage,
      res.status,
      false
    );
  }

  return envelope.data;
}

type RawProfile = Record<string, unknown>;
type RawDept = Record<string, unknown>;

function mapPrivacy(raw: unknown): PrivacySettings {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    show_student_code: Boolean(obj.showStudentCode ?? obj.show_student_code ?? false),
    show_bio: Boolean(obj.showBio ?? obj.show_bio ?? true),
  };
}

function mapDepartments(rawList: unknown): DepartmentOption[] {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .map((item) => {
      const d = (item || {}) as RawDept;
      return {
        department_id: String(d.departmentId ?? d.department_id ?? d.id ?? ""),
        name: String(d.name ?? d.departmentName ?? ""),
      };
    })
    .filter((d) => d.department_id !== "");
}

function mapMyProfile(raw: RawProfile, departments: DepartmentOption[] = []): MyProfileData {
  const departmentId = (raw.departmentId ?? raw.department_id ?? null) as string | null;
  const matchedDept = departments.find((d) => d.department_id === departmentId);
  return {
    id: String(raw.userId ?? raw.id ?? ""),
    full_name: String(raw.fullName ?? raw.full_name ?? ""),
    email: String(raw.email ?? ""),
    student_code: (raw.studentCode ?? raw.student_code ?? null) as string | null,
    department_id: departmentId,
    department_name:
      ((raw.departmentName ?? raw.department_name) as string | null) ??
      matchedDept?.name ??
      null,
    major: (raw.major ?? null) as string | null,
    cohort_year:
      raw.cohortYear !== undefined && raw.cohortYear !== null
        ? Number(raw.cohortYear)
        : raw.cohort_year !== undefined && raw.cohort_year !== null
          ? Number(raw.cohort_year)
          : null,
    bio: (raw.bio ?? null) as string | null,
    contribution_label: (raw.contributionLabel ?? raw.contribution_label ?? null) as string | null,
    average_contribution_score:
      raw.averageContributionScore !== undefined && raw.averageContributionScore !== null
        ? Number(raw.averageContributionScore)
        : raw.average_contribution_score !== undefined && raw.average_contribution_score !== null
          ? Number(raw.average_contribution_score)
          : null,
    privacy_settings: mapPrivacy(raw.privacySettings ?? raw.privacy_settings),
    departments,
  };
}

function mapMemberProfile(raw: RawProfile): MemberProfileData {
  const result: MemberProfileData = {
    id: String(raw.userId ?? raw.id ?? ""),
    full_name: String(raw.fullName ?? raw.full_name ?? ""),
    department_name: (raw.departmentName ?? raw.department_name ?? null) as string | null,
    major: (raw.major ?? null) as string | null,
    cohort_year:
      raw.cohortYear !== undefined && raw.cohortYear !== null
        ? Number(raw.cohortYear)
        : raw.cohort_year !== undefined && raw.cohort_year !== null
          ? Number(raw.cohort_year)
          : null,
    contribution_label: (raw.contributionLabel ?? raw.contribution_label ?? null) as string | null,
    average_contribution_score:
      raw.averageContributionScore !== undefined && raw.averageContributionScore !== null
        ? Number(raw.averageContributionScore)
        : raw.average_contribution_score !== undefined && raw.average_contribution_score !== null
          ? Number(raw.average_contribution_score)
          : null,
  };
  // FR-PROFILE-03: Giữ đúng quy ước ẩn key khi server lược bỏ trường riêng tư
  if (
    Object.prototype.hasOwnProperty.call(raw, "studentCode") ||
    Object.prototype.hasOwnProperty.call(raw, "student_code")
  ) {
    result.student_code = (raw.studentCode ?? raw.student_code ?? null) as string | null;
  }
  if (Object.prototype.hasOwnProperty.call(raw, "bio")) {
    result.bio = (raw.bio ?? null) as string | null;
  }
  return result;
}

// FR-PROFILE-01: Lấy thông tin hồ sơ cá nhân hiện tại + danh sách Khoa.
export async function fetchMyProfile(signal?: AbortSignal): Promise<MyProfileData> {
  const [rawProfile, rawDepts] = await Promise.all([
    executeRequest<RawProfile>(
      "/api/students/profile/me",
      {
        method: "GET",
        headers: buildHeaders(false),
        signal,
      },
      "Không thể tải hồ sơ cá nhân."
    ),
    executeRequest<RawDept[]>(
      "/api/study-groups/departments",
      {
        method: "GET",
        headers: buildHeaders(false),
        signal,
      },
      "Không thể tải danh sách khoa."
    ).catch(() => []),
  ]);
  return mapMyProfile(rawProfile, mapDepartments(rawDepts));
}

// FR-PROFILE-02: Cập nhật thông tin hồ sơ cá nhân.
export async function updateMyProfile(
  payload: UpdateMyProfilePayload,
  signal?: AbortSignal
): Promise<MyProfileData> {
  const raw = await executeRequest<RawProfile>(
    "/api/students/profile/me",
    {
      method: "PUT",
      headers: buildHeaders(true),
      body: JSON.stringify({
        fullName: payload.full_name,
        studentCode: payload.student_code,
        departmentId: payload.department_id,
        major: payload.major,
        cohortYear: payload.cohort_year,
        bio: payload.bio,
      }),
      signal,
    },
    "Lưu hồ sơ thất bại."
  );
  return mapMyProfile(raw);
}

// FR-PROFILE-04: Cập nhật cài đặt quyền riêng tư (show_student_code, show_bio).
export async function updateMyPrivacy(
  privacySettings: PrivacySettings,
  signal?: AbortSignal
): Promise<PrivacySettings> {
  const raw = await executeRequest<Record<string, unknown>>(
    "/api/students/profile/me/privacy",
    {
      method: "PATCH",
      headers: buildHeaders(true),
      body: JSON.stringify({
        privacySettings: {
          showStudentCode: privacySettings.show_student_code,
          showBio: privacySettings.show_bio,
        },
      }),
      signal,
    },
    "Cập nhật quyền riêng tư thất bại."
  );
  return mapPrivacy(raw);
}

// FR-PROFILE-03: Xem hồ sơ thành viên khác (đã được lọc trường riêng tư ở server).
export async function fetchMemberProfile(
  userId: string,
  signal?: AbortSignal
): Promise<MemberProfileData> {
  const raw = await executeRequest<RawProfile>(
    `/api/students/profile/${encodeURIComponent(userId)}`,
    {
      method: "GET",
      headers: buildHeaders(false),
      signal,
    },
    "Không thể tải hồ sơ thành viên."
  );
  return mapMemberProfile(raw);
}
