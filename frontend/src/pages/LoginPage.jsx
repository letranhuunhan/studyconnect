import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AuthAlert, AuthBadge, AuthField, AuthHeader, ThemeSegment } from '../components/AuthUi'
import { AUTH_LINK, AUTH_PRIMARY_BUTTON } from '../components/authStyles'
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

// [T-04] Màn Đăng nhập theo Figma A01, trạng thái tài khoản A09 (chưa xác thực) và A10 (bị khóa)

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function resolveSafeRedirect(location) {
  const queryRedirect = new URLSearchParams(location.search).get('redirect')
  const candidate = queryRedirect || location.state?.redirectTo || location.state?.from || ''
  // Loại trừ /login, /register, /verify-otp để không quay vòng về trang xác thực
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
      // Mã cũ có thể vẫn còn hiệu lực (đang trong thời gian chờ gửi lại) → vẫn cho sang màn nhập mã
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
    <div className="flex flex-col gap-6">
      <AuthHeader eyebrow="Trạng thái tài khoản" title="Email chưa được xác thực" />
      <div>
        <AuthBadge tone="warning">Chờ xác thực</AuthBadge>
      </div>
      <p className="text-sm leading-6 text-ulc-secondary dark:text-ulc-dark-secondary">
        Xác thực email trường để hoàn tất đăng ký và đăng nhập.
      </p>
      {errorMessage && <AuthAlert title="Không thể tiếp tục">{errorMessage}</AuthAlert>}
      <button type="button" className={AUTH_PRIMARY_BUTTON} onClick={handleContinue} disabled={isSending}>
        {isSending ? 'Đang gửi mã...' : 'Tiếp tục xác thực'}
      </button>
      <div>
        <button type="button" className={AUTH_LINK} onClick={onBack}>
          Về đăng nhập
        </button>
      </div>
    </div>
  )
}

function LockedAccountView({ onBack }) {
  return (
    <div className="flex flex-col gap-6">
      <AuthHeader eyebrow="Trạng thái tài khoản" title="Tài khoản bị khóa tạm thời" />
      <div>
        <AuthBadge tone="danger">Tạm khóa</AuthBadge>
      </div>
      <p className="text-sm leading-6 text-ulc-secondary dark:text-ulc-dark-secondary">
        Tài khoản hiện không thể đăng nhập. Liên hệ quản trị viên nếu bạn cần hỗ trợ.
      </p>
      <button type="button" className={AUTH_PRIMARY_BUTTON} onClick={onBack}>
        Về đăng nhập
      </button>
    </div>
  )
}

function SignedInView({ session, redirectTo = '/rooms', onLogout }) {
  const hasCustomRedirect = redirectTo !== '/rooms'
  return (
    <div className="flex flex-col gap-6">
      <AuthHeader
        eyebrow="Tài khoản sinh viên"
        title="Bạn đã đăng nhập"
        description={`Đang đăng nhập với ${session.user?.email || session.user?.fullName || 'tài khoản của bạn'}.`}
      />
      <Link to={redirectTo} className={AUTH_PRIMARY_BUTTON}>
        {hasCustomRedirect ? 'Quay lại trang trước' : 'Vào khám phá phòng'}
      </Link>
      <div>
        <button type="button" className={AUTH_LINK} onClick={onLogout}>
          Đăng xuất
        </button>
      </div>
    </div>
  )
}

export default function LoginPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const [session, setSession] = useState(getAuthSession)
  const [values, setValues] = useState({ email: location.state?.email || '', password: '' })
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
    return <PendingVerificationView email={values.email.trim().toLowerCase()} onBack={backToForm} />
  }
  if (accountState === 'locked') {
    return <LockedAccountView onBack={backToForm} />
  }
  if (session?.accessToken) {
    return (
      <SignedInView
        session={session}
        redirectTo={resolveSafeRedirect(location)}
        onLogout={() => {
          clearAuthSession()
          setSession(null)
        }}
      />
    )
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="mx-auto flex max-w-[400px] flex-col">
      <AuthHeader eyebrow="Tài khoản sinh viên" title="Đăng nhập" description="Dùng tài khoản đã xác thực bằng email trường." />

      {notice && (
        <div className="mt-6">
          <AuthAlert tone="success">{notice}</AuthAlert>
        </div>
      )}

      <div className="mt-5 flex flex-col gap-[18px]">
        <AuthField
          id="login-email"
          name="email"
          type="email"
          label="Email trường"
          autoComplete="email"
          placeholder="Nhập email trường"
          value={values.email}
          onChange={handleChange}
          error={fieldErrors.email}
          disabled={isSubmitting}
        />
        <AuthField
          id="login-password"
          name="password"
          type="password"
          label="Mật khẩu"
          autoComplete="current-password"
          placeholder="Nhập mật khẩu"
          value={values.password}
          onChange={handleChange}
          error={fieldErrors.password}
          disabled={isSubmitting}
        />
      </div>

      {formError && (
        <div className="mt-[18px]">
          <AuthAlert title="Không thể đăng nhập">{formError}</AuthAlert>
        </div>
      )}

      <button type="submit" className={`${AUTH_PRIMARY_BUTTON} mt-5`} disabled={isSubmitting}>
        {isSubmitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
      </button>

      <p className="mt-5 text-sm text-ulc-secondary dark:text-ulc-dark-secondary">
        Chưa có tài khoản?{' '}
        <Link to="/register" className={AUTH_LINK}>
          Đăng ký bằng email trường <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </p>

      <div className="mt-5">
        <ThemeSegment />
      </div>
    </form>
  )
}
