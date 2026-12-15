import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  UserCheck,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  ApiError,
  clearAuthSession,
  getAuthSession,
  loginUser,
  saveAuthSession,
} from '../services/authApi'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const STUDENT_ID_REGEX = /^[A-Za-z0-9]{5,20}$/

function validateLoginForm(values) {
  const errors = {}
  const identifier = values.identifier.trim()

  if (!identifier) {
    errors.identifier = 'Vui lòng nhập email trường hoặc MSSV.'
  } else if (identifier.includes('@')) {
    if (!EMAIL_REGEX.test(identifier)) {
      errors.identifier = 'Định dạng email không hợp lệ.'
    }
  } else if (!STUDENT_ID_REGEX.test(identifier)) {
    errors.identifier = 'MSSV chỉ gồm chữ hoặc số (từ 5 đến 20 ký tự).'
  }

  if (!values.password) {
    errors.password = 'Vui lòng nhập mật khẩu.'
  } else if (values.password.length < 8) {
    errors.password = 'Mật khẩu phải có ít nhất 8 ký tự.'
  }

  return errors
}

export default function LoginPage() {
  const location = useLocation()
  const verifiedMessage = location.state?.verifiedMessage || ''
  const prefilledEmail = location.state?.email || ''

  const [session, setSession] = useState(() => getAuthSession())
  const [formValues, setFormValues] = useState({
    identifier: prefilledEmail,
    password: '',
  })
  const [fieldErrors, setFieldErrors] = useState({})
  const [apiError, setApiError] = useState('')
  const [loginNotice, setLoginNotice] = useState('')
  const [showPassword, setShowPassword] = useState(false)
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
    if (apiError) setApiError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setApiError('')
    setLoginNotice('')

    const errors = validateLoginForm(formValues)
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }

    setIsSubmitting(true)
    try {
      const rawIdentifier = formValues.identifier.trim()
      const response = await loginUser({
        identifier: rawIdentifier.includes('@')
          ? rawIdentifier.toLowerCase()
          : rawIdentifier,
        password: formValues.password,
      })

      const nextSession = {
        accessToken: response?.data?.accessToken,
        user: response?.data?.user,
      }
      saveAuthSession(nextSession)
      setSession(nextSession)
      setLoginNotice(response?.message || 'Đăng nhập thành công.')
      setFormValues((prev) => ({ ...prev, password: '' }))
    } catch (error) {
      if (error instanceof ApiError) {
        setApiError(error.message)
      } else {
        setApiError('Đăng nhập thất bại. Vui lòng thử lại.')
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleLogout = () => {
    clearAuthSession()
    setSession(null)
    setLoginNotice('')
  }

  if (session?.user) {
    return (
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-6 flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
            <UserCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
              Bạn đã đăng nhập
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Phiên đăng nhập đã được lưu trong localStorage
            </p>
          </div>
        </div>

        {loginNotice && (
          <div
            role="status"
            className="mb-5 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{loginNotice}</span>
          </div>
        )}

        <dl className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm dark:border-slate-800 dark:bg-slate-800/50">
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500 dark:text-slate-400">Họ và tên</dt>
            <dd className="font-medium text-slate-900 dark:text-white">
              {session.user.fullName}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500 dark:text-slate-400">Email</dt>
            <dd className="truncate font-medium text-slate-900 dark:text-white">
              {session.user.email}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500 dark:text-slate-400">MSSV</dt>
            <dd className="font-medium text-slate-900 dark:text-white">
              {session.user.studentId}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500 dark:text-slate-400">Khoa</dt>
            <dd className="font-medium text-slate-900 dark:text-white">
              {session.user.faculty}
            </dd>
          </div>
          <div className="flex justify-between gap-4 border-t border-slate-200 pt-3 dark:border-slate-700">
            <dt className="text-slate-500 dark:text-slate-400">Token</dt>
            <dd className="max-w-[200px] truncate font-mono text-xs text-slate-700 dark:text-slate-300">
              {session.accessToken}
            </dd>
          </div>
        </dl>

        <button
          type="button"
          onClick={handleLogout}
          className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <LogOut className="h-4 w-4" />
          <span>Đăng xuất</span>
        </button>
      </section>
    )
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
    <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-6 flex items-center gap-3.5">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
          <LogIn className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Đăng nhập
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Truy cập cộng đồng học tập StudyConnect
          </p>
        </div>
      </div>

      {verifiedMessage && (
        <div
          role="status"
          className="mb-5 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{verifiedMessage} Bạn có thể đăng nhập ngay bây giờ.</span>
        </div>
      )}

      <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Backend chưa có endpoint <code>POST /api/auth/login</code> — form hiện dùng hàm{' '}
          <strong>mockLoginUser</strong> và lưu phiên đăng nhập vào <code>localStorage</code>.
        </span>
      </div>

      {apiError && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{apiError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label
            htmlFor="identifier"
            className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200"
          >
            Email trường hoặc MSSV <span className="text-red-500">*</span>
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="identifier"
              name="identifier"
              type="text"
              autoComplete="username"
              placeholder="22120001@student.hcmus.edu.vn hoặc 22120001"
              value={formValues.identifier}
              onChange={handleChange}
              disabled={isSubmitting}
              className={getInputClass('identifier')}
            />
          </div>
          {fieldErrors.identifier && (
            <p className="mt-1 text-xs text-red-600 dark:text-red-400">
              {fieldErrors.identifier}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="login-password"
            className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200"
          >
            Mật khẩu <span className="text-red-500">*</span>
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Nhập mật khẩu của bạn"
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

        <button
          type="submit"
          disabled={isSubmitting}
          className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400 dark:focus:ring-offset-slate-900"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Đang đăng nhập...</span>
            </>
          ) : (
            <span>Đăng nhập</span>
          )}
        </button>
      </form>

      <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-5 text-sm dark:border-slate-800">
        <Link
          to="/register"
          className="font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
        >
          Chưa có tài khoản? Đăng ký
        </Link>
        <Link
          to="/verify-otp"
          className="text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
        >
          Xác thực OTP
        </Link>
      </div>
    </section>
  )
}
