import { ArrowRight, Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import campusBg from '../assets/hcmus-campus.jpg'
import hcmusLogoTransparent from '../assets/hcmus-logo-transparent.png'
import {
  ApiError,
  clearAuthSession,
  getAuthSession,
  isSafeRedirectPath,
  loginUser,
  resendOtp,
  saveAuthSession,
  savePendingOtpEmail,
} from '../services/authApi'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function resolveSafeRedirect(location) {
  const queryRedirect = new URLSearchParams(location.search).get('redirect')
  const candidate = queryRedirect || location.state?.redirectTo || location.state?.from || ''
  return isSafeRedirectPath(candidate) ? candidate : '/rooms'
}

function validate({ email, password }) {
  const errors = {}
  const normalized = email.trim()
  if (!normalized) errors.email = 'Vui lòng nhập email trường.'
  else if (!EMAIL_REGEX.test(normalized)) errors.email = 'Email không đúng định dạng.'
  if (!password) errors.password = 'Vui lòng nhập mật khẩu.'
  return errors
}

function HcmusLogoFallback() {
  return (
    <svg
      className="h-full w-full"
      viewBox="0 0 220 200"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Logo Trường Đại học Khoa học Tự nhiên - ĐHQG-HCM"
    >
      <defs>
        <path id="hcmusTopArc" d="M 22,126 A 88,88 0 1,1 198,126" />
      </defs>
      <text
        fill="#163366"
        fontSize="14.5"
        fontWeight="700"
        letterSpacing="0.4"
        fontFamily="Be Vietnam Pro, Arial, sans-serif"
      >
        <textPath href="#hcmusTopArc" startOffset="50%" textAnchor="middle">
          TRƯỜNG ĐẠI HỌC KHOA HỌC TỰ NHIÊN
        </textPath>
      </text>
      <path
        d="M 127,36 L 77,95 C 74,104 82,115 97,118 C 107,120 115,123 121,126 L 127,36 Z"
        fill="#163366"
      />
      <g transform="translate(108, 86)" stroke="#ffffff" strokeWidth="1.5" fill="none">
        <ellipse rx="13" ry="5" transform="rotate(0)" />
        <ellipse rx="13" ry="5" transform="rotate(60)" />
        <ellipse rx="13" ry="5" transform="rotate(120)" />
        <circle cx="0" cy="0" r="2.2" fill="#ffffff" stroke="none" />
      </g>
      <path
        d="M 74,104 C 80,118 96,121 112,125 C 127,129 140,137 148,154"
        fill="none"
        stroke="#163366"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M 75,112 C 83,123 98,126 112,130 C 125,134 136,141 143,154 L 75,154 Z"
        fill="#163366"
      />
      <text
        x="104"
        y="148"
        fill="#ffffff"
        fontSize="13.5"
        fontWeight="700"
        textAnchor="middle"
        letterSpacing="0.5"
        fontFamily="Be Vietnam Pro, Arial, sans-serif"
      >
        KHTN
      </text>
      <text
        x="110"
        y="182"
        fill="#163366"
        fontSize="20"
        fontWeight="700"
        textAnchor="middle"
        letterSpacing="0.8"
        fontFamily="Be Vietnam Pro, Arial, sans-serif"
      >
        ĐHQG-HCM
      </text>
    </svg>
  )
}

function LiquidShell({ children }) {
  const cardRef = useRef(null)
  const [logoFailed, setLogoFailed] = useState(false)

  function handleMouseMove(e) {
    const el = cardRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * 100
    const y = ((e.clientY - rect.top) / rect.height) * 100
    el.style.setProperty('--mouse-x', `${x.toFixed(1)}%`)
    el.style.setProperty('--mouse-y', `${y.toFixed(1)}%`)
  }

  function handleMouseLeave() {
    const el = cardRef.current
    if (!el) return
    el.style.setProperty('--mouse-x', '50%')
    el.style.setProperty('--mouse-y', '20%')
  }

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden text-white">
      <div
        aria-hidden="true"
        className="bg-campus-layer"
        style={{ backgroundImage: `url(${campusBg})` }}
      />
      <div aria-hidden="true" className="dark-overlay-layer" />

      <main className="relative z-10 flex min-h-screen w-full items-center justify-center px-4 py-8">
        <section
          ref={cardRef}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          aria-labelledby="loginHeading"
          className="liquid-glass-card"
        >
          <div className="liquid-card-content">
            <div className="hcmus-logo-badge">
              {logoFailed ? (
                <HcmusLogoFallback />
              ) : (
                <img
                  src={hcmusLogoTransparent}
                  alt="Logo Trường Đại học Khoa học Tự nhiên - ĐHQG-HCM"
                  onError={() => setLogoFailed(true)}
                  className="h-full w-full object-contain"
                />
              )}
            </div>
            {children}
          </div>
        </section>
      </main>
    </div>
  )
}

