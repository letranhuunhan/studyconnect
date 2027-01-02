const DEFAULT_API_BASE_URL = 'http://localhost:8000'
const DEFAULT_ALLOWED_DOMAINS = ['student.hcmus.edu.vn', 'hcmus.edu.vn']

// Chế độ giả lập: VITE_USE_MOCK_API=true -> không gọi Backend, mã OTP luôn là 123456.
// Tiện cho thành viên FE chạy thử khi chưa bật Backend/DB.
export const USE_MOCK_API =
  String(import.meta.env.VITE_USE_MOCK_API || '').toLowerCase() === 'true'
export const MOCK_OTP_CODE = '123456'

const _configuredApiBase = (
  import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL
).replace(/\/+$/, '')

// Khi truy cập qua domain tunnel/LAN (không phải localhost/127.0.0.1) mà cấu hình vẫn trỏ về localhost,
// tự chuyển sang cùng origin để đi qua Vite proxy (/api & /socket.io) tới Backend.
const _isLocalBrowser =
  typeof window === 'undefined' ||
  ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname)
const _pointsToLocalBackend =
  /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(_configuredApiBase)

export const API_BASE_URL =
  !_isLocalBrowser && _pointsToLocalBackend
    ? window.location.origin
    : _configuredApiBase

export const ALLOWED_EMAIL_DOMAINS = (
  import.meta.env.VITE_ALLOWED_EMAIL_DOMAINS || DEFAULT_ALLOWED_DOMAINS.join(',')
)
  .split(',')
  .map((domain) => domain.trim().toLowerCase())
  .filter(Boolean)

// Khớp cấu hình mặc định trong backend/.env.example
export const OTP_TTL_SECONDS = 2 * 60
export const OTP_RESEND_COOLDOWN_SECONDS = 60
export const OTP_MAX_ATTEMPTS = 5
export const OTP_LOCKOUT_SECONDS = 5 * 60 // OTP_LOCKOUT_MINUTES=5

const AUTH_TOKEN_KEY = 'studyconnect_access_token'
const AUTH_USER_KEY = 'studyconnect_user'
const PENDING_OTP_EMAIL_KEY = 'studyconnect_pending_otp_email'
export const AUTH_SESSION_EVENT = 'studyconnect:auth-changed'

const EPHEMERAL_STORAGE_PREFIXES = [
  'studyconnect_pinned_msgs_',
  'studyconnect_chat_seen_',
]

function notifyAuthSessionChanged() {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new Event(AUTH_SESSION_EVENT))
}

export function subscribeAuthSession(listener) {
  if (typeof window === 'undefined' || typeof listener !== 'function') {
    return () => {}
  }
  const handleStorage = (event) => {
    if (!event?.key || event.key === AUTH_TOKEN_KEY || event.key === AUTH_USER_KEY) {
      listener()
    }
  }
  window.addEventListener(AUTH_SESSION_EVENT, listener)
  window.addEventListener('storage', handleStorage)
  return () => {
    window.removeEventListener(AUTH_SESSION_EVENT, listener)
    window.removeEventListener('storage', handleStorage)
  }
}

export class ApiError extends Error {
  constructor(message, { status = 0, errorCode = 'UNKNOWN_ERROR' } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.errorCode = errorCode
  }
}

const mockDelay = (ms = 450) => new Promise((resolve) => setTimeout(resolve, ms))

