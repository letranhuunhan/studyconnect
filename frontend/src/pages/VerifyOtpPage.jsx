import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AuthAlert, AuthField, AuthHeader, AuthNote } from '../components/AuthUi'
import { AUTH_LINK, AUTH_PRIMARY_BUTTON, formatCountdown } from '../components/authStyles'
import {
  ApiError,
  OTP_LOCKOUT_SECONDS,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_TTL_SECONDS,
  getPendingOtpEmail,
  resendOtp,
  savePendingOtpEmail,
  verifyOtp,
} from '../services/authApi'

// [T-04] Xác thực OTP theo Figma: A03 (nhập mã), A04 (mã sai), A06 (hết hạn),
// A07 (vượt số lần nhập — khóa 5 phút), A08 (đạt giới hạn gửi lại)

const OTP_LENGTH = 6
const INVALID_MESSAGE = 'Mã không đúng hoặc đã hết hạn. Kiểm tra lại hoặc yêu cầu mã mới.'

function secondsUntil(timestamp, now) {
  return Math.max(0, Math.ceil((timestamp - now) / 1000))
}

function BlockedView({ title, message, children }) {
  return (
    <div className="flex flex-col gap-6">
      <AuthHeader eyebrow="Xác thực email" title={title} />
      <AuthAlert title="Không thể tiếp tục">{message}</AuthAlert>
      {children}
    </div>
  )
}