function PendingVerificationView({ email, onBack }) {
  const navigate = useNavigate()
  const [isSending, setIsSending] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  async function handleContinue() {
    setIsSending(true)
    setErrorMessage('')
    savePendingOtpEmail(email)
    try {
      const response = await resendOtp({ email })
      navigate('/verify-otp', { state: { email, message: response?.message } })
    } catch (error) {
      if (error instanceof ApiError && error.errorCode === 'OTP_RESEND_COOLDOWN') {
        navigate('/verify-otp', { state: { email } })
        return
      }
      if (error instanceof ApiError && error.errorCode === 'OTP_LOCKED') {
        navigate('/verify-otp', { state: { email, otpLocked: true } })
        return
      }
      if (error instanceof ApiError && error.errorCode === 'OTP_RESEND_LIMIT_REACHED') {
        navigate('/verify-otp', { state: { email, resendLimited: true } })
        return
      }
      setErrorMessage(error?.message || 'Không thể gửi mã xác thực. Vui lòng thử lại.')
      setIsSending(false)
    }
  }

  return (
    <div className="flex flex-col gap-4 text-center">
      <h1 id="loginHeading" className="text-2xl font-bold tracking-tight text-white">
        Email chưa được xác thực
      </h1>
      <p className="text-sm leading-6 text-white/85">
        Xác thực email trường để hoàn tất đăng ký và đăng nhập.
      </p>
      {errorMessage && (
        <div
          role="alert"
          className="rounded-2xl border border-red-300/40 bg-red-500/20 px-4 py-2.5 text-left text-xs text-red-100"
        >
          {errorMessage}
        </div>
      )}
      <button
        type="button"
        className="btn-liquid-primary mt-1"
        onClick={handleContinue}
        disabled={isSending}
      >
        {isSending ? 'Đang gửi mã...' : 'Tiếp tục xác thực'}
      </button>
      <button
        type="button"
        className="text-sm font-medium text-white/90 underline-offset-4 hover:text-white hover:underline"
        onClick={onBack}
      >
        Về đăng nhập
      </button>
    </div>
  )
}

function LockedAccountView({ onBack }) {
  return (
    <div className="flex flex-col gap-4 text-center">
      <h1 id="loginHeading" className="text-2xl font-bold tracking-tight text-white">
        Tài khoản bị khóa tạm thời
      </h1>
      <p className="text-sm leading-6 text-white/85">
        Tài khoản hiện không thể đăng nhập. Liên hệ quản trị viên nếu bạn cần hỗ trợ.
      </p>
      <button type="button" className="btn-liquid-primary mt-1" onClick={onBack}>
        Về đăng nhập
      </button>
    </div>
  )
}

function SignedInView({ session, redirectTo = '/rooms', onLogout }) {
  const hasCustomRedirect = redirectTo !== '/rooms'
  return (
    <div className="flex flex-col gap-4 text-center">
      <h1 id="loginHeading" className="text-2xl font-bold tracking-tight text-white">
        Bạn đã đăng nhập
      </h1>
      <p className="text-sm leading-6 text-white/85">
        Đang đăng nhập với {session.user?.email || session.user?.fullName || 'tài khoản của bạn'}.
      </p>
      <Link to={redirectTo} className="btn-liquid-primary mt-1 inline-flex items-center justify-center">
        {hasCustomRedirect ? 'Quay lại trang trước' : 'Vào khám phá phòng'}
      </Link>
      <button
        type="button"
        className="text-sm font-medium text-white/90 underline-offset-4 hover:text-white hover:underline"
        onClick={onLogout}
      >
        Đăng xuất
      </button>
    </div>
  )
}

