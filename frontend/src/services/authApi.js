const DEFAULT_API_BASE_URL = 'http://localhost:8000'
const DEFAULT_ALLOWED_DOMAINS = ['student.hcmus.edu.vn', 'hcmus.edu.vn']

// Chế độ giả lập: VITE_USE_MOCK_API=true -> không gọi Backend, mã OTP luôn là 123456.
// Tiện cho thành viên FE chạy thử khi chưa bật Backend/DB.
export const USE_MOCK_API =
  String(import.meta.env.VITE_USE_MOCK_API || '').toLowerCase() === 'true'
export const MOCK_OTP_CODE = '123456'

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL
).replace(/\/+$/, '')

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
 * POST /api/auth/register (API contract mục A1)
 * { email, full_name, password } — student_code / department_id là tùy chọn, form Figma A02 không có.
 */
export async function registerUser({ email, fullName, password }) {
  const normalizedEmail = email.trim().toLowerCase()

  const result = USE_MOCK_API
    ? await mockDelay().then(() => ({
        success: true,
        message: `Đăng ký thành công (giả lập). Mã OTP là ${MOCK_OTP_CODE}.`,
        data: { email: normalizedEmail, status: 'Pending Verification' },
      }))
    : await requestJson('/api/auth/register', {
        method: 'POST',
        body: {
          email: normalizedEmail,
          full_name: fullName.trim(),
          password,
        },
      })

  savePendingOtpEmail(normalizedEmail)
  return result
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
}

// [NFR-SEC-02] Các trang xác thực không bao giờ là đích quay lại sau khi đăng nhập
export const AUTH_PAGE_PATHS = ['/login', '/register', '/verify-otp']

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
}
