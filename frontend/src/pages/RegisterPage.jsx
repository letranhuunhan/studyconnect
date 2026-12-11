import {
  AlertCircle,
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  IdCard,
  Loader2,
  Lock,
  Mail,
  User,
  UserPlus,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ALLOWED_EMAIL_DOMAINS,
  ApiError,
  registerUser,
  savePendingOtpEmail,
} from '../services/authApi'

const FACULTY_OPTIONS = [
  'Công nghệ Thông tin',
  'Toán - Tin học',
  'Điện tử - Viễn thông',
  'Vật lý - Vật lý Kỹ thuật',
  'Hóa học',
  'Sinh học - Công nghệ Sinh học',
  'Khoa học & Công nghệ Vật liệu',
  'Môi trường',
  'Địa chất',
  'Khoa học liên ngành',
]

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const STUDENT_ID_REGEX = /^[A-Za-z0-9]{5,20}$/

function getUtf8ByteLength(text) {
  return new TextEncoder().encode(text).length
}

function validateForm(values) {
  const errors = {}
  const fullName = values.fullName.trim()
  const email = values.email.trim().toLowerCase()
  const studentId = values.studentId.trim()
  const faculty = values.faculty.trim()

  if (!fullName) {
    errors.fullName = 'Vui lòng nhập họ và tên.'
  } else if (fullName.length > 150) {
    errors.fullName = 'Họ và tên không được vượt quá 150 ký tự.'
  }

  if (!email) {
    errors.email = 'Vui lòng nhập email trường.'
  } else if (!EMAIL_REGEX.test(email)) {
    errors.email = 'Định dạng email không hợp lệ.'
  } else {
    const domain = email.split('@')[1]
    if (!ALLOWED_EMAIL_DOMAINS.includes(domain)) {
      errors.email = `Email phải thuộc domain trường (${ALLOWED_EMAIL_DOMAINS.map((d) => `@${d}`).join(', ')}).`
    }
  }

  if (!studentId) {
    errors.studentId = 'Vui lòng nhập MSSV.'
  } else if (!STUDENT_ID_REGEX.test(studentId)) {
    errors.studentId = 'MSSV chỉ gồm chữ hoặc số (từ 5 đến 20 ký tự).'
  }

  if (!faculty) {
    errors.faculty = 'Vui lòng chọn khoa.'
  }

  if (!values.password) {
    errors.password = 'Vui lòng nhập mật khẩu.'
  } else if (values.password.length < 8) {
    errors.password = 'Mật khẩu phải có ít nhất 8 ký tự.'
  } else if (getUtf8ByteLength(values.password) > 72) {
    errors.password = 'Mật khẩu không được vượt quá 72 byte UTF-8.'
  }

  if (!values.confirmPassword) {
    errors.confirmPassword = 'Vui lòng nhập lại mật khẩu để xác nhận.'
  } else if (values.confirmPassword !== values.password) {
    errors.confirmPassword = 'Mật khẩu xác nhận không khớp.'
  }

  return errors
}

