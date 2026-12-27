import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Clock,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  Plus,
  ShieldCheck,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ALL_MAJORS,
  FACULTY_OPTIONS,
  MAJORS_BY_FACULTY,
  ROOM_PRIVACY,
  SUBJECT_SUGGESTIONS,
  USE_MOCK_API,
  createRoom,
  getAuthenticatedUser,
  getDepartments,
} from '../services/roomApi'

// Khớp CreateStudyGroupRequest trên Backend (max_members: 5..30, invite_code: 4..50 ký tự)
const MIN_MEMBERS = 5
const MAX_MEMBERS = 30
const JOIN_CODE_REGEX = /^[A-Za-z0-9_-]{4,50}$/

const INITIAL_FORM_VALUES = {
  name: '',
  subject: '',
  faculty: '',
  departmentId: '',
  major: '',
  privacy: ROOM_PRIVACY.PUBLIC,
  requireApproval: true,
  useJoinCode: true,
  joinCode: '',
  maxMembers: '10',
  description: '',
  purposeCommitted: false,
}

const COMMITMENT_RULES = [
  'Sử dụng phòng học đúng mục đích học tập, ôn thi, làm đồ án và trao đổi học thuật lành mạnh.',
  'Không đăng tải tài liệu vi phạm bản quyền, gian lận thi cử, spam hoặc nội dung trái nội quy nhà trường.',
  'Tôn trọng các thành viên, duy trì tương tác tích cực và chịu trách nhiệm quản lý phòng với vai trò Trưởng nhóm.',
  'Phòng mới tạo sẽ ở trạng thái Pending Approval và chỉ hoạt động công khai sau khi Admin phê duyệt.',
]

const APPROVAL_STEPS = [
  {
    code: '01',
    text: 'Yêu cầu được gửi đến quản trị viên có thẩm quyền.',
  },
  {
    code: '02',
    text: 'Phòng chỉ mở tham gia sau khi được nhà trường phê duyệt.',
  },
  {
    code: '03',
    text: 'Khi phòng hoạt động, bạn sẽ là trưởng nhóm.',
  },
]

function validateCreateRoomForm(values) {
  const errors = {}
  const trimmedName = values.name.trim()
  const trimmedSubject = values.subject.trim()
  const trimmedFaculty = values.faculty.trim()
  const trimmedMajor = values.major.trim()
  const trimmedDescription = values.description.trim()
  const parsedMaxMembers = Number(values.maxMembers)

  if (!trimmedName) {
    errors.name = 'Vui lòng nhập tên phòng học.'
  } else if (trimmedName.length < 5) {
    errors.name = 'Tên phòng học quá ngắn (cần ít nhất 5 ký tự).'
  } else if (trimmedName.length > 150) {
    errors.name = 'Tên phòng học không được vượt quá 150 ký tự.'
  }

  if (!trimmedSubject) {
    errors.subject = 'Vui lòng nhập tên môn học.'
  } else if (trimmedSubject.length < 2) {
    errors.subject = 'Tên môn học phải có ít nhất 2 ký tự.'
  } else if (trimmedSubject.length > 150) {
    errors.subject = 'Tên môn học không được vượt quá 150 ký tự.'
  }

  if (!trimmedFaculty) {
    errors.faculty = 'Vui lòng chọn khoa.'
  }

  if (!trimmedMajor) {
    errors.major = 'Vui lòng chọn ngành học.'
  }

  if (values.maxMembers === '' || values.maxMembers === null) {
    errors.maxMembers = 'Vui lòng nhập sĩ số tối đa.'
  } else if (!Number.isInteger(parsedMaxMembers)) {
    errors.maxMembers = 'Sĩ số tối đa phải là số nguyên.'
  } else if (parsedMaxMembers < MIN_MEMBERS || parsedMaxMembers > MAX_MEMBERS) {
    errors.maxMembers = `Sĩ số tối đa phải nằm trong khoảng từ ${MIN_MEMBERS} đến ${MAX_MEMBERS} thành viên.`
  }

  if (values.privacy === ROOM_PRIVACY.PRIVATE) {
    const trimmedCode = values.joinCode.trim()
    if (!trimmedCode) {
      errors.joinCode =
        'Phòng riêng tư bắt buộc phải có mã mời (tối thiểu 4 ký tự).'
    } else if (!JOIN_CODE_REGEX.test(trimmedCode)) {
      errors.joinCode =
        'Mã mời dài 4–50 ký tự, chỉ gồm chữ cái, chữ số, gạch ngang (-) hoặc gạch dưới (_).'
    }
  }

  if (!trimmedDescription) {
    errors.description = 'Vui lòng mô tả mục tiêu học tập của phòng.'
  } else if (trimmedDescription.length < 15) {
    errors.description =
      'Mô tả mục tiêu học tập quá ngắn (cần ít nhất 15 ký tự để sinh viên dễ hiểu).'
  } else if (trimmedDescription.length > 1000) {
    errors.description = 'Mô tả không được vượt quá 1000 ký tự.'
  }

  if (!values.purposeCommitted) {
    errors.purposeCommitted =
      'Bạn phải tick xác nhận cam kết tuân thủ quy định trước khi tạo phòng học.'
  }

  return errors
}

