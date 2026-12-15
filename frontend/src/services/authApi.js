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
export const OTP_TTL_SECONDS = 5 * 60
export const OTP_RESEND_COOLDOWN_SECONDS = 60
export const OTP_MAX_ATTEMPTS = 5

const AUTH_TOKEN_KEY = 'studyconnect_access_token'
const AUTH_USER_KEY = 'studyconnect_user'
const DRAFT_PROFILE_KEY = 'studyconnect_draft_profiles'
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

/**
 * Lưu tạm thông tin MSSV và Khoa (OPEN-10) ở trình duyệt cho đến khi Backend mở rộng API /register.
 */
function saveDraftStudentProfile(email, { fullName, studentId, faculty }) {
  if (typeof window === 'undefined' || !email) return
  try {
    const raw = window.localStorage.getItem(DRAFT_PROFILE_KEY)
    const profiles = raw ? JSON.parse(raw) : {}
    profiles[email.toLowerCase()] = {
      fullName: fullName || '',
      studentId: studentId || '',
      faculty: faculty || '',
    }
    window.localStorage.setItem(DRAFT_PROFILE_KEY, JSON.stringify(profiles))
  } catch {
    // Bỏ qua nếu localStorage bị giới hạn
  }
}

function getDraftStudentProfile(identifier) {
  if (typeof window === 'undefined' || !identifier) return null
  try {
    const raw = window.localStorage.getItem(DRAFT_PROFILE_KEY)
    if (!raw) return null
    const profiles = JSON.parse(raw)
    const normalized = identifier.trim().toLowerCase()
    if (profiles[normalized]) {
      return { email: normalized, ...profiles[normalized] }
    }
    const matchedEntry = Object.entries(profiles).find(
      ([, profile]) =>
        profile?.studentId?.trim().toLowerCase() === normalized,
    )
    if (matchedEntry) {
      return { email: matchedEntry[0], ...matchedEntry[1] }
    }
    return null
  } catch {
    return null
  }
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
 * POST /api/auth/register
 * Khớp RegisterRequest trong backend/app/modules/auth/schemas.py:
 * { email, full_name, password }
 */
export async function registerUser({
  email,
  fullName,
  password,
  studentId,
  faculty,
}) {
  const normalizedEmail = email.trim().toLowerCase()
  const trimmedName = fullName.trim()

  // TODO: Khi Backend bổ sung student_id và faculty vào RegisterRequest (OPEN-10),
  // thêm 2 trường đó trực tiếp vào payload gửi lên API.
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
          full_name: trimmedName,
          password,
        },
      })

  saveDraftStudentProfile(normalizedEmail, {
    fullName: trimmedName,
    studentId: studentId?.trim(),
    faculty: faculty?.trim(),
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

/**
 * TODO: Thay bằng API thật (ví dụ POST /api/auth/login) khi Backend triển khai endpoint đăng nhập.
 * Hiện tại backend/app/modules/auth/controller.py mới có /register, /verify-otp và /resend-otp.
 */
export async function mockLoginUser({ identifier, password }) {
  await new Promise((resolve) => setTimeout(resolve, 450))

  const normalized = identifier.trim()
  if (!normalized || password.length < 8) {
    throw new ApiError('Thông tin đăng nhập hoặc mật khẩu không chính xác.', {
      status: 401,
      errorCode: 'INVALID_CREDENTIALS',
    })
  }

  const draft = getDraftStudentProfile(normalized)
  const isEmail = normalized.includes('@')
  const resolvedEmail =
    draft?.email ||
    (isEmail
      ? normalized.toLowerCase()
      : `${normalized.toLowerCase()}@${ALLOWED_EMAIL_DOMAINS[0] || 'student.hcmus.edu.vn'}`)

  return {
    success: true,
    message: 'Đăng nhập thành công (dữ liệu mô phỏng — đang chờ API Backend).',
    data: {
      accessToken: `mock-jwt-token-${Date.now()}`,
      tokenType: 'Bearer',
      user: {
        userId: 'mock-user-001',
        email: resolvedEmail,
        fullName: draft?.fullName || 'Sinh viên StudyConnect',
        studentId: draft?.studentId || (!isEmail ? normalized.toUpperCase() : 'Chưa cập nhật'),
        faculty: draft?.faculty || 'Công nghệ Thông tin',
        role: 'Student',
        status: 'Active',
      },
    },
  }
}

export async function loginUser({ identifier, password }) {
  if (USE_MOCK_API) return mockLoginUser({ identifier, password })

  // Backend chỉ nhận email (LoginRequest.email). Nếu người dùng nhập MSSV,
  // thử tra email từ hồ sơ nháp đã lưu lúc đăng ký trên trình duyệt này.
  const normalized = identifier.trim()
  let email = normalized.toLowerCase()
  if (!normalized.includes('@')) {
    const draftEmail = getDraftStudentProfile(normalized)?.email
    if (!draftEmail) {
      throw new ApiError(
        'Hiện chỉ đăng nhập được bằng email trường. Vui lòng nhập email thay cho MSSV.',
        { status: 400, errorCode: 'STUDENT_ID_LOGIN_UNSUPPORTED' },
      )
    }
    email = draftEmail.trim().toLowerCase()
  }

  // POST /api/auth/login  { email, password } -> { access_token, token_type, user }
  const result = await requestJson('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  })

  const data = result?.data || {}
  const user = data.user || {}
  const draft = getDraftStudentProfile(user.email || email)
  return {
    ...result,
    data: {
      accessToken: data.access_token,
      tokenType: data.token_type || 'bearer',
      user: {
        userId: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        status: user.status,
        facultyId: user.faculty_id,
        studentId: draft?.studentId || 'Chưa cập nhật',
        faculty: draft?.faculty || '',
      },
    },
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

export function getAuthSession() {
  if (typeof window === 'undefined') return null
  const accessToken = window.localStorage.getItem(AUTH_TOKEN_KEY)
  const rawUser = window.localStorage.getItem(AUTH_USER_KEY)
  if (!accessToken || !rawUser) return null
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
