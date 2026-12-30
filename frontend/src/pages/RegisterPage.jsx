import { ArrowRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AuthAlert, AuthField, AuthHeader } from '../components/AuthUi'
import { AUTH_LINK, AUTH_PRIMARY_BUTTON } from '../components/authStyles'
import {
  ALLOWED_EMAIL_DOMAINS,
  ApiError,
  fetchRegisterDepartments,
  registerUser,
  savePendingOtpEmail,
} from '../services/authApi'

// [T-04] Màn Đăng ký theo Figma A02 (bước 1/2) và lỗi sai miền email A05

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DOMAIN_ERROR = 'Email này không thuộc miền được trường cho phép. Nhập lại email trường.'

function getUtf8ByteLength(text) {
  return new TextEncoder().encode(text).length
}

function validateEmail(rawEmail) {
  const email = rawEmail.trim().toLowerCase()
  if (!email) return 'Vui lòng nhập email trường.'
  if (!EMAIL_REGEX.test(email)) return 'Email không đúng định dạng.'
  if (!ALLOWED_EMAIL_DOMAINS.includes(email.split('@')[1])) return DOMAIN_ERROR
  return undefined
}

function validate(values) {
  const errors = {}
  const emailError = validateEmail(values.email)
  if (emailError) errors.email = emailError

  const fullName = values.fullName.trim()
  if (!fullName) errors.fullName = 'Vui lòng nhập họ và tên.'
  else if (fullName.length > 150) errors.fullName = 'Họ và tên không được vượt quá 150 ký tự.'

  if (!values.password) errors.password = 'Vui lòng tạo mật khẩu.'
  else if (values.password.length < 8) errors.password = 'Mật khẩu phải có ít nhất 8 ký tự.'
  else if (getUtf8ByteLength(values.password) > 72) errors.password = 'Mật khẩu không được vượt quá 72 byte.'

  if (!values.confirmPassword) errors.confirmPassword = 'Vui lòng nhập lại mật khẩu.'
  else if (values.confirmPassword !== values.password) errors.confirmPassword = 'Mật khẩu nhập lại không khớp.'

  return errors
}