export default function VerifyOtpPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const [email] = useState(() => (location.state?.email || getPendingOtpEmail() || '').trim().toLowerCase())
  const [notice, setNotice] = useState(location.state?.message || '')

  const [now, setNow] = useState(() => Date.now())
  const [expiresAt, setExpiresAt] = useState(() => Date.now() + OTP_TTL_SECONDS * 1000)
  const [cooldownUntil, setCooldownUntil] = useState(() =>
    location.state?.message ? Date.now() + OTP_RESEND_COOLDOWN_SECONDS * 1000 : 0,
  )
  const [lockedUntil, setLockedUntil] = useState(() =>
    location.state?.otpLocked ? Date.now() + OTP_LOCKOUT_SECONDS * 1000 : 0,
  )
  const [isResendLimited, setIsResendLimited] = useState(Boolean(location.state?.resendLimited))
  const [hasExpired, setHasExpired] = useState(false)

  const [otp, setOtp] = useState('')
  const [otpError, setOtpError] = useState('')
  const [actionError, setActionError] = useState('')
  const [isVerifying, setIsVerifying] = useState(false)
  const [isResending, setIsResending] = useState(false)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const secondsLeft = secondsUntil(expiresAt, now)
  const cooldownLeft = secondsUntil(cooldownUntil, now)
  const lockLeft = secondsUntil(lockedUntil, now)
  const isLocked = lockLeft > 0
  const isExpired = hasExpired || (secondsLeft === 0 && !isLocked)

  async function handleVerify(event) {
    event.preventDefault()
    if (!/^\d{6}$/.test(otp)) {
      setOtpError(`Vui lòng nhập đủ ${OTP_LENGTH} chữ số trong email.`)
      return
    }
    setIsVerifying(true)
    setOtpError('')
    setActionError('')
    try {
      const response = await verifyOtp({ email, otp })
      navigate('/login', {
        replace: true,
        state: { email, verifiedMessage: response?.message || 'Xác thực email thành công. Bạn có thể đăng nhập.' },
      })
    } catch (error) {
      const code = error instanceof ApiError ? error.errorCode : ''
      if (code === 'OTP_INVALID' || code === 'OTP_INVALID_OR_EXPIRED') {
        setOtpError(INVALID_MESSAGE)
      } else if (code === 'OTP_EXPIRED') {
        setHasExpired(true)
      } else if (code === 'OTP_ATTEMPTS_EXCEEDED' || code === 'OTP_LOCKED') {
        setLockedUntil(Date.now() + OTP_LOCKOUT_SECONDS * 1000)
      } else if (code === 'EMAIL_ALREADY_VERIFIED') {
        navigate('/login', { replace: true, state: { email, verifiedMessage: 'Email đã được xác thực. Bạn có thể đăng nhập.' } })
        return
      } else {
        setActionError(error?.message || 'Không thể xác thực lúc này. Vui lòng thử lại.')
      }
      setIsVerifying(false)
    }
  }

  async function handleResend() {
    setIsResending(true)
    setActionError('')
    setNotice('')
    try {
      const response = await resendOtp({ email })
      savePendingOtpEmail(email)
      setOtp('')
      setOtpError('')
      setHasExpired(false)
      setLockedUntil(0)
      setExpiresAt(Date.now() + OTP_TTL_SECONDS * 1000)
      setCooldownUntil(Date.now() + OTP_RESEND_COOLDOWN_SECONDS * 1000)
      setNotice(response?.message || 'Đã gửi lại mã xác thực.')
    } catch (error) {
      const code = error instanceof ApiError ? error.errorCode : ''
      if (code === 'OTP_RESEND_LIMIT_REACHED') setIsResendLimited(true)
      else if (code === 'OTP_LOCKED' || code === 'OTP_ATTEMPTS_EXCEEDED') {
        // BE trả 429 OTP_LOCKED khi đang bị khóa do nhập sai nhiều lần → hiện màn khóa có đếm ngược
        setLockedUntil(Date.now() + OTP_LOCKOUT_SECONDS * 1000)
      }
      else if (code === 'OTP_RESEND_COOLDOWN') setCooldownUntil(Date.now() + OTP_RESEND_COOLDOWN_SECONDS * 1000)
      else if (code === 'EMAIL_ALREADY_VERIFIED') {
        navigate('/login', { replace: true, state: { email, verifiedMessage: 'Email đã được xác thực. Bạn có thể đăng nhập.' } })
        return
      } else setActionError(error?.message || 'Không thể gửi lại mã. Vui lòng thử lại.')
    } finally {
      setIsResending(false)
    }
  }

  const backToLogin = (
    <div>
      <Link to="/login" className={AUTH_LINK}>
        Về đăng nhập
      </Link>
    </div>
  )
  const changeEmail = (
    <div>
      <Link to="/register" className={AUTH_LINK}>
        Đổi email trường
      </Link>
    </div>
  )

  if (!email) {
    return (
      <BlockedView title="Chưa có email cần xác thực" message="Hãy đăng ký bằng email trường để nhận mã xác thực.">
        <Link to="/register" className={AUTH_PRIMARY_BUTTON}>
          Đăng ký bằng email trường
        </Link>
        {backToLogin}
      </BlockedView>
    )
  }

  if (isResendLimited) {
    return (
      <BlockedView title="Chưa thể gửi lại mã" message="Bạn đã đạt giới hạn gửi lại. Hãy thử lại khi hệ thống cho phép.">
        <button type="button" className={AUTH_PRIMARY_BUTTON} disabled>
          Gửi lại mã
        </button>
        {backToLogin}
      </BlockedView>
    )
  }

  if (isLocked) {
    return (
      <BlockedView title="Đã vượt số lần nhập mã" message="Bạn đã nhập sai quá số lần cho phép.">
        <p className="flex items-baseline gap-2 text-sm font-semibold text-ulc-text dark:text-ulc-dark-text">
          Thử lại sau
          <span className="text-xl font-bold tabular-nums text-ulc-danger dark:text-ulc-dark-danger" aria-live="polite">
            {formatCountdown(lockLeft)}
          </span>
        </p>
        <button type="button" className={AUTH_PRIMARY_BUTTON} disabled>
          Xác nhận email
        </button>
        {backToLogin}
      </BlockedView>
    )
  }

  if (isExpired) {
    return (
      <BlockedView title="Mã xác thực đã hết hạn" message="Thời gian còn lại: 00:00. Mã cũ không còn sử dụng được.">
        {actionError && <AuthAlert>{actionError}</AuthAlert>}
        <button
          type="button"
          className={AUTH_PRIMARY_BUTTON}
          onClick={handleResend}
          disabled={isResending || cooldownLeft > 0}
        >
          {isResending ? 'Đang gửi lại...' : cooldownLeft > 0 ? `Gửi lại mã (${cooldownLeft}s)` : 'Gửi lại mã'}
        </button>
        {changeEmail}
      </BlockedView>
    )
  }

  return (
    <form noValidate onSubmit={handleVerify} className="flex flex-col">
      <AuthHeader
        eyebrow="Xác thực email · Bước 2/2"
        title="Nhập mã xác thực"
        description="Mã OTP đã được gửi đến địa chỉ email trường bạn vừa nhập."
      />

      {notice && (
        <div className="mt-6">
          <AuthAlert tone="success">{notice}</AuthAlert>
        </div>
      )}

      <AuthField
        id="otp-code"
        name="otp"
        className="mt-5"
        label="Mã OTP"
        required
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={OTP_LENGTH}
        placeholder="Nhập mã trong email"
        value={otp}
        onChange={(event) => {
          setOtp(event.target.value.replace(/\D/g, '').slice(0, OTP_LENGTH))
          setOtpError('')
        }}
        error={otpError}
        disabled={isVerifying}
        helper="Mã chỉ có hiệu lực trong thời gian quy định."
      />

      {!otpError && (
        <div className="mt-3 flex items-center justify-between rounded-ulc-control bg-ulc-accent-soft px-3.5 py-2.5 text-[13px] dark:bg-ulc-dark-accent-soft">
          <span className="text-ulc-secondary dark:text-ulc-dark-secondary">Mã hết hạn sau</span>
          <span className="font-bold tabular-nums text-ulc-primary dark:text-ulc-dark-accent" aria-live="off">
            {formatCountdown(secondsLeft)}
          </span>
        </div>
      )}

      {actionError && (
        <div className="mt-3">
          <AuthAlert>{actionError}</AuthAlert>
        </div>
      )}

      <button
        type="submit"
        className={`${AUTH_PRIMARY_BUTTON} mt-5`}
        disabled={isVerifying || Boolean(otpError)}
      >
        {isVerifying ? 'Đang xác nhận...' : 'Xác nhận email'}
      </button>

      <div className="mt-5 flex flex-wrap items-center gap-3 text-sm">
        <button type="button" className={AUTH_LINK} onClick={handleResend} disabled={isVerifying || isResending || cooldownLeft > 0}>
          {isResending ? 'Đang gửi lại...' : cooldownLeft > 0 ? `Gửi lại mã (${cooldownLeft}s)` : 'Gửi lại mã'}
        </button>
        <span className="text-ulc-secondary dark:text-ulc-dark-secondary" aria-hidden="true">
          ·
        </span>
        <Link to="/register" className={AUTH_LINK}>
          Đổi email trường
        </Link>
      </div>

      <div className="mt-5">
        <AuthNote>Hệ thống giới hạn số lần thử và gửi lại mã để bảo vệ tài khoản.</AuthNote>
      </div>
    </form>
  )
}