async function requestJson(path, { method = 'GET', body, headers = {} } = {}) {
  const url = `${API_BASE_URL}${path}`
  let response

  try {
    response = await fetch(url, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(
      'Không thể kết nối tới máy chủ Backend. Hãy kiểm tra Backend đã chạy (cổng 8000) và đã bật CORS chưa.',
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
    throw new ApiError(
      payload?.message || 'Yêu cầu thất bại. Vui lòng thử lại.',
      {
        status: response.status,
        errorCode: payload?.errorCode || 'HTTP_ERROR',
      },
    )
  }

  return payload
}

export function savePendingOtpEmail(email) {
  if (typeof window === 'undefined') return
  if (email) {
    window.sessionStorage.setItem(PENDING_OTP_EMAIL_KEY, email.trim().toLowerCase())
  } else {
    window.sessionStorage.removeItem(PENDING_OTP_EMAIL_KEY)
  }
}

export function getPendingOtpEmail() {
  if (typeof window === 'undefined') return ''
  return window.sessionStorage.getItem(PENDING_OTP_EMAIL_KEY) || ''
}

/**
 * POST /api/auth/register (FR-AUTH-01, OPEN-10, AC-01)
 * { email, full_name, password, student_code?, department_id?, major? }
 */
export async function registerUser({
  email,
  fullName,
  password,
  studentCode = '',
  departmentId = '',
  major = '',
}) {
  const normalizedEmail = email.trim().toLowerCase()
  const requestBody = {
    email: normalizedEmail,
    full_name: fullName.trim(),
    password,
  }
  if (studentCode.trim()) requestBody.student_code = studentCode.trim()
  if (departmentId.trim()) requestBody.department_id = departmentId.trim()
  if (major.trim()) requestBody.major = major.trim()

  const result = USE_MOCK_API
    ? await mockDelay().then(() => ({
        success: true,
        message: `Đăng ký thành công (giả lập). Mã OTP là ${MOCK_OTP_CODE}.`,
        data: { email: normalizedEmail, status: 'Pending Verification' },
      }))
    : await requestJson('/api/auth/register', {
        method: 'POST',
        body: requestBody,
      })

  savePendingOtpEmail(normalizedEmail)
  return result
}

export async function fetchRegisterDepartments() {
  if (USE_MOCK_API) {
    return [
      { departmentId: '11111111-1111-4111-8111-111111111101', code: 'CNTT', name: 'Công nghệ thông tin' },
      { departmentId: '11111111-1111-4111-8111-111111111102', code: 'TOAN', name: 'Toán - Tin học' },
    ]
  }
  try {
    const res = await fetch(`${API_BASE_URL}/api/study-groups/departments`, {
      headers: { Accept: 'application/json' },
    })
    const payload = await res.json().catch(() => null)
    const list = Array.isArray(payload?.data) ? payload.data : []
    return list.map((d) => ({
      departmentId: String(d.departmentId || d.department_id || d.id || ''),
      code: d.code || '',
      name: d.name || '',
    }))
  } catch {
    return []
  }
}

/**
 * POST /api/auth/verify-otp
 * Khớp VerifyEmailRequest trong backend/app/modules/auth/schemas.py:
 * { email, otp }
 */
export async function verifyOtp({ email, otp }) {
  if (USE_MOCK_API) {
    await mockDelay()
    if (otp.trim() !== MOCK_OTP_CODE) {
      throw new ApiError(`Mã OTP không đúng (chế độ giả lập: ${MOCK_OTP_CODE}).`, {
        status: 400,
        errorCode: 'INVALID_OTP',
      })
    }
    savePendingOtpEmail('')
    return {
      success: true,
      message: 'Xác thực email thành công (giả lập).',
      data: { email: email.trim().toLowerCase(), status: 'Active' },
    }
  }

  const result = await requestJson('/api/auth/verify-otp', {
    method: 'POST',
    body: {
      email: email.trim().toLowerCase(),
      otp: otp.trim(),
    },
  })

  savePendingOtpEmail('')
  return result
}

/**
 * POST /api/auth/resend-otp
 * Khớp ResendOtpRequest trong backend/app/modules/auth/schemas.py:
 * { email }
 */
export async function resendOtp({ email }) {
  if (USE_MOCK_API) {
    await mockDelay(300)
    return {
      success: true,
      message: `Đã gửi lại mã (giả lập: ${MOCK_OTP_CODE}).`,
      data: { email: email.trim().toLowerCase() },
    }
  }
  return requestJson('/api/auth/resend-otp', {
    method: 'POST',
    body: {
      email: email.trim().toLowerCase(),
    },
  })
}

/**
 * POST /api/auth/forgot-password
 * Yêu cầu gửi OTP khôi phục mật khẩu tới email đã kích hoạt.
 */
export async function forgotPassword({ email }) {
  const normalizedEmail = email.trim().toLowerCase()
  if (USE_MOCK_API) {
    await mockDelay(300)
    return {
      success: true,
      message: `Đã gửi mã OTP khôi phục (giả lập: ${MOCK_OTP_CODE}).`,
      data: { email: normalizedEmail },
    }
  }
  return requestJson('/api/auth/forgot-password', {
    method: 'POST',
    body: { email: normalizedEmail },
  })
}

/**
 * POST /api/auth/reset-password
 * Xác thực OTP khôi phục và đặt lại mật khẩu mới.
 */
export async function resetPassword({ email, otp, newPassword }) {
  const normalizedEmail = email.trim().toLowerCase()
  if (USE_MOCK_API) {
    await mockDelay()
    if (otp.trim() !== MOCK_OTP_CODE) {
      throw new ApiError(`Mã OTP không đúng (chế độ giả lập: ${MOCK_OTP_CODE}).`, {
        status: 400,
        errorCode: 'OTP_INVALID',
      })
    }
    return {
      success: true,
      message: 'Đặt lại mật khẩu thành công (giả lập).',
      data: { email: normalizedEmail },
    }
  }
  return requestJson('/api/auth/reset-password', {
    method: 'POST',
    body: {
      email: normalizedEmail,
      otp: otp.trim(),
      newPassword,
    },
  })
}

function normalizeLoginUser(user = {}) {
  const id = user.id || user.userId || null
  return {
    id,
    userId: id,
    email: user.email || '',
    fullName: user.full_name || user.fullName || '',
    role: user.role || 'Student',
    facultyId: user.faculty_id || user.facultyId || null,
    status: user.status || 'Active',
  }
}

/**
 * POST /api/auth/login (API contract mục A4) — chỉ nhận email trường + mật khẩu.
 * Trả { accessToken, user } đã chuẩn hóa; lỗi: INVALID_CREDENTIALS, ACCOUNT_NOT_VERIFIED, ACCOUNT_LOCKED, ACCOUNT_INACTIVE.
 */
export async function loginUser({ email, password }) {
  const normalizedEmail = email.trim().toLowerCase()

  if (USE_MOCK_API) {
    await mockDelay()
    if (password.length < 8) {
      throw new ApiError('Email hoặc mật khẩu không đúng.', { status: 401, errorCode: 'INVALID_CREDENTIALS' })
    }
    return {
      message: 'Đăng nhập thành công (giả lập).',
      accessToken: `mock-jwt-token-${Date.now()}`,
      user: normalizeLoginUser({ id: 'mock-user-001', email: normalizedEmail, full_name: 'Sinh viên StudyConnect' }),
    }
  }

  const payload = await requestJson('/api/auth/login', {
    method: 'POST',
    body: { email: normalizedEmail, password },
  })
  const data = payload?.data || {}
  return {
    message: payload?.message || 'Đăng nhập thành công.',
    accessToken: data.access_token || data.accessToken,
    user: normalizeLoginUser(data.user),
  }
}

export function saveAuthSession({ accessToken, user }) {
  if (typeof window === 'undefined') return
  if (accessToken) {
    window.localStorage.setItem(AUTH_TOKEN_KEY, accessToken)
  }
  if (user) {
    window.localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user))
  }
  notifyAuthSessionChanged()
}