export default function RegisterPage() {
  const navigate = useNavigate()
  const [values, setValues] = useState({
    email: '',
    fullName: '',
    studentCode: '',
    departmentId: '',
    major: '',
    password: '',
    confirmPassword: '',
  })
  const [departments, setDepartments] = useState([])
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetchRegisterDepartments().then((list) => {
      if (!cancelled) setDepartments(list)
    })
    return () => {
      cancelled = true
    }
  }, [])

  function handleChange(event) {
    const { name, value } = event.target
    setValues((current) => ({ ...current, [name]: value }))
    setFieldErrors((current) => ({ ...current, [name]: undefined }))
    setFormError(null)
  }

  function handleEmailBlur() {
    if (!values.email.trim()) return
    const emailError = validateEmail(values.email)
    if (emailError === DOMAIN_ERROR) setFieldErrors((current) => ({ ...current, email: emailError }))
  }

  function goToVerify(email, message) {
    savePendingOtpEmail(email)
    navigate('/verify-otp', { state: { email, message } })
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const errors = validate(values)
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }
    const email = values.email.trim().toLowerCase()
    setIsSubmitting(true)
    setFormError(null)
    try {
      const response = await registerUser({
        email,
        fullName: values.fullName,
        password: values.password,
        studentCode: values.studentCode,
        departmentId: values.departmentId,
        major: values.major,
      })
      goToVerify(response?.data?.email || email, response?.message)
    } catch (error) {
      const code = error instanceof ApiError ? error.errorCode : ''
      if (code === 'EMAIL_DOMAIN_NOT_ALLOWED') {
        setFieldErrors((current) => ({ ...current, email: DOMAIN_ERROR }))
      } else if (code === 'EMAIL_ALREADY_REGISTERED') {
        setFieldErrors((current) => ({ ...current, email: 'Email này đã có tài khoản. Hãy đăng nhập.' }))
      } else if (code === 'STUDENT_CODE_ALREADY_EXISTS') {
        setFieldErrors((current) => ({ ...current, studentCode: 'Mã số sinh viên này đã được đăng ký.' }))
      } else if (code === 'EMAIL_VERIFICATION_PENDING') {
        setFormError({ code, message: error.message || 'Email này đang chờ xác thực.' })
      } else {
        setFormError({ code, message: error?.message || 'Đăng ký thất bại. Vui lòng thử lại.' })
      }
      setIsSubmitting(false)
    }
  }

  const hasDomainError = fieldErrors.email === DOMAIN_ERROR

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col">
      <AuthHeader
        eyebrow="Đăng ký · Bước 1/2"
        title="Tạo tài khoản"
        description="Dùng email trường thuộc miền được nhà trường cho phép."
      />

      <div className="mt-5 flex flex-col gap-[18px]">
        <AuthField
          id="register-email"
          name="email"
          type="email"
          label="Email trường"
          required
          autoComplete="email"
          placeholder="Nhập email trường"
          value={values.email}
          onChange={handleChange}
          disabled={isSubmitting}
          onBlur={handleEmailBlur}
          error={fieldErrors.email}
        />
        <AuthField
          id="register-name"
          name="fullName"
          label="Họ và tên"
          required
          autoComplete="name"
          placeholder="Nhập họ và tên"
          value={values.fullName}
          onChange={handleChange}
          disabled={isSubmitting}
          error={fieldErrors.fullName}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <AuthField
            id="register-student-code"
            name="studentCode"
            label="Mã số sinh viên (MSSV)"
            placeholder="VD: 22120001"
            value={values.studentCode}
            onChange={handleChange}
            disabled={isSubmitting}
            error={fieldErrors.studentCode}
          />
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="register-department"
              className="text-sm font-semibold leading-[19px] text-ulc-text dark:text-ulc-dark-text"
            >
              Khoa
            </label>
            <select
              id="register-department"
              name="departmentId"
              value={values.departmentId}
              onChange={handleChange}
              disabled={isSubmitting}
              className="ulc-select"
            >
              <option value="">Chọn khoa (tùy chọn)</option>
              {departments.map((dept) => (
                <option key={dept.departmentId} value={dept.departmentId}>
                  {dept.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <AuthField
          id="register-major"
          name="major"
          label="Ngành học"
          placeholder="VD: Kỹ thuật phần mềm (tùy chọn)"
          value={values.major}
          onChange={handleChange}
          disabled={isSubmitting}
        />
        <AuthField
          id="register-password"
          name="password"
          type="password"
          label="Mật khẩu"
          required
          autoComplete="new-password"
          placeholder="Tạo mật khẩu"
          value={values.password}
          onChange={handleChange}
          disabled={isSubmitting}
          error={fieldErrors.password}
        />
        <AuthField
          id="register-confirm"
          name="confirmPassword"
          type="password"
          label="Nhập lại mật khẩu"
          required
          autoComplete="new-password"
          placeholder="Xác nhận mật khẩu"
          value={values.confirmPassword}
          onChange={handleChange}
          disabled={isSubmitting}
          error={fieldErrors.confirmPassword}
        />
      </div>

      {formError && (
        <div className="mt-[18px]">
          <AuthAlert title="Không thể tiếp tục">
            {formError.message}
            {formError.code === 'EMAIL_VERIFICATION_PENDING' && (
              <>
                {' '}
                <button
                  type="button"
                  className={AUTH_LINK}
                  onClick={() => goToVerify(values.email.trim().toLowerCase())}
                >
                  Tiếp tục xác thực
                </button>
              </>
            )}
          </AuthAlert>
        </div>
      )}

      <button type="submit" className={`${AUTH_PRIMARY_BUTTON} mt-5`} disabled={isSubmitting || hasDomainError}>
        {isSubmitting ? 'Đang gửi mã...' : 'Gửi mã xác thực'}
      </button>

      <p className="mt-5 text-sm text-ulc-secondary dark:text-ulc-dark-secondary">
        Đã có tài khoản?{' '}
        <Link to="/login" className={AUTH_LINK}>
          Đăng nhập <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </p>
    </form>
  )
}