export default function CreateRoomPage() {
  const navigate = useNavigate()
  const currentUser = getAuthenticatedUser()

  const [departments, setDepartments] = useState([])
  const [formValues, setFormValues] = useState(INITIAL_FORM_VALUES)
  const [fieldErrors, setFieldErrors] = useState({})
  const [submitError, setSubmitError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [createdRoom, setCreatedRoom] = useState(null)

  useEffect(() => {
    let isCancelled = false
    getDepartments()
      .then((list) => {
        if (!isCancelled && Array.isArray(list)) {
          setDepartments(list)
        }
      })
      .catch(() => {
        // Fallback sang danh sách khoa mặc định
      })
    return () => {
      isCancelled = true
    }
  }, [])

  const facultyOptions = useMemo(() => {
    if (departments.length > 0) {
      return departments.map((dept) => ({
        id: dept.departmentId,
        name: dept.name,
      }))
    }
    return FACULTY_OPTIONS.map((name) => ({ id: '', name }))
  }, [departments])

  const majorOptions = useMemo(() => {
    if (!formValues.faculty) return []
    return MAJORS_BY_FACULTY[formValues.faculty] || ALL_MAJORS
  }, [formValues.faculty])

  const redirectToLogin = () => {
    const returnPath = '/rooms/create'
    navigate(`/login?redirect=${encodeURIComponent(returnPath)}`, {
      state: { from: returnPath, redirectTo: returnPath },
    })
  }

  const clearErrors = (...keys) => {
    setFieldErrors((prev) => {
      const hasAny = keys.some((key) => Boolean(prev[key]))
      if (!hasAny) return prev
      const next = { ...prev }
      keys.forEach((key) => {
        delete next[key]
      })
      return next
    })
    if (submitError) setSubmitError('')
  }

  const handleInputChange = (event) => {
    const { name, value, type, checked } = event.target
    const nextValue = type === 'checkbox' ? checked : value

    setFormValues((prev) => {
      if (name === 'faculty') {
        const matchedDept = facultyOptions.find((opt) => opt.name === value)
        const nextMajors = MAJORS_BY_FACULTY[value] || ALL_MAJORS
        const keepMajor = prev.major && nextMajors.includes(prev.major)
        return {
          ...prev,
          faculty: value,
          departmentId: matchedDept?.id || '',
          major: keepMajor ? prev.major : '',
        }
      }

      return { ...prev, [name]: nextValue }
    })

    if (name === 'faculty') {
      clearErrors('faculty', 'major')
    } else if (name === 'requireApproval') {
      clearErrors('privateOptions', 'joinCode')
    } else {
      clearErrors(name)
    }
  }

  const handlePrivacyChange = (privacyValue) => {
    setFormValues((prev) => ({
      ...prev,
      privacy: privacyValue,
      useJoinCode: privacyValue === ROOM_PRIVACY.PRIVATE,
    }))
    clearErrors('privateOptions', 'joinCode')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setSubmitError('')

    if (!getAuthenticatedUser()) {
      redirectToLogin()
      return
    }

    const errors = validateCreateRoomForm(formValues)
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }

    setIsSubmitting(true)
    try {
      const response = await createRoom({
        ...formValues,
        inviteCode: formValues.joinCode,
      })
      if (response?.requiresAuth || response?.status === 401) {
        redirectToLogin()
        return
      }
      if (response?.success && response?.data) {
        setCreatedRoom(response.data)
      } else {
        setSubmitError(
          response?.message || 'Không thể tạo phòng học. Vui lòng thử lại.',
        )
      }
    } catch {
      setSubmitError(
        'Đã xảy ra lỗi khi gửi yêu cầu tạo phòng. Vui lòng thử lại.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleCreateAnother = () => {
    setCreatedRoom(null)
    setFormValues(INITIAL_FORM_VALUES)
    setFieldErrors({})
    setSubmitError('')
  }

  const getFieldClass = (fieldName, baseClass = 'ulc-input', extraClass = '') =>
    [
      baseClass,
      extraClass,
      fieldErrors[fieldName]
        ? '!border-ulc-danger !bg-ulc-danger-bg !text-ulc-danger placeholder:!text-ulc-danger/70 focus:!border-ulc-danger focus:!ring-ulc-danger/20 dark:!border-ulc-dark-danger dark:!bg-ulc-dark-danger-bg dark:!text-ulc-dark-danger dark:placeholder:!text-ulc-dark-danger/70'
        : '',
    ]
      .filter(Boolean)
      .join(' ')

  /* Màn hình xác nhận sau khi gửi thành công (Figma C05) */
  if (createdRoom) {
    const isPrivate = createdRoom.privacy === ROOM_PRIVACY.PRIVATE

    return (
      <div className="flex w-full flex-col gap-6">
        <section className="flex flex-col gap-2">
          <span className="text-xs font-bold uppercase leading-[17px] tracking-wide text-ulc-primary dark:text-ulc-dark-accent">
            PHÒNG HỌC  /  XÁC NHẬN
          </span>
          <h1 className="text-3xl font-bold leading-tight tracking-tight text-ulc-text dark:text-ulc-dark-text sm:text-[38px] sm:leading-[52px]">
            Đã gửi yêu cầu tạo phòng
          </h1>
          <p className="text-[15px] leading-[21px] text-ulc-secondary dark:text-ulc-dark-secondary">
            Yêu cầu của bạn đã vào hàng đợi của nhà trường và đang ở trạng thái
            Pending Approval.
          </p>
        </section>

        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          <section className="ulc-card flex flex-1 flex-col gap-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-2xl font-bold leading-[33px] text-ulc-text dark:text-ulc-dark-text">
                {createdRoom.name}
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-warning-bg px-3 py-2 text-xs font-semibold leading-[17px] text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                <Clock className="h-3.5 w-3.5" />
                <span>Pending Approval (Chờ phê duyệt)</span>
              </span>
            </div>

            <div className="h-px w-full bg-ulc-border dark:bg-ulc-dark-border" />

            <dl className="flex flex-col gap-4 text-sm leading-[19px]">
              <div className="flex items-center justify-between gap-4">
                <dt className="font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                  Môn học
                </dt>
                <dd className="text-right font-semibold text-ulc-text dark:text-ulc-dark-text">
                  {createdRoom.subject}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                  Khoa
                </dt>
                <dd className="text-right font-semibold text-ulc-text dark:text-ulc-dark-text">
                  {createdRoom.faculty}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                  Ngành
                </dt>
                <dd className="text-right font-semibold text-ulc-text dark:text-ulc-dark-text">
                  {createdRoom.major}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                  Quy mô phòng
                </dt>
                <dd className="text-right font-semibold text-ulc-text dark:text-ulc-dark-text">
                  Tối đa {createdRoom.maxMembers} thành viên
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                  Quyền riêng tư
                </dt>
                <dd className="text-right font-semibold text-ulc-text dark:text-ulc-dark-text">
                  {isPrivate ? 'Riêng tư' : 'Công khai'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                  Người gửi
                </dt>
                <dd className="text-right font-semibold text-ulc-text dark:text-ulc-dark-text">
                  {createdRoom.leaderName}
                </dd>
              </div>

              {isPrivate && (
                <div className="flex flex-col gap-2 border-t border-ulc-border pt-4 dark:border-ulc-dark-border">
                  <dt className="font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                    Thiết lập phòng riêng tư
                  </dt>
                  <dd className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    {createdRoom.requireApproval && (
                      <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-accent-soft px-3 py-1.5 text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Bật duyệt thành viên</span>
                      </span>
                    )}
                    {createdRoom.hasJoinCode && (
                      <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-warning-bg px-3 py-1.5 text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>Đã thiết lập mã mời bảo mật</span>
                      </span>
                    )}
                  </dd>
                </div>
              )}

              <div className="flex flex-col gap-1.5 border-t border-ulc-border pt-4 dark:border-ulc-dark-border">
                <dt className="font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                  Mô tả mục tiêu học tập
                </dt>
                <dd className="leading-[21px] text-ulc-text dark:text-ulc-dark-text">
                  {createdRoom.description}
                </dd>
              </div>
            </dl>
          </section>

          <aside className="flex w-full shrink-0 flex-col gap-3 rounded-ulc-card border border-ulc-border bg-ulc-muted p-6 dark:border-ulc-dark-border dark:bg-ulc-dark-muted lg:w-[330px]">
            <h2 className="text-xl font-bold leading-[28px] text-ulc-text dark:text-ulc-dark-text">
              Bước tiếp theo
            </h2>
            <p className="text-sm leading-[19px] text-ulc-secondary dark:text-ulc-dark-secondary">
              Phòng chưa xuất hiện trong kết quả tìm kiếm. Khi được duyệt, phòng
              sẽ hoạt động và bạn trở thành trưởng nhóm.
            </p>
            <p className="text-[13px] leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
              {USE_MOCK_API
                ? 'Yêu cầu của bạn đã được lưu tạm ở chế độ Mock để theo dõi trạng thái Pending Approval ở đầu trang Khám phá phòng.'
                : 'Yêu cầu của bạn đã được ghi nhận trên hệ thống ở trạng thái Pending Approval. Bạn có thể theo dõi trạng thái ở đầu trang Khám phá phòng.'}
            </p>

            <div className="mt-2 flex flex-col gap-2.5">
              {createdRoom.id && (
                <Link
                  to={`/rooms/${createdRoom.id}`}
                  className="ulc-btn-primary w-full"
                >
                  <span>Xem trạng thái phòng</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              )}
              <Link to="/rooms" className="ulc-btn-secondary w-full">
                <ArrowLeft className="h-4 w-4" />
                <span>Quay lại tìm phòng</span>
              </Link>
              <button
                type="button"
                onClick={handleCreateAnother}
                className="ulc-btn-secondary w-full"
              >
                <Plus className="h-4 w-4" />
                <span>Tạo phòng học khác</span>
              </button>
            </div>
          </aside>
        </div>
      </div>
    )
  }

  const errorCount = Object.keys(fieldErrors).length

  return (
    <div className="flex w-full flex-col gap-6">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex flex-col gap-2">
          <span className="text-xs font-bold uppercase leading-[17px] tracking-wide text-ulc-primary dark:text-ulc-dark-accent">
            PHÒNG HỌC  /  YÊU CẦU MỚI
          </span>
          <h1 className="text-3xl font-bold leading-tight tracking-tight text-ulc-text dark:text-ulc-dark-text sm:text-[38px] sm:leading-[52px]">
            Tạo phòng học
          </h1>
          <p className="text-[15px] leading-[21px] text-ulc-secondary dark:text-ulc-dark-secondary">
            Điền thông tin để gửi yêu cầu phê duyệt đến nhà trường.
          </p>
        </div>

        <Link to="/rooms" className="ulc-btn-secondary shrink-0">
          <ArrowLeft className="h-4 w-4" />
          <span>Quay lại tìm phòng</span>
        </Link>
      </section>

      {/* Thông báo yêu cầu đăng nhập nếu khách chưa xác thực (NFR-SEC-02) */}
      {!currentUser && (
        <section
          role="status"
          className="flex flex-col justify-between gap-3 rounded-ulc-card border border-ulc-warning/35 bg-ulc-warning-bg px-5 py-4 text-ulc-warning dark:border-ulc-dark-warning/35 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="text-xs font-medium leading-[18px]">
              Bạn cần đăng nhập bằng tài khoản sinh viên HCMUS trước khi gửi yêu
              cầu tạo phòng học.
            </p>
          </div>
          <button
            type="button"
            onClick={redirectToLogin}
            className="ulc-btn-primary shrink-0 py-2 text-xs"
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>Đăng nhập ngay</span>
          </button>
        </section>
      )}

      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <section className="ulc-card flex-1 p-6">
          <h2 className="mb-4 text-xl font-bold leading-[28px] text-ulc-text dark:text-ulc-dark-text">
            Thông tin phòng
          </h2>

          {(submitError || errorCount > 0) && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-ulc-control border border-ulc-danger bg-ulc-danger-bg px-4 py-3 text-sm leading-[19px] text-ulc-danger dark:border-ulc-dark-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {submitError ||
                  `Chưa thể gửi yêu cầu: vui lòng kiểm tra và hoàn thiện ${errorCount} mục đang báo lỗi bên dưới.`}
              </span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <label
                htmlFor="room-name"
                className="text-sm font-semibold leading-[19px] text-ulc-text dark:text-ulc-dark-text"
              >
                Tên phòng{' '}
                <span className="text-ulc-danger dark:text-ulc-dark-danger">*</span>
              </label>
              <input
                id="room-name"
                name="name"
                type="text"
                placeholder="Ví dụ: Ôn tập Xác suất thống kê"
                value={formValues.name}
                onChange={handleInputChange}
                disabled={isSubmitting}
                className={getFieldClass('name')}
              />
              {fieldErrors.name ? (
                <p className="text-[13px] leading-[18px] text-ulc-danger dark:text-ulc-dark-danger">
                  {fieldErrors.name}
                </p>
              ) : (
                <p className="text-xs leading-[17px] text-ulc-secondary dark:text-ulc-dark-secondary">
                  Tối thiểu 5 ký tự, nêu rõ môn học hoặc mục tiêu chính của nhóm.
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div className="flex flex-col gap-2 sm:col-span-2">
                <label
                  htmlFor="room-subject"
                  className="text-sm font-semibold leading-[19px] text-ulc-text dark:text-ulc-dark-text"
                >
                  Môn học{' '}
                  <span className="text-ulc-danger dark:text-ulc-dark-danger">
                    *
                  </span>
                </label>
                <input
                  id="room-subject"
                  name="subject"
                  type="text"
                  list="subject-suggestions"
                  placeholder="Nhập hoặc chọn môn học (VD: Cơ sở Dữ liệu)"
                  value={formValues.subject}
                  onChange={handleInputChange}
                  disabled={isSubmitting}
                  className={getFieldClass('subject')}
                />
                <datalist id="subject-suggestions">
                  {SUBJECT_SUGGESTIONS.map((subject) => (
                    <option key={subject} value={subject} />
                  ))}
                </datalist>
                {fieldErrors.subject && (
                  <p className="text-[13px] leading-[18px] text-ulc-danger dark:text-ulc-dark-danger">
                    {fieldErrors.subject}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <label
                  htmlFor="room-max-members"
                  className="text-sm font-semibold leading-[19px] text-ulc-text dark:text-ulc-dark-text"
                >
                  Quy mô (Sĩ số tối đa){' '}
                  <span className="text-ulc-danger dark:text-ulc-dark-danger">
                    *
                  </span>
                </label>
                <input
                  id="room-max-members"
                  name="maxMembers"
                  type="number"
                  min={MIN_MEMBERS}
                  max={MAX_MEMBERS}
                  step={1}
                  placeholder="Số lượng tối đa"
                  value={formValues.maxMembers}
                  onChange={handleInputChange}
                  disabled={isSubmitting}
                  className={getFieldClass('maxMembers')}
                />
                {fieldErrors.maxMembers ? (
                  <p className="text-[13px] leading-[18px] text-ulc-danger dark:text-ulc-dark-danger">
                    {fieldErrors.maxMembers}
                  </p>
                ) : (
                  <p className="text-xs leading-[17px] text-ulc-secondary dark:text-ulc-dark-secondary">
                    Từ {MIN_MEMBERS} đến {MAX_MEMBERS} thành viên
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="room-faculty"
                  className="text-sm font-semibold leading-[19px] text-ulc-text dark:text-ulc-dark-text"
                >
                  Khoa{' '}
                  <span className="text-ulc-danger dark:text-ulc-dark-danger">
                    *
                  </span>
                </label>
                <div className="relative">
                  <select
                    id="room-faculty"
                    name="faculty"
                    value={formValues.faculty}
                    onChange={handleInputChange}
                    disabled={isSubmitting}
                    className={getFieldClass(
                      'faculty',
                      'ulc-select appearance-none pr-9 cursor-pointer',
                    )}
                  >
                    <option value="">Chọn khoa</option>
                    {facultyOptions.map((faculty) => (
                      <option key={faculty.id || faculty.name} value={faculty.name}>
                        {faculty.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ulc-secondary dark:text-ulc-dark-secondary" />
                </div>
                {fieldErrors.faculty && (
                  <p className="text-[13px] leading-[18px] text-ulc-danger dark:text-ulc-dark-danger">
                    {fieldErrors.faculty}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <label
                  htmlFor="room-major"
                  className="text-sm font-semibold leading-[19px] text-ulc-text dark:text-ulc-dark-text"
                >
                  Ngành{' '}
                  <span className="text-ulc-danger dark:text-ulc-dark-danger">
                    *
                  </span>
                </label>
                <div className="relative">
                  <select
                    id="room-major"
                    name="major"
                    value={formValues.major}
                    onChange={handleInputChange}
                    disabled={isSubmitting || !formValues.faculty}
                    className={getFieldClass(
                      'major',
                      'ulc-select appearance-none pr-9',
                      !formValues.faculty
                        ? 'cursor-not-allowed bg-ulc-muted opacity-70 dark:bg-ulc-dark-muted'
                        : 'cursor-pointer',
                    )}
                  >
                    <option value="">
                      {formValues.faculty ? 'Chọn ngành' : 'Chọn khoa trước'}
                    </option>
                    {majorOptions.map((major) => (
                      <option key={major} value={major}>
                        {major}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ulc-secondary dark:text-ulc-dark-secondary" />
                </div>
                {fieldErrors.major && (
                  <p className="text-[13px] leading-[18px] text-ulc-danger dark:text-ulc-dark-danger">
                    {fieldErrors.major}
                  </p>
                )}
              </div>
            </div>

            <fieldset className="flex flex-col gap-2.5">
              <legend className="text-sm font-semibold leading-[19px] text-ulc-text dark:text-ulc-dark-text">
                Quyền riêng tư{' '}
                <span className="text-ulc-danger dark:text-ulc-dark-danger">
                  *
                </span>
              </legend>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => handlePrivacyChange(ROOM_PRIVACY.PUBLIC)}
                  disabled={isSubmitting}
                  className={[
                    'flex items-start gap-3 rounded-ulc-md border p-3.5 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-ulc-primary/30',
                    formValues.privacy === ROOM_PRIVACY.PUBLIC
                      ? 'border-ulc-primary bg-ulc-accent-soft dark:border-ulc-dark-accent dark:bg-ulc-dark-accent-soft'
                      : 'border-ulc-border bg-ulc-surface hover:border-ulc-primary/50 dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:hover:border-ulc-dark-accent/50',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-ulc-sm',
                      formValues.privacy === ROOM_PRIVACY.PUBLIC
                        ? 'bg-ulc-primary text-white'
                        : 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
                    ].join(' ')}
                  >
                    <Globe className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="text-sm font-semibold leading-[19px] text-ulc-text dark:text-ulc-dark-text">
                      Công khai (Public)
                    </div>
                    <p className="mt-0.5 text-xs leading-[17px] text-ulc-secondary dark:text-ulc-dark-secondary">
                      Sinh viên dễ dàng tìm thấy và tham gia học nhóm khi còn chỗ.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handlePrivacyChange(ROOM_PRIVACY.PRIVATE)}
                  disabled={isSubmitting}
                  className={[
                    'flex items-start gap-3 rounded-ulc-md border p-3.5 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-ulc-primary/30',
                    formValues.privacy === ROOM_PRIVACY.PRIVATE
                      ? 'border-ulc-primary bg-ulc-accent-soft dark:border-ulc-dark-accent dark:bg-ulc-dark-accent-soft'
                      : 'border-ulc-border bg-ulc-surface hover:border-ulc-primary/50 dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:hover:border-ulc-dark-accent/50',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-ulc-sm',
                      formValues.privacy === ROOM_PRIVACY.PRIVATE
                        ? 'bg-ulc-primary text-white'
                        : 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
                    ].join(' ')}
                  >
                    <Lock className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="text-sm font-semibold leading-[19px] text-ulc-text dark:text-ulc-dark-text">
                      Riêng tư (Private)
                    </div>
                    <p className="mt-0.5 text-xs leading-[17px] text-ulc-secondary dark:text-ulc-dark-secondary">
                      Yêu cầu mã mời (Invite Code) và tùy chọn duyệt thành viên.
                    </p>
                  </div>
                </button>
              </div>

              {formValues.privacy === ROOM_PRIVACY.PRIVATE && (
                <div className="mt-1 flex flex-col gap-3.5 rounded-ulc-md border border-ulc-border bg-ulc-muted p-4 dark:border-ulc-dark-border dark:bg-ulc-dark-muted">
                  <div className="flex items-center gap-2 text-sm font-bold leading-[19px] text-ulc-text dark:text-ulc-dark-text">
                    <ShieldCheck className="h-4 w-4 text-ulc-primary dark:text-ulc-dark-accent" />
                    <span>Quyền vào phòng riêng</span>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="room-join-code"
                      className="text-xs font-semibold leading-[17px] text-ulc-text dark:text-ulc-dark-text"
                    >
                      Mã mời phòng riêng tư (Invite Code){' '}
                      <span className="text-ulc-danger dark:text-ulc-dark-danger">
                        *
                      </span>
                    </label>
                    <div className="relative max-w-xs">
                      <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ulc-secondary dark:text-ulc-dark-secondary" />
                      <input
                        id="room-join-code"
                        name="joinCode"
                        type="text"
                        placeholder="VD: CNPM2026"
                        value={formValues.joinCode}
                        onChange={handleInputChange}
                        disabled={isSubmitting}
                        className={getFieldClass('joinCode', 'ulc-input', 'pl-10')}
                      />
                    </div>
                    {fieldErrors.joinCode ? (
                      <p className="text-[13px] leading-[18px] text-ulc-danger dark:text-ulc-dark-danger">
                        {fieldErrors.joinCode}
                      </p>
                    ) : (
                      <p className="text-xs leading-[17px] text-ulc-secondary dark:text-ulc-dark-secondary">
                        Thành viên cần nhập mã mời này để tham gia hoặc đăng ký
                        Danh sách chờ của phòng riêng tư.
                      </p>
                    )}
                  </div>

                  <label className="flex cursor-pointer items-start gap-2.5">
                    <input
                      type="checkbox"
                      name="requireApproval"
                      checked={formValues.requireApproval}
                      onChange={handleInputChange}
                      disabled={isSubmitting}
                      className="mt-0.5 h-4 w-4 rounded border-ulc-border accent-ulc-primary dark:border-ulc-dark-border"
                    />
                    <span className="text-sm leading-[19px] text-ulc-text dark:text-ulc-dark-text">
                      <strong className="font-semibold">
                        Bật duyệt thành viên
                      </strong>
                      <span className="mt-0.5 block text-xs leading-[17px] text-ulc-secondary dark:text-ulc-dark-secondary">
                        Trưởng nhóm hoặc Phó nhóm phải chấp thuận yêu cầu sau khi
                        sinh viên nhập đúng mã mời.
                      </span>
                    </span>
                  </label>
                </div>
              )}
            </fieldset>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="room-description"
                  className="text-sm font-semibold leading-[19px] text-ulc-text dark:text-ulc-dark-text"
                >
                  Mô tả mục tiêu học tập{' '}
                  <span className="text-ulc-danger dark:text-ulc-dark-danger">
                    *
                  </span>
                </label>
                <span className="text-xs leading-[17px] text-ulc-secondary dark:text-ulc-dark-secondary">
                  {formValues.description.trim().length}/1000
                </span>
              </div>
              <textarea
                id="room-description"
                name="description"
                rows={4}
                placeholder="Nội dung, mục tiêu học tập và kế hoạch sinh hoạt của nhóm..."
                value={formValues.description}
                onChange={handleInputChange}
                disabled={isSubmitting}
                className={getFieldClass(
                  'description',
                  'w-full rounded-ulc-md border border-ulc-border bg-ulc-surface p-3 text-sm leading-[19px] text-ulc-text placeholder:text-ulc-secondary transition-colors focus:border-ulc-primary focus:outline-none focus:ring-2 focus:ring-ulc-primary/15 dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-text dark:placeholder:text-ulc-dark-secondary dark:focus:border-ulc-dark-accent dark:focus:ring-ulc-dark-accent/20',
                )}
              />
              {fieldErrors.description && (
                <p className="text-[13px] leading-[18px] text-ulc-danger dark:text-ulc-dark-danger">
                  {fieldErrors.description}
                </p>
              )}
            </div>

            <div className="h-px w-full bg-ulc-border dark:bg-ulc-dark-border" />

            <div
              className={[
                'flex flex-col gap-3 rounded-ulc-md border p-4 transition-colors',
                fieldErrors.purposeCommitted
                  ? 'border-ulc-danger bg-ulc-danger-bg dark:border-ulc-dark-danger dark:bg-ulc-dark-danger-bg'
                  : 'border-ulc-border bg-ulc-muted dark:border-ulc-dark-border dark:bg-ulc-dark-muted',
              ].join(' ')}
            >
              <h3 className="text-sm font-bold leading-[19px] text-ulc-text dark:text-ulc-dark-text">
                Cam kết khi tạo phòng học
              </h3>

              <ul className="list-disc space-y-1.5 pl-5 text-[13px] leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
                {COMMITMENT_RULES.map((rule) => (
                  <li key={rule}>{rule}</li>
                ))}
              </ul>

              <label
                htmlFor="purpose-committed"
                className="flex cursor-pointer items-start gap-2.5 rounded-ulc-control border border-ulc-border bg-ulc-surface p-3 dark:border-ulc-dark-border dark:bg-ulc-dark-surface"
              >
                <input
                  id="purpose-committed"
                  name="purposeCommitted"
                  type="checkbox"
                  checked={formValues.purposeCommitted}
                  onChange={handleInputChange}
                  disabled={isSubmitting}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-ulc-border accent-ulc-primary dark:border-ulc-dark-border"
                />
                <span className="text-sm leading-[19px] text-ulc-text dark:text-ulc-dark-text">
                  Tôi cam kết sử dụng phòng đúng mục đích học tập và tuân thủ quy
                  định của StudyConnect.{' '}
                  <span className="text-ulc-danger dark:text-ulc-dark-danger">
                    *
                  </span>
                </span>
              </label>

              {fieldErrors.purposeCommitted && (
                <p className="text-[13px] leading-[18px] text-ulc-danger dark:text-ulc-dark-danger">
                  {fieldErrors.purposeCommitted}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={isSubmitting}
                className="ulc-btn-primary"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Đang gửi yêu cầu...</span>
                  </>
                ) : (
                  <span>Gửi yêu cầu phê duyệt</span>
                )}
              </button>

              <Link to="/rooms" className="ulc-btn-secondary">
                Hủy bỏ
              </Link>
            </div>
          </form>
        </section>

        <aside className="ulc-card flex w-full shrink-0 flex-col gap-[15px] p-6 lg:w-[310px]">
          <h2 className="text-xl font-bold leading-[28px] text-ulc-text dark:text-ulc-dark-text">
            Sau khi gửi
          </h2>

          <span className="inline-flex w-fit items-center gap-1.5 rounded-ulc-badge bg-ulc-warning-bg px-3 py-2 text-xs font-semibold leading-[17px] text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
            <Clock className="h-3.5 w-3.5" />
            <span>Chờ phê duyệt</span>
          </span>

          <ol className="flex flex-col gap-3.5">
            {APPROVAL_STEPS.map((step) => (
              <li key={step.code} className="flex items-start gap-2.5">
                <span className="flex shrink-0 items-center justify-center rounded-ulc-sm bg-ulc-accent-soft px-[9px] py-[7px] text-xs font-bold leading-[17px] text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                  {step.code}
                </span>
                <p className="text-[13px] leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
                  {step.text}
                </p>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </div>
  )
}