export default function RegisterPage() {
  const navigate = useNavigate()

  const [formValues, setFormValues] = useState({
    fullName: '',
    email: '',
    studentId: '',
    faculty: '',
    password: '',
    confirmPassword: '',
  })
  const [fieldErrors, setFieldErrors] = useState({})
  const [apiError, setApiError] = useState(null)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleChange = (event) => {
    const { name, value } = event.target
    setFormValues((prev) => ({ ...prev, [name]: value }))
    setFieldErrors((prev) => {
      if (!prev[name]) return prev
      const next = { ...prev }
      delete next[name]
      return next
    })
    if (apiError) setApiError(null)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setApiError(null)

    const errors = validateForm(formValues)
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }

    setIsSubmitting(true)
    try {
      const normalizedEmail = formValues.email.trim().toLowerCase()
      const response = await registerUser({
        email: normalizedEmail,
        fullName: formValues.fullName,
        password: formValues.password,
        studentId: formValues.studentId,
        faculty: formValues.faculty,
      })

      navigate('/verify-otp', {
        state: {
          email: response?.data?.email || normalizedEmail,
          message:
            response?.message ||
            'Đăng ký thành công. Vui lòng kiểm tra email để lấy mã OTP.',
          fromRegister: true,
        },
      })
    } catch (error) {
      if (error instanceof ApiError) {
        setApiError({
          message: error.message,
          errorCode: error.errorCode,
        })
      } else {
        setApiError({
          message: 'Đã xảy ra lỗi không mong muốn. Vui lòng thử lại.',
          errorCode: 'UNKNOWN_ERROR',
        })
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleGoToPendingOtp = () => {
    const normalizedEmail = formValues.email.trim().toLowerCase()
    savePendingOtpEmail(normalizedEmail)
    navigate('/verify-otp', {
      state: {
        email: normalizedEmail,
        message: 'Email này đang chờ xác thực. Hãy nhập mã OTP hoặc bấm Gửi lại mã.',
        fromRegister: false,
      },
    })
  }

  const inputBaseClass =
    'w-full rounded-xl border bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 dark:bg-slate-800/80 dark:text-slate-100 dark:placeholder:text-slate-500'

  const getInputClass = (fieldName, extraPaddingRight = '') =>
    [
      inputBaseClass,
      extraPaddingRight,
      fieldErrors[fieldName]
        ? 'border-red-400 focus:border-red-500 focus:ring-red-500/20 dark:border-red-500/80'
        : 'border-slate-300 focus:border-indigo-500 focus:ring-indigo-500/20 dark:border-slate-700 dark:focus:border-indigo-400',
    ].join(' ')

  return (
    <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-6 flex items-center gap-3.5">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
          <UserPlus className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Đăng ký tài khoản
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Sử dụng email sinh viên thuộc domain trường để tham gia StudyConnect
          </p>
        </div>
      </div>

      {apiError && (
        <div
          role="alert"
          className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="flex-1 space-y-2">
              <p className="font-medium">{apiError.message}</p>
              {apiError.errorCode === 'EMAIL_VERIFICATION_PENDING' && (
                <button
                  type="button"
                  onClick={handleGoToPendingOtp}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-400"
                >
                  <span>Đi tới trang xác thực OTP ngay</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label
            htmlFor="fullName"
            className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200"
          >
            Họ và tên <span className="text-red-500">*</span>
          </label>
          <div className="relative">
            <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="fullName"
              name="fullName"
              type="text"
              autoComplete="name"
              placeholder="Nguyễn Văn A"
              value={formValues.fullName}
              onChange={handleChange}
              disabled={isSubmitting}
              className={getInputClass('fullName')}
            />
          </div>
          {fieldErrors.fullName && (
            <p className="mt-1 text-xs text-red-600 dark:text-red-400">
              {fieldErrors.fullName}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="email"
            className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200"
          >
            Email trường <span className="text-red-500">*</span>
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder={`22120001@${ALLOWED_EMAIL_DOMAINS[0] || 'student.hcmus.edu.vn'}`}
              value={formValues.email}
              onChange={handleChange}
              disabled={isSubmitting}
              className={getInputClass('email')}
            />
          </div>
          {fieldErrors.email ? (
            <p className="mt-1 text-xs text-red-600 dark:text-red-400">
              {fieldErrors.email}
            </p>
          ) : (
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Domain được chấp nhận:{' '}
              {ALLOWED_EMAIL_DOMAINS.map((domain) => `@${domain}`).join(', ')}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="studentId"
              className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              MSSV <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <IdCard className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="studentId"
                name="studentId"
                type="text"
                placeholder="22120001"
                value={formValues.studentId}
                onChange={handleChange}
                disabled={isSubmitting}
                className={getInputClass('studentId')}
              />
            </div>
            {fieldErrors.studentId && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {fieldErrors.studentId}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="faculty"
              className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Khoa <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <Building2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <select
                id="faculty"
                name="faculty"
                value={formValues.faculty}
                onChange={handleChange}
                disabled={isSubmitting}
                className={getInputClass('faculty')}
              >
                <option value="">-- Chọn khoa --</option>
                {FACULTY_OPTIONS.map((faculty) => (
                  <option key={faculty} value={faculty}>
                    {faculty}
                  </option>
                ))}
              </select>
            </div>
            {fieldErrors.faculty && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {fieldErrors.faculty}
              </p>
            )}
          </div>
        </div>

        <div>
          <label
            htmlFor="password"
            className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200"
          >
            Mật khẩu <span className="text-red-500">*</span>
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Tối thiểu 8 ký tự"
              value={formValues.password}
              onChange={handleChange}
              disabled={isSubmitting}
              className={getInputClass('password', 'pr-11')}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:hover:text-slate-200"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
          {fieldErrors.password && (
            <p className="mt-1 text-xs text-red-600 dark:text-red-400">
              {fieldErrors.password}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="confirmPassword"
            className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200"
          >
            Xác nhận mật khẩu <span className="text-red-500">*</span>
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="confirmPassword"
              name="confirmPassword"
              type={showConfirmPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Nhập lại mật khẩu"
              value={formValues.confirmPassword}
              onChange={handleChange}
              disabled={isSubmitting}
              className={getInputClass('confirmPassword', 'pr-11')}
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              aria-label={
                showConfirmPassword
                  ? 'Ẩn mật khẩu xác nhận'
                  : 'Hiện mật khẩu xác nhận'
              }
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:hover:text-slate-200"
            >
              {showConfirmPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
          {fieldErrors.confirmPassword && (
            <p className="mt-1 text-xs text-red-600 dark:text-red-400">
              {fieldErrors.confirmPassword}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400 dark:focus:ring-offset-slate-900"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Đang tạo tài khoản...</span>
            </>
          ) : (
            <span>Đăng ký &amp; Nhận mã OTP</span>
          )}
        </button>
      </form>

      <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-5 text-sm dark:border-slate-800">
        <span className="text-slate-500 dark:text-slate-400">
          Đã có tài khoản?
        </span>
        <Link
          to="/login"
          className="font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
        >
          Đăng nhập ngay
        </Link>
      </div>
    </section>
  )
}