export default function LoginPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const [session, setSession] = useState(getAuthSession)
  const [values, setValues] = useState({ email: location.state?.email || '', password: '' })
  const [rememberMe, setRememberMe] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [notice, setNotice] = useState(location.state?.verifiedMessage || '')
  const [accountState, setAccountState] = useState(null) // null | 'pending' | 'locked'
  const [isSubmitting, setIsSubmitting] = useState(false)

  function handleChange(event) {
    const { name, value } = event.target
    setValues((current) => ({ ...current, [name]: value }))
    setFieldErrors((current) => ({ ...current, [name]: undefined }))
    setFormError('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const errors = validate(values)
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }
    setIsSubmitting(true)
    setFormError('')
    setNotice('')
    try {
      const result = await loginUser({ email: values.email, password: values.password })
      saveAuthSession({ accessToken: result.accessToken, user: result.user })
      navigate(resolveSafeRedirect(location), { replace: true })
    } catch (error) {
      const code = error instanceof ApiError ? error.errorCode : ''
      if (code === 'ACCOUNT_NOT_VERIFIED') setAccountState('pending')
      else if (code === 'ACCOUNT_LOCKED' || code === 'ACCOUNT_INACTIVE') setAccountState('locked')
      else setFormError(error?.message || 'Đăng nhập thất bại. Vui lòng thử lại.')
      setIsSubmitting(false)
    }
  }

  function backToForm() {
    setAccountState(null)
    setValues((current) => ({ ...current, password: '' }))
  }

  if (accountState === 'pending') {
    return (
      <LiquidShell>
        <PendingVerificationView email={values.email.trim().toLowerCase()} onBack={backToForm} />
      </LiquidShell>
    )
  }

  if (accountState === 'locked') {
    return (
      <LiquidShell>
        <LockedAccountView onBack={backToForm} />
      </LiquidShell>
    )
  }

  if (session?.accessToken) {
    return (
      <LiquidShell>
        <SignedInView
          session={session}
          redirectTo={resolveSafeRedirect(location)}
          onLogout={() => {
            clearAuthSession()
            setSession(null)
          }}
        />
      </LiquidShell>
    )
  }

  return (
    <LiquidShell>
      <div className="mb-6 text-center">
        <h1 id="loginHeading" className="text-[26px] font-bold tracking-tight text-white drop-shadow-sm">
          Đăng nhập
        </h1>
      </div>

      {notice && (
        <div
          role="status"
          className="mb-4 rounded-2xl border border-emerald-300/40 bg-emerald-500/20 px-4 py-2.5 text-xs font-medium text-emerald-50"
        >
          {notice}
        </div>
      )}

      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="login-email" className="mb-1.5 ml-1 block text-xs font-medium text-white/95">
            Email trường
          </label>
          <div className="glass-input-wrapper">
            <span className="pointer-events-none absolute left-3.5 flex items-center text-white/75" aria-hidden="true">
              <Mail className="h-[18px] w-[18px]" />
            </span>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="Nhập email trường"
              value={values.email}
              onChange={handleChange}
              disabled={isSubmitting}
              className="glass-input"
              required
            />
          </div>
          {fieldErrors.email && (
            <p role="alert" className="mt-1.5 ml-1 text-xs font-medium text-red-200">
              {fieldErrors.email}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="login-password" className="mb-1.5 ml-1 block text-xs font-medium text-white/95">
            Mật khẩu
          </label>
          <div className="glass-input-wrapper">
            <span className="pointer-events-none absolute left-3.5 flex items-center text-white/75" aria-hidden="true">
              <Lock className="h-[18px] w-[18px]" />
            </span>
            <input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Nhập mật khẩu"
              value={values.password}
              onChange={handleChange}
              disabled={isSubmitting}
              className="glass-input !pr-11"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              aria-pressed={showPassword}
              className="absolute right-2.5 rounded-lg p-1.5 text-white/75 transition-colors hover:bg-white/15 hover:text-white"
            >
              {showPassword ? (
                <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" />
              ) : (
                <Eye className="h-[18px] w-[18px]" aria-hidden="true" />
              )}
            </button>
          </div>
          {fieldErrors.password && (
            <p role="alert" className="mt-1.5 ml-1 text-xs font-medium text-red-200">
              {fieldErrors.password}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between pt-0.5 pb-1 text-[13px]">
          <label className="inline-flex cursor-pointer select-none items-center gap-2 text-white/90 transition-colors hover:text-white">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="glass-checkbox"
            />
            <span>Ghi nhớ đăng nhập</span>
          </label>

          <Link
            to="/forgot-password"
            state={{ email: values.email.trim().toLowerCase() }}
            className="font-medium text-white/95 underline-offset-4 transition-all hover:text-white hover:underline"
          >
            Quên mật khẩu?
          </Link>
        </div>

        {formError && (
          <div
            role="alert"
            className="rounded-2xl border border-red-300/45 bg-red-500/25 px-4 py-2.5 text-xs font-medium text-red-100"
          >
            {formError}
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="btn-liquid-primary flex items-center justify-center gap-2"
        >
          <span>{isSubmitting ? 'Đang xác thực...' : 'Đăng nhập'}</span>
          {isSubmitting && <Loader2 className="h-4 w-4 animate-spin text-slate-900" aria-hidden="true" />}
        </button>
      </form>

      <p className="mt-5 text-center text-[13px] text-white/85">
        Chưa có tài khoản?{' '}
        <Link
          to="/register"
          className="inline-flex items-center gap-1 font-semibold text-white underline-offset-4 hover:underline"
        >
          <span>Đăng ký bằng email trường</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </p>
    </LiquidShell>
  )
}