// [NFR-SEC-02] Các trang xác thực không bao giờ là đích quay lại sau khi đăng nhập
export const AUTH_PAGE_PATHS = ['/login', '/register', '/verify-otp', '/forgot-password']

// Đọc `exp` (giây) trong payload JWT; token không phải JWT (mock) thì coi như chưa hết hạn
export function isAccessTokenExpired(accessToken, skewSeconds = 30) {
  try {
    const payloadPart = String(accessToken).split('.')[1]
    if (!payloadPart) return false
    const base64 = payloadPart.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    const payload = JSON.parse(window.atob(padded))
    if (typeof payload?.exp !== 'number') return false
    return payload.exp * 1000 <= Date.now() + skewSeconds * 1000
  } catch {
    return false
  }
}

// Chỉ chấp nhận đường dẫn nội bộ (bắt đầu bằng một dấu /) và không phải trang xác thực
export function isSafeRedirectPath(candidate) {
  if (typeof candidate !== 'string' || !/^\/(?!\/)/.test(candidate)) return false
  const pathname = candidate.split(/[?#]/)[0]
  return !AUTH_PAGE_PATHS.includes(pathname)
}

// Đường dẫn tới trang đăng nhập kèm ?redirect=... để quay lại đúng trang sau khi đăng nhập
export function buildLoginPath(redirectTo) {
  return isSafeRedirectPath(redirectTo) ? `/login?redirect=${encodeURIComponent(redirectTo)}` : '/login'
}

export function getAuthSession() {
  if (typeof window === 'undefined') return null
  const accessToken = window.localStorage.getItem(AUTH_TOKEN_KEY)
  const rawUser = window.localStorage.getItem(AUTH_USER_KEY)
  if (!accessToken || !rawUser) return null
  // Token hết hạn (mặc định 60 phút) thì xóa luôn để không kẹt màn "Bạn đã đăng nhập"
  if (isAccessTokenExpired(accessToken)) {
    clearAuthSession()
    return null
  }
  try {
    return {
      accessToken,
      user: JSON.parse(rawUser),
    }
  } catch {
    return null
  }
}

export function clearAuthSession() {
  if (typeof window === 'undefined') return
  window.localStorage.removeItem(AUTH_TOKEN_KEY)
  window.localStorage.removeItem(AUTH_USER_KEY)
  try {
    window.sessionStorage.removeItem(PENDING_OTP_EMAIL_KEY)
    const keysToRemove = []
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i)
      if (
        key &&
        EPHEMERAL_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))
      ) {
        keysToRemove.push(key)
      }
    }
    keysToRemove.forEach((key) => window.localStorage.removeItem(key))
  } catch {
    // Bỏ qua nếu trình duyệt giới hạn quyền truy cập storage
  }
  notifyAuthSessionChanged()
}

