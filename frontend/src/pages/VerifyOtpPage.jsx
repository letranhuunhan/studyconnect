import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  ApiError,
  getPendingOtpEmail,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_TTL_SECONDS,
  resendOtp,
  savePendingOtpEmail,
  verifyOtp,
} from '../services/authApi'

const OTP_LENGTH = 6
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function formatSeconds(totalSeconds) {
  const safe = Math.max(0, totalSeconds)
  const minutes = Math.floor(safe / 60)
  const seconds = safe % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export default function VerifyOtpPage() {
  const location = useLocation()
  const navigate = useNavigate()

  const initialEmail =
    location.state?.email || getPendingOtpEmail() || ''
  const initialNotice = location.state?.message || ''

  const [email, setEmail] = useState(initialEmail)
  const [isEditingEmail, setIsEditingEmail] = useState(!initialEmail)
  const [otpDigits, setOtpDigits] = useState(Array(OTP_LENGTH).fill(''))
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(OTP_TTL_SECONDS)
  const [resendCooldown, setResendCooldown] = useState(
    OTP_RESEND_COOLDOWN_SECONDS,
  )
  const [failedAttempts, setFailedAttempts] = useState(0)
  const [isAttemptsExceeded, setIsAttemptsExceeded] = useState(false)
  const [isAlreadyVerified, setIsAlreadyVerified] = useState(false)

  const [infoMessage, setInfoMessage] = useState(initialNotice)
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [isVerifying, setIsVerifying] = useState(false)
  const [isResending, setIsResending] = useState(false)

  const inputRefs = useRef([])
  const redirectTimerRef = useRef(null)

  useEffect(() => {
    const interval = window.setInterval(() => {
      setOtpSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0))
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0))
    }, 1000)

    return () => {
      window.clearInterval(interval)
    }
  }, [])

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        window.clearTimeout(redirectTimerRef.current)
      }
    }
  }, [])

  const otpCode = otpDigits.join('')
  const isOtpExpired = otpSecondsLeft === 0
  const canResend = resendCooldown === 0 && !isResending && !successMessage

  const handleDigitChange = (index, rawValue) => {
    let digitsOnly = rawValue.replace(/\D/g, '')
    // Ô đã có số mà gõ thêm 1 số -> ghi đè bằng số mới gõ, không đẩy sang ô kế tiếp
    const current = otpDigits[index]
    if (current && digitsOnly.length === 2) {
      digitsOnly = digitsOnly[0] === current ? digitsOnly[1] : digitsOnly[0]
    }
    if (!digitsOnly) {
      setOtpDigits((prev) => {
        const next = [...prev]
        next[index] = ''
        return next
      })
      if (errorMessage) setErrorMessage('')
      return
    }

    setOtpDigits((prev) => {
      const next = [...prev]
      for (let offset = 0; offset < digitsOnly.length && index + offset < OTP_LENGTH; offset += 1) {
        next[index + offset] = digitsOnly[offset]
      }
      return next
    })

    const nextFocusIndex = Math.min(index + digitsOnly.length, OTP_LENGTH - 1)
    inputRefs.current[nextFocusIndex]?.focus()
    if (errorMessage) setErrorMessage('')
  }

  const handleDigitKeyDown = (index, event) => {
    if (event.key === 'Backspace' && !otpDigits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus()
    } else if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault()
      inputRefs.current[index - 1]?.focus()
    } else if (event.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      event.preventDefault()
      inputRefs.current[index + 1]?.focus()
    }
  }

  const handlePaste = (event) => {
    event.preventDefault()
    const pasted = event.clipboardData
      .getData('text')
      .replace(/\D/g, '')
      .slice(0, OTP_LENGTH)

    if (!pasted) return

    const nextDigits = Array(OTP_LENGTH).fill('')
    for (let i = 0; i < pasted.length; i += 1) {
      nextDigits[i] = pasted[i]
    }
    setOtpDigits(nextDigits)
    const focusIndex = Math.min(pasted.length, OTP_LENGTH - 1)
    inputRefs.current[focusIndex]?.focus()
    if (errorMessage) setErrorMessage('')
  }

  const handleVerifySubmit = async (event) => {
    event.preventDefault()
    setErrorMessage('')
    setInfoMessage('')

    const normalizedEmail = email.trim().toLowerCase()
    if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
      setErrorMessage('Vui lòng nhập email trường hợp lệ để xác thực.')
      setIsEditingEmail(true)
      return
    }

    if (!/^\d{6}$/.test(otpCode)) {
      setErrorMessage('Vui lòng nhập đủ 6 chữ số của mã OTP.')
      return
    }

    if (isOtpExpired) {
      setErrorMessage('Mã OTP đã hết hạn. Vui lòng bấm "Gửi lại mã" để nhận mã mới.')
      return
    }

    if (isAttemptsExceeded) {
      setErrorMessage('Bạn đã vượt quá số lần thử cho mã OTP này. Vui lòng yêu cầu mã mới.')
      return
    }

    setIsVerifying(true)
    try {
      const response = await verifyOtp({
        email: normalizedEmail,
        otp: otpCode,
      })

      const verifiedMsg =
        response?.message || 'Xác thực email thành công.'
      setSuccessMessage(`${verifiedMsg} Đang chuyển sang trang Đăng nhập...`)

      redirectTimerRef.current = window.setTimeout(() => {
        navigate('/login', {
          replace: true,
          state: {
            email: normalizedEmail,
            verifiedMessage: verifiedMsg,
          },
        })
      }, 1600)
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.errorCode === 'OTP_INVALID') {
          const nextFailed = failedAttempts + 1
          setFailedAttempts(nextFailed)
          const remaining = Math.max(0, OTP_MAX_ATTEMPTS - nextFailed)
          setErrorMessage(
            remaining > 0
              ? `${error.message} (Còn khoảng ${remaining}/${OTP_MAX_ATTEMPTS} lần thử.)`
              : `${error.message} Hãy bấm "Gửi lại mã" để nhận mã mới.`,
          )
        } else if (
          error.errorCode === 'OTP_EXPIRED' ||
          error.errorCode === 'OTP_INVALID_OR_EXPIRED'
        ) {
          setOtpSecondsLeft(0)
          setErrorMessage(error.message)
        } else if (error.errorCode === 'OTP_ATTEMPTS_EXCEEDED') {
          setIsAttemptsExceeded(true)
          setErrorMessage(error.message)
        } else if (error.errorCode === 'EMAIL_ALREADY_VERIFIED') {
          setIsAlreadyVerified(true)
          setErrorMessage(error.message)
        } else {
          setErrorMessage(error.message)
        }
      } else {
        setErrorMessage('Không thể xác thực OTP lúc này. Vui lòng thử lại.')
      }
    } finally {
      setIsVerifying(false)
    }
  }

  const handleResendOtp = async () => {
    if (!canResend) return
    setErrorMessage('')
    setInfoMessage('')

    const normalizedEmail = email.trim().toLowerCase()
    if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
      setErrorMessage('Vui lòng nhập email trường hợp lệ trước khi gửi lại mã.')
      setIsEditingEmail(true)
      return
    }

    setIsResending(true)
    try {
      const response = await resendOtp({ email: normalizedEmail })
      savePendingOtpEmail(normalizedEmail)
      setIsEditingEmail(false)
      setOtpDigits(Array(OTP_LENGTH).fill(''))
      setOtpSecondsLeft(OTP_TTL_SECONDS)
      setResendCooldown(OTP_RESEND_COOLDOWN_SECONDS)
      setFailedAttempts(0)
      setIsAttemptsExceeded(false)
      setIsAlreadyVerified(false)
      setInfoMessage(
        response?.message ||
          'Đã gửi lại mã xác thực mới. Vui lòng kiểm tra email.',
      )
      inputRefs.current[0]?.focus()
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.errorCode === 'OTP_RESEND_COOLDOWN') {
          setResendCooldown(OTP_RESEND_COOLDOWN_SECONDS)
        } else if (error.errorCode === 'EMAIL_ALREADY_VERIFIED') {
          setIsAlreadyVerified(true)
        }
        setErrorMessage(error.message)
      } else {
        setErrorMessage('Không thể gửi lại mã OTP. Vui lòng thử lại sau.')
      }
    } finally {
      setIsResending(false)
    }
  }

  return (
    <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-6 flex items-center gap-3.5">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Xác thực OTP
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Nhập mã 6 chữ số đã gửi về email trường của bạn
          </p>
        </div>
      </div>

      {successMessage && (
        <div
          role="status"
          className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-2">
              <p className="font-medium">{successMessage}</p>
              <Link
                to="/login"
                state={{ email: email.trim().toLowerCase() }}
                className="inline-block text-xs font-semibold underline underline-offset-2"
              >
                Chuyển đến Đăng nhập ngay
              </Link>
            </div>
          </div>
        </div>
      )}

      {infoMessage && !successMessage && (
        <div
          role="status"
          className="mb-5 rounded-xl border border-indigo-200 bg-indigo-50 p-3.5 text-sm text-indigo-800 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-200"
        >
          {infoMessage}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-1.5">
              <p className="font-medium">{errorMessage}</p>
              {isAlreadyVerified && (
                <Link
                  to="/login"
                  state={{ email: email.trim().toLowerCase() }}
                  className="inline-block text-xs font-semibold underline underline-offset-2"
                >
                  Đi tới trang Đăng nhập
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      <form onSubmit={handleVerifySubmit} noValidate className="space-y-5">
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label
              htmlFor="otp-email"
              className="text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Email xác thực
            </label>
            {!isEditingEmail && email && (
              <button
                type="button"
                onClick={() => setIsEditingEmail(true)}
                className="text-xs font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
              >
                Đổi email
              </button>
            )}
          </div>

          {isEditingEmail ? (
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="otp-email"
                type="email"
                placeholder="22120001@student.hcmus.edu.vn"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value)
                  if (errorMessage) setErrorMessage('')
                }}
                disabled={isVerifying || Boolean(successMessage)}
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>
          ) : (
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100">
              <Mail className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <span className="truncate">{email}</span>
            </div>
          )}
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <label
              htmlFor="otp-digit-0"
              className="text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Mã OTP (6 chữ số)
            </label>
            <span
              className={[
                'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium',
                isOtpExpired
                  ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
              ].join(' ')}
            >
              <Clock className="h-3.5 w-3.5" />
              {isOtpExpired
                ? 'Đã hết hạn'
                : `Hiệu lực: ${formatSeconds(otpSecondsLeft)}`}
            </span>
          </div>

          <div
            className="grid grid-cols-6 gap-2.5"
            onPaste={handlePaste}
          >
            {otpDigits.map((digit, index) => (
              <input
                key={index}
                id={`otp-digit-${index}`}
                ref={(el) => {
                  inputRefs.current[index] = el
                }}
                type="text"
                inputMode="numeric"
                autoComplete={index === 0 ? 'one-time-code' : 'off'}
                maxLength={6}
                aria-label={`Chữ số OTP thứ ${index + 1}`}
                value={digit}
                onChange={(event) => handleDigitChange(index, event.target.value)}
                onKeyDown={(event) => handleDigitKeyDown(index, event)}
                disabled={isVerifying || Boolean(successMessage)}
                className={[
                  'h-12 w-full rounded-xl border bg-white text-center text-lg font-semibold tracking-widest text-slate-900 transition-colors focus:outline-none focus:ring-2 dark:bg-slate-800/80 dark:text-white',
                  errorMessage
                    ? 'border-red-400 focus:border-red-500 focus:ring-red-500/20 dark:border-red-500/80'
                    : 'border-slate-300 focus:border-indigo-500 focus:ring-indigo-500/20 dark:border-slate-700 dark:focus:border-indigo-400',
                ].join(' ')}
              />
            ))}
          </div>

          {isOtpExpired && !successMessage && (
            <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
              Mã OTP hiện tại đã hết hiệu lực. Hãy bấm &ldquo;Gửi lại mã&rdquo; bên dưới để nhận mã mới.
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={
            isVerifying ||
            Boolean(successMessage) ||
            isOtpExpired ||
            isAttemptsExceeded
          }
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400 dark:focus:ring-offset-slate-900"
        >
          {isVerifying ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Đang xác thực...</span>
            </>
          ) : (
            <span>Xác nhận mã OTP</span>
          )}
        </button>
      </form>

      <div className="mt-5 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm dark:border-slate-800 dark:bg-slate-800/50">
        <span className="text-slate-600 dark:text-slate-300">
          Chưa nhận được mã?
        </span>
        <button
          type="button"
          onClick={handleResendOtp}
          disabled={!canResend}
          className="inline-flex items-center gap-1.5 font-semibold text-indigo-600 transition-colors hover:text-indigo-500 disabled:cursor-not-allowed disabled:text-slate-400 dark:text-indigo-400 dark:hover:text-indigo-300 dark:disabled:text-slate-500"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isResending ? 'animate-spin' : ''}`}
          />
          {isResending ? (
            <span>Đang gửi lại...</span>
          ) : resendCooldown > 0 ? (
            <span>Gửi lại mã ({resendCooldown}s)</span>
          ) : (
            <span>Gửi lại mã</span>
          )}
        </button>
      </div>

      <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-5 text-sm dark:border-slate-800">
        <Link
          to="/register"
          className="font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
        >
          Quay lại Đăng ký
        </Link>
        <Link
          to="/login"
          className="font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
        >
          Về trang Đăng nhập
        </Link>
      </div>
    </section>
  )
}
