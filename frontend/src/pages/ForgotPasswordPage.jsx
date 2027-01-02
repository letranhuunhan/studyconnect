import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AuthAlert, AuthField, AuthHeader, AuthNote, ThemeSegment } from '../components/AuthUi'
import {
  AUTH_LINK,
  AUTH_PRIMARY_BUTTON,
  formatCountdown,
} from '../components/authStyles'
import {
  ApiError,
  OTP_LOCKOUT_SECONDS,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_TTL_SECONDS,
  forgotPassword,
  resetPassword,
} from '../services/authApi'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const OTP_LENGTH = 6
const INVALID_OTP_MESSAGE = 'Mã không đúng hoặc đã hết hạn. Kiểm tra lại hoặc yêu cầu mã mới.'

function secondsUntil(timestamp, now) {
  return Math.max(0, Math.ceil((timestamp - now) / 1000))
}

export default function ForgotPasswordPage() {
  const location = useLocation()
  const navigate = useNavigate()

  const [step, setStep] = useState('request') // 'request' | 'reset'
  const [email, setEmail] = useState(() => (location.state?.email || '').trim().toLowerCase())
  const [emailError, setEmailError] = useState('')

  const [otp, setOtp] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')

  const [now, setNow] = useState(() => Date.now())
  const [expiresAt, setExpiresAt] = useState(0)
  const [cooldownUntil, setCooldownUntil] = useState(0)
  const [lockedUntil, setLockedUntil] = useState(0)
  const [hasExpired, setHasExpired] = useState(false)
  const [isResendLimited, setIsResendLimited] = useState(false)

  const [isSending, setIsSending] = useState(false)
  const [isResetting, setIsResetting] = useState(false)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const secondsLeft = secondsUntil(expiresAt, now)
  const cooldownLeft = secondsUntil(cooldownUntil, now)
  const lockLeft = secondsUntil(lockedUntil, now)
  const isLocked = lockLeft > 0
  const isExpired = step === 'reset' && (hasExpired || (expiresAt > 0 && secondsLeft === 0 && !isLocked))

  async function handleRequestOtp(event) {
    event.preventDefault()
    const normalized = email.trim().toLowerCase()
    if (!normalized) {
      setEmailError('Vui lòng nhập email trường.')
      return
    }
    if (!EMAIL_REGEX.test(normalized)) {
      setEmailError('Email không đúng định dạng.')
      return
    }

    setEmail(normalized)
    setEmailError('')
    setActionError('')
    setNotice('')
    setIsSending(true)

    try {
      const response = await forgotPassword({ email: normalized })
      setStep('reset')
      setOtp('')
      setFieldErrors({})
      setHasExpired(false)
      setLockedUntil(0)
      setIsResendLimited(false)
      setExpiresAt(Date.now() + OTP_TTL_SECONDS * 1000)
      setCooldownUntil(Date.now() + OTP_RESEND_COOLDOWN_SECONDS * 1000)
      setNotice(
        response?.message ||
          'Nếu email tồn tại và đã kích hoạt, mã OTP khôi phục mật khẩu đã được gửi.',
      )
    } catch (error) {
      const code = error instanceof ApiError ? error.errorCode : ''
      if (code === 'OTP_RESEND_COOLDOWN') {
        setStep('reset')
        setCooldownUntil(Date.now() + OTP_RESEND_COOLDOWN_SECONDS * 1000)
        setActionError('Vui lòng đợi trước khi yêu cầu gửi lại OTP.')
      } else if (code === 'OTP_LOCKED' || code === 'OTP_ATTEMPTS_EXCEEDED') {
        setStep('reset')
        setLockedUntil(Date.now() + OTP_LOCKOUT_SECONDS * 1000)
      } else if (code === 'OTP_RESEND_LIMIT_REACHED') {
        setStep('reset')
        setIsResendLimited(true)
      } else {
        setActionError(error?.message || 'Không thể gửi mã OTP khôi phục. Vui lòng thử lại.')
      }
    } finally {
      setIsSending(false)
    }
  }

  async function handleResendOtp() {
    setIsSending(true)
    setActionError('')
    setNotice('')
    try {
      const response = await forgotPassword({ email })
      setOtp('')
      setFieldErrors((prev) => ({ ...prev, otp: undefined }))
      setHasExpired(false)
      setLockedUntil(0)
      setExpiresAt(Date.now() + OTP_TTL_SECONDS * 1000)
      setCooldownUntil(Date.now() + OTP_RESEND_COOLDOWN_SECONDS * 1000)
      setNotice(response?.message || 'Đã gửi lại mã OTP khôi phục mật khẩu.')
    } catch (error) {
      const code = error instanceof ApiError ? error.errorCode : ''
      if (code === 'OTP_RESEND_LIMIT_REACHED') {
        setIsResendLimited(true)
      } else if (code === 'OTP_LOCKED' || code === 'OTP_ATTEMPTS_EXCEEDED') {
        setLockedUntil(Date.now() + OTP_LOCKOUT_SECONDS * 1000)
      } else if (code === 'OTP_RESEND_COOLDOWN') {
        setCooldownUntil(Date.now() + OTP_RESEND_COOLDOWN_SECONDS * 1000)
        setActionError('Vui lòng đợi trước khi yêu cầu gửi lại OTP.')
      } else {
        setActionError(error?.message || 'Không thể gửi lại mã OTP. Vui lòng thử lại.')
      }
    } finally {
      setIsSending(false)
    }
  }

  async function handleResetPassword(event) {
    event.preventDefault()
    const errors = {}
    if (!/^\d{6}$/.test(otp.trim())) {
      errors.otp = `Vui lòng nhập đủ ${OTP_LENGTH} chữ số OTP.`
    }
    if (!newPassword || newPassword.length < 8) {
      errors.newPassword = 'Mật khẩu mới cần ít nhất 8 ký tự.'
    } else if (new TextEncoder().encode(newPassword).length > 72) {
      errors.newPassword = 'Mật khẩu mới không được vượt quá 72 byte.'
    }
    if (confirmPassword !== newPassword) {
      errors.confirmPassword = 'Mật khẩu xác nhận không khớp.'
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }

    setIsResetting(true)
    setFieldErrors({})
    setActionError('')
    setNotice('')

    try {
      const response = await resetPassword({
        email,
        otp: otp.trim(),
        newPassword,
      })
      navigate('/login', {
        replace: true,
        state: {
          email,
          verifiedMessage:
            response?.message ||
            'Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới.',
        },
      })
    } catch (error) {
      const code = error instanceof ApiError ? error.errorCode : ''
      if (code === 'OTP_INVALID' || code === 'OTP_INVALID_OR_EXPIRED') {
        setFieldErrors((prev) => ({ ...prev, otp: INVALID_OTP_MESSAGE }))
      } else if (code === 'OTP_EXPIRED') {
        setHasExpired(true)
      } else if (code === 'OTP_ATTEMPTS_EXCEEDED' || code === 'OTP_LOCKED') {
        setLockedUntil(Date.now() + OTP_LOCKOUT_SECONDS * 1000)
      } else {
        setActionError(error?.message || 'Không thể đặt lại mật khẩu lúc này. Vui lòng thử lại.')
      }
      setIsResetting(false)
    }
  }

  return (
    <div className="mx-auto flex max-w-[420px] flex-col">
      <AuthHeader
        eyebrow="Khôi phục mật khẩu"
        title={step === 'request' ? 'Quên mật khẩu' : 'Đặt lại mật khẩu'}
        description={
          step === 'request'
            ? 'Nhập email trường đã kích hoạt để nhận mã OTP khôi phục mật khẩu.'
            : `Nhập mã OTP 6 chữ số đã gửi tới ${email} và mật khẩu mới của bạn.`
        }
      />

      {notice && (
        <div className="mt-6">
          <AuthAlert tone="success">{notice}</AuthAlert>
        </div>
      )}

      {isLocked && (
        <div className="mt-6">
          <AuthAlert title="Chức năng OTP đang tạm khóa">
            Bạn đã nhập sai OTP quá 5 lần. Vui lòng thử lại sau{' '}
            <strong className="tabular-nums">{formatCountdown(lockLeft)}</strong>.
          </AuthAlert>
        </div>
      )}

      {isResendLimited && (
        <div className="mt-6">
          <AuthAlert title="Đã đạt giới hạn gửi lại OTP">
            Bạn đã yêu cầu quá nhiều mã OTP trong 1 giờ. Vui lòng thử lại sau.
          </AuthAlert>
        </div>
      )}

      {step === 'request' ? (
        <form noValidate onSubmit={handleRequestOtp} className="mt-6 flex flex-col gap-5">
          <AuthField
            id="forgot-email"
            name="email"
            type="email"
            label="Email trường"
            autoComplete="email"
            placeholder="mssv@student.hcmus.edu.vn"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              setEmailError('')
              setActionError('')
            }}
            error={emailError}
            disabled={isSending}
          />

          {actionError && <AuthAlert title="Không thể gửi yêu cầu">{actionError}</AuthAlert>}

          <button type="submit" className={AUTH_PRIMARY_BUTTON} disabled={isSending}>
            {isSending ? 'Đang gửi mã OTP...' : 'Gửi mã OTP khôi phục'}
          </button>
        </form>
      ) : (
        <form noValidate onSubmit={handleResetPassword} className="mt-6 flex flex-col gap-[18px]">
          <AuthNote>
            {isExpired ? (
              <span>Mã OTP đã hết hạn (2 phút). Vui lòng bấm gửi lại mã mới.</span>
            ) : (
              <span>
                Mã OTP có hiệu lực trong{' '}
                <strong className="tabular-nums text-ulc-text dark:text-ulc-dark-text">
                  {formatCountdown(secondsLeft)}
                </strong>
                . Tối đa 5 lần nhập sai.
              </span>
            )}
          </AuthNote>

          <AuthField
            id="reset-otp"
            name="otp"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            label="Mã OTP (6 chữ số)"
            placeholder="Nhập 6 chữ số"
            maxLength={OTP_LENGTH}
            value={otp}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '').slice(0, OTP_LENGTH)
              setOtp(digits)
              setFieldErrors((prev) => ({ ...prev, otp: undefined }))
              setActionError('')
            }}
            error={fieldErrors.otp}
            disabled={isResetting || isLocked}
          />

          <AuthField
            id="reset-new-password"
            name="newPassword"
            type="password"
            label="Mật khẩu mới"
            autoComplete="new-password"
            placeholder="Tối thiểu 8 ký tự"
            value={newPassword}
            onChange={(e) => {
              setNewPassword(e.target.value)
              setFieldErrors((prev) => ({ ...prev, newPassword: undefined }))
              setActionError('')
            }}
            error={fieldErrors.newPassword}
            disabled={isResetting || isLocked}
          />

          <AuthField
            id="reset-confirm-password"
            name="confirmPassword"
            type="password"
            label="Xác nhận mật khẩu mới"
            autoComplete="new-password"
            placeholder="Nhập lại mật khẩu mới"
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value)
              setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }))
              setActionError('')
            }}
            error={fieldErrors.confirmPassword}
            disabled={isResetting || isLocked}
          />

          {actionError && <AuthAlert title="Không thể đặt lại mật khẩu">{actionError}</AuthAlert>}

          <button
            type="submit"
            className={AUTH_PRIMARY_BUTTON}
            disabled={isResetting || isLocked || isExpired}
          >
            {isResetting ? 'Đang cập nhật...' : 'Xác nhận đặt lại mật khẩu'}
          </button>

          <button
            type="button"
            className="ulc-btn-secondary w-full"
            disabled={isSending || cooldownLeft > 0 || isLocked || isResendLimited}
            onClick={handleResendOtp}
          >
            {isSending
              ? 'Đang gửi lại...'
              : cooldownLeft > 0
                ? `Gửi lại mã sau ${formatCountdown(cooldownLeft)}`
                : 'Gửi lại mã OTP'}
          </button>

          <div>
            <button
              type="button"
              className={AUTH_LINK}
              onClick={() => {
                setStep('request')
                setActionError('')
                setNotice('')
                setFieldErrors({})
              }}
            >
              Đổi email khác
            </button>
          </div>
        </form>
      )}

      <div className="mt-6 flex items-center justify-between gap-4 text-sm">
        <Link to="/login" className={AUTH_LINK}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Quay lại đăng nhập
        </Link>
      </div>

      <div className="mt-5">
        <ThemeSegment />
      </div>
    </div>
  )
}