/**
 * POST /api/auth/change-password
 * Đổi mật khẩu cho người dùng đang đăng nhập bằng mật khẩu hiện tại.
 */
export async function changePassword({ currentPassword, newPassword }) {
  if (USE_MOCK_API) {
    await mockDelay(300)
    return {
      success: true,
      message: 'Đổi mật khẩu thành công (giả lập).',
      data: null,
    }
  }
  const session = getAuthSession()
  const token = session?.accessToken || session?.token || ''
  if (!token) {
    throw new ApiError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', {
      status: 401,
      errorCode: 'UNAUTHORIZED',
    })
  }
  const res = await fetch(`${API_BASE_URL}/api/auth/change-password`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ currentPassword, newPassword }),
  })
  const payload = await res.json().catch(() => ({}))
  if (!res.ok || payload?.success === false) {
    if (res.status === 401) clearAuthSession()
    throw new ApiError(payload?.message || 'Đổi mật khẩu thất bại.', {
      status: res.status,
      errorCode: payload?.errorCode || '',
    })
  }
  return payload
}

/** [FR-AUTH-04] Đăng xuất: gọi POST /api/auth/logout đồng bộ và xóa token ở client. */
export async function logoutUser() {
  const session = getAuthSession()
  const token = session?.accessToken || session?.token || ''
  clearAuthSession()
  if (USE_MOCK_API || !token) return
  try {
    await fetch(`${API_BASE_URL}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    })
  } catch {
    // Bỏ qua lỗi mạng khi đã xóa phiên cục bộ
  }
}

/**
 * [NFR-SEC-02] Đồng bộ vai trò & thông tin tài khoản thật từ GET /api/auth/me
 * để ngăn chỉnh sửa localStorage (UI spoofing vai trò Admin).
 */
export async function syncAuthSessionFromServer(signal) {
  const session = getAuthSession()
  const token = session?.accessToken || session?.token || ''
  if (USE_MOCK_API || !token) return session
  try {
    const res = await fetch(`${API_BASE_URL}/api/auth/me`, {
      method: 'GET',
      signal,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    })
    if (res.status === 401 || res.status === 403) {
      clearAuthSession()
      return null
    }
    if (!res.ok) return session
    const payload = await res.json().catch(() => null)
    const serverUser = payload?.data
    if (!serverUser?.id) return session
    const syncedUser = {
      ...(session.user || {}),
      id: String(serverUser.id),
      userId: String(serverUser.id),
      email: serverUser.email || session.user?.email || '',
      fullName: serverUser.full_name || serverUser.fullName || session.user?.fullName || '',
      role: serverUser.role || 'Student',
      facultyId: serverUser.faculty_id ?? serverUser.facultyId ?? null,
      status: serverUser.status || 'Active',
    }
    saveAuthSession({ accessToken: token, user: syncedUser })
    return { accessToken: token, user: syncedUser }
  } catch {
    return session
  }
}
