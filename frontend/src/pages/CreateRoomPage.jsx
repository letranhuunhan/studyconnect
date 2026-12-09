import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  FolderPlus,
  Globe,
  GraduationCap,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  FACULTY_OPTIONS,
  MAJORS_BY_FACULTY,
  ROOM_PRIVACY,
  SUBJECT_SUGGESTIONS,
  createRoom,
} from '../services/roomApi'

const MIN_MEMBERS = 2
const MAX_MEMBERS = 50
const JOIN_CODE_REGEX = /^[A-Za-z0-9_-]{4,20}$/

const INITIAL_FORM_VALUES = {
  name: '',
  subject: '',
  faculty: '',
  major: '',
  privacy: ROOM_PRIVACY.PUBLIC,
  requireApproval: true,
  useJoinCode: false,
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
    if (!values.requireApproval && !values.useJoinCode) {
      errors.privateOptions =
        'Phòng riêng tư cần bật ít nhất một cơ chế kiểm soát: duyệt thành viên hoặc mã tham gia.'
    }
    if (values.useJoinCode) {
      const trimmedCode = values.joinCode.trim()
      if (!trimmedCode) {
        errors.joinCode = 'Vui lòng nhập mã tham gia cho phòng riêng tư.'
      } else if (!JOIN_CODE_REGEX.test(trimmedCode)) {
        errors.joinCode =
          'Mã tham gia dài 4–20 ký tự, chỉ gồm chữ cái, chữ số, gạch ngang (-) hoặc gạch dưới (_).'
      }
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
  const [formValues, setFormValues] = useState(INITIAL_FORM_VALUES)
  const [fieldErrors, setFieldErrors] = useState({})
  const [submitError, setSubmitError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [createdRoom, setCreatedRoom] = useState(null)

  const majorOptions = useMemo(() => {
    if (!formValues.faculty) return []
    return MAJORS_BY_FACULTY[formValues.faculty] || []
  }, [formValues.faculty])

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
        const nextMajors = MAJORS_BY_FACULTY[value] || []
        const keepMajor = prev.major && nextMajors.includes(prev.major)
        return {
          ...prev,
          faculty: value,
          major: keepMajor ? prev.major : '',
        }
      }

      if (name === 'useJoinCode' && !checked) {
        return {
          ...prev,
          useJoinCode: false,
          joinCode: '',
        }
      }

      return { ...prev, [name]: nextValue }
    })

    if (name === 'faculty') {
      clearErrors('faculty', 'major')
    } else if (name === 'requireApproval' || name === 'useJoinCode') {
      clearErrors('privateOptions', 'joinCode')
    } else {
      clearErrors(name)
    }
  }

  const handlePrivacyChange = (privacyValue) => {
    setFormValues((prev) => ({
      ...prev,
      privacy: privacyValue,
    }))
    clearErrors('privateOptions', 'joinCode')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setSubmitError('')

    const errors = validateCreateRoomForm(formValues)
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }

    setIsSubmitting(true)
    try {
      const response = await createRoom(formValues)
      if (response?.success && response?.data) {
        setCreatedRoom(response.data)
      } else {
        setSubmitError('Không thể tạo phòng học. Vui lòng thử lại.')
      }
    } catch {
      setSubmitError('Đã xảy ra lỗi khi gửi yêu cầu tạo phòng. Vui lòng thử lại.')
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

  const baseInputClass =
    'w-full rounded-xl border bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 dark:bg-slate-800/80 dark:text-slate-100 dark:placeholder:text-slate-500'

  const getInputClass = (fieldName, extraClass = '') =>
    [
      baseInputClass,
      extraClass,
      fieldErrors[fieldName]
        ? 'border-red-400 focus:border-red-500 focus:ring-red-500/20 dark:border-red-500/80'
        : 'border-slate-300 focus:border-indigo-500 focus:ring-indigo-500/20 dark:border-slate-700 dark:focus:border-indigo-400',
    ].join(' ')

  if (createdRoom) {
    const isPrivate = createdRoom.privacy === ROOM_PRIVACY.PRIVATE

    return (
      <section className="w-full max-w-2xl self-start rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col items-center text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
            <Clock className="h-8 w-8" />
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3.5 py-1 text-xs font-semibold text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300">
            <Clock className="h-3.5 w-3.5" />
            <span>Pending Approval (Chờ Admin duyệt)</span>
          </span>

          <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Gửi yêu cầu tạo phòng thành công!
          </h1>
          <p className="mt-2 max-w-lg text-sm text-slate-600 dark:text-slate-300">
            Phòng học <strong className="text-slate-900 dark:text-white">{createdRoom.name}</strong> đã được lưu và đang ở trạng thái{' '}
            <strong className="text-amber-700 dark:text-amber-300">
              Pending Approval (Chờ Admin duyệt)
            </strong>
            . Sau khi được phê duyệt, phòng sẽ tự động chuyển sang trạng thái Active và hiển thị cho sinh viên tìm kiếm.
          </p>
        </div>

        <dl className="mt-6 grid grid-cols-1 gap-3.5 rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm dark:border-slate-800 dark:bg-slate-800/50 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Môn học</dt>
            <dd className="mt-0.5 font-medium text-slate-900 dark:text-white">
              {createdRoom.subject}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Khoa</dt>
            <dd className="mt-0.5 font-medium text-slate-900 dark:text-white">
              {createdRoom.faculty}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Ngành</dt>
            <dd className="mt-0.5 font-medium text-slate-900 dark:text-white">
              {createdRoom.major}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">
              Loại phòng &amp; Sĩ số tối đa
            </dt>
            <dd className="mt-0.5 font-medium text-slate-900 dark:text-white">
              {isPrivate ? 'Riêng tư' : 'Công khai'} • Tối đa {createdRoom.maxMembers} thành viên
            </dd>
          </div>

          {isPrivate && (
            <div className="sm:col-span-2">
              <dt className="text-xs text-slate-500 dark:text-slate-400">
                Thiết lập phòng riêng tư
              </dt>
              <dd className="mt-1 flex flex-wrap items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200">
                {createdRoom.requireApproval && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Bật duyệt thành viên
                  </span>
                )}
                {createdRoom.hasJoinCode && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-1 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
                    <KeyRound className="h-3.5 w-3.5" />
                    Mã tham gia: <code className="font-mono font-bold">{createdRoom.joinCode}</code>
                  </span>
                )}
              </dd>
            </div>
          )}

          <div className="sm:col-span-2">
            <dt className="text-xs text-slate-500 dark:text-slate-400">
              Mô tả mục tiêu học tập
            </dt>
            <dd className="mt-1 text-slate-700 dark:text-slate-300">
              {createdRoom.description}
            </dd>
          </div>
        </dl>

        <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Phòng vừa tạo đã được lưu vào trình duyệt (localStorage). Khi quay lại trang <strong>Danh sách phòng</strong>, bạn có thể theo dõi trạng thái <strong>Pending Approval</strong> ngay ở đầu trang.
          </span>
        </div>

        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={handleCreateAnother}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Plus className="h-4 w-4" />
            <span>Tạo phòng học khác</span>
          </button>

          <Link
            to="/rooms"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 dark:bg-indigo-500 dark:hover:bg-indigo-400 dark:focus:ring-offset-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Quay lại danh sách phòng</span>
          </Link>
        </div>
      </section>
    )
  }

  const errorCount = Object.keys(fieldErrors).length

  return (
    <div className="w-full max-w-3xl self-start space-y-5">
      <div className="flex items-center justify-between">
        <Link
          to="/rooms"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Quay lại danh sách phòng học</span>
        </Link>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-8">
        <div className="mb-6 flex items-start gap-4 border-b border-slate-100 pb-6 dark:border-slate-800">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
            <FolderPlus className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Tạo phòng học mới
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Điền đầy đủ thông tin phòng học và xác nhận cam kết. Yêu cầu sẽ được gửi tới Admin để phê duyệt trước khi mở hoạt động.
            </p>
          </div>
        </div>

        {(submitError || errorCount > 0) && (
          <div
            role="alert"
            className="mb-6 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {submitError ||
                `Vui lòng kiểm tra và hoàn thiện ${errorCount} mục đang báo lỗi bên dưới trước khi gửi yêu cầu.`}
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          {/* Tên phòng học */}
          <div>
            <label
              htmlFor="room-name"
              className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Tên phòng học <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <FileText className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="room-name"
                name="name"
                type="text"
                placeholder="VD: Ôn thi Cấu trúc Dữ liệu & Giải thuật — Nhóm tối T3/T5"
                value={formValues.name}
                onChange={handleInputChange}
                disabled={isSubmitting}
                className={getInputClass('name')}
              />
            </div>
            {fieldErrors.name ? (
              <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                {fieldErrors.name}
              </p>
            ) : (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Tối thiểu 5 ký tự, nên nêu rõ môn học hoặc mục tiêu chính của nhóm.
              </p>
            )}
          </div>

          {/* Môn học & Sĩ số tối đa */}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="room-subject"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Môn học <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <BookOpen className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="room-subject"
                  name="subject"
                  type="text"
                  list="subject-suggestions"
                  placeholder="Nhập hoặc chọn môn học (VD: Cơ sở Dữ liệu)"
                  value={formValues.subject}
                  onChange={handleInputChange}
                  disabled={isSubmitting}
                  className={getInputClass('subject')}
                />
                <datalist id="subject-suggestions">
                  {SUBJECT_SUGGESTIONS.map((subject) => (
                    <option key={subject} value={subject} />
                  ))}
                </datalist>
              </div>
              {fieldErrors.subject && (
                <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                  {fieldErrors.subject}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="room-max-members"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Sĩ số tối đa <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Users className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="room-max-members"
                  name="maxMembers"
                  type="number"
                  min={MIN_MEMBERS}
                  max={MAX_MEMBERS}
                  step={1}
                  placeholder="2 - 50"
                  value={formValues.maxMembers}
                  onChange={handleInputChange}
                  disabled={isSubmitting}
                  className={getInputClass('maxMembers')}
                />
              </div>
              {fieldErrors.maxMembers ? (
                <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                  {fieldErrors.maxMembers}
                </p>
              ) : (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Từ {MIN_MEMBERS} đến {MAX_MEMBERS} người
                </p>
              )}
            </div>
          </div>

          {/* Khoa & Ngành */}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="room-faculty"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Khoa <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Building2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <select
                  id="room-faculty"
                  name="faculty"
                  value={formValues.faculty}
                  onChange={handleInputChange}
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
                <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                  {fieldErrors.faculty}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="room-major"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Ngành <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <GraduationCap className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <select
                  id="room-major"
                  name="major"
                  value={formValues.major}
                  onChange={handleInputChange}
                  disabled={isSubmitting || !formValues.faculty}
                  className={getInputClass(
                    'major',
                    !formValues.faculty ? 'cursor-not-allowed opacity-60' : '',
                  )}
                >
                  <option value="">
                    {formValues.faculty
                      ? '-- Chọn ngành --'
                      : '-- Chọn khoa trước --'}
                  </option>
                  {majorOptions.map((major) => (
                    <option key={major} value={major}>
                      {major}
                    </option>
                  ))}
                </select>
              </div>
              {fieldErrors.major && (
                <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                  {fieldErrors.major}
                </p>
              )}
            </div>
          </div>

          {/* Loại phòng (Công khai / Riêng tư) */}
          <fieldset className="space-y-3">
            <legend className="text-sm font-medium text-slate-700 dark:text-slate-200">
              Loại phòng <span className="text-red-500">*</span>
            </legend>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => handlePrivacyChange(ROOM_PRIVACY.PUBLIC)}
                disabled={isSubmitting}
                className={[
                  'flex items-start gap-3 rounded-xl border p-4 text-left transition-all focus:outline-none focus:ring-2 focus:ring-indigo-500',
                  formValues.privacy === ROOM_PRIVACY.PUBLIC
                    ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500 dark:border-indigo-400 dark:bg-indigo-500/15'
                    : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/50 dark:hover:border-slate-600',
                ].join(' ')}
              >
                <span
                  className={[
                    'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                    formValues.privacy === ROOM_PRIVACY.PUBLIC
                      ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                      : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
                  ].join(' ')}
                >
                  <Globe className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    Công khai (Public)
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Sinh viên trong trường dễ dàng tìm thấy và tham gia học nhóm khi còn chỗ.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handlePrivacyChange(ROOM_PRIVACY.PRIVATE)}
                disabled={isSubmitting}
                className={[
                  'flex items-start gap-3 rounded-xl border p-4 text-left transition-all focus:outline-none focus:ring-2 focus:ring-indigo-500',
                  formValues.privacy === ROOM_PRIVACY.PRIVATE
                    ? 'border-violet-500 bg-violet-50/70 ring-1 ring-violet-500 dark:border-violet-400 dark:bg-violet-500/15'
                    : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/50 dark:hover:border-slate-600',
                ].join(' ')}
              >
                <span
                  className={[
                    'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                    formValues.privacy === ROOM_PRIVACY.PRIVATE
                      ? 'bg-violet-600 text-white dark:bg-violet-500'
                      : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
                  ].join(' ')}
                >
                  <Lock className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    Riêng tư (Private)
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Kiểm soát thành viên bằng mã tham gia hoặc bật chế độ duyệt thành viên.
                  </p>
                </div>
              </button>
            </div>

            {/* Tùy chọn mở rộng khi chọn Phòng Riêng tư */}
            {formValues.privacy === ROOM_PRIVACY.PRIVATE && (
              <div className="space-y-4 rounded-xl border border-violet-200 bg-violet-50/50 p-4 dark:border-violet-800/60 dark:bg-violet-950/25">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-violet-800 dark:text-violet-300">
                  <ShieldCheck className="h-4 w-4" />
                  <span>Tùy chọn bảo mật phòng riêng tư</span>
                </div>

                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    name="requireApproval"
                    checked={formValues.requireApproval}
                    onChange={handleInputChange}
                    disabled={isSubmitting}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 dark:border-slate-600 dark:bg-slate-800"
                  />
                  <span className="text-sm text-slate-700 dark:text-slate-200">
                    <strong className="font-medium">Bật duyệt thành viên</strong>
                    <span className="block text-xs text-slate-500 dark:text-slate-400">
                      Trưởng nhóm hoặc Phó nhóm phải chấp thuận yêu cầu trước khi sinh viên vào phòng.
                    </span>
                  </span>
                </label>

                <div className="space-y-2.5">
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      name="useJoinCode"
                      checked={formValues.useJoinCode}
                      onChange={handleInputChange}
                      disabled={isSubmitting}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 dark:border-slate-600 dark:bg-slate-800"
                    />
                    <span className="text-sm text-slate-700 dark:text-slate-200">
                      <strong className="font-medium">Sử dụng mã tham gia (Join Code)</strong>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">
                        Thành viên cần nhập đúng mã mời để gửi yêu cầu hoặc vào phòng riêng tư.
                      </span>
                    </span>
                  </label>

                  {formValues.useJoinCode && (
                    <div className="pl-7">
                      <label
                        htmlFor="room-join-code"
                        className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-200"
                      >
                        Mã tham gia <span className="text-red-500">*</span>
                      </label>
                      <div className="relative max-w-xs">
                        <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          id="room-join-code"
                          name="joinCode"
                          type="text"
                          placeholder="VD: CNPM2026"
                          value={formValues.joinCode}
                          onChange={handleInputChange}
                          disabled={isSubmitting}
                          className={getInputClass('joinCode', 'uppercase')}
                        />
                      </div>
                      {fieldErrors.joinCode && (
                        <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                          {fieldErrors.joinCode}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {fieldErrors.privateOptions && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400">
                    {fieldErrors.privateOptions}
                  </p>
                )}
              </div>
            )}
          </fieldset>

          {/* Mô tả mục tiêu học tập */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="room-description"
                className="block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Mô tả mục tiêu học tập <span className="text-red-500">*</span>
              </label>
              <span className="text-xs text-slate-400 dark:text-slate-500">
                {formValues.description.trim().length}/1000
              </span>
            </div>
            <textarea
              id="room-description"
              name="description"
              rows={4}
              placeholder="Mô tả rõ nội dung dự kiến học, lịch trao đổi mong muốn, đối tượng phù hợp và mục tiêu đầu ra của nhóm..."
              value={formValues.description}
              onChange={handleInputChange}
              disabled={isSubmitting}
              className={[
                'w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 dark:bg-slate-800/80 dark:text-slate-100 dark:placeholder:text-slate-500',
                fieldErrors.description
                  ? 'border-red-400 focus:border-red-500 focus:ring-red-500/20 dark:border-red-500/80'
                  : 'border-slate-300 focus:border-indigo-500 focus:ring-indigo-500/20 dark:border-slate-700 dark:focus:border-indigo-400',
              ].join(' ')}
            />
            {fieldErrors.description && (
              <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                {fieldErrors.description}
              </p>
            )}
          </div>

          {/* Khung Cam kết khi tạo phòng học */}
          <div
            className={[
              'rounded-2xl border p-5 transition-colors',
              fieldErrors.purposeCommitted
                ? 'border-red-300 bg-red-50/50 dark:border-red-800/70 dark:bg-red-950/25'
                : 'border-amber-200 bg-amber-50/60 dark:border-amber-900/60 dark:bg-amber-950/25',
            ].join(' ')}
          >
            <div className="mb-3 flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                <ShieldAlert className="h-4 w-4" />
              </span>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Cam kết khi tạo phòng học
              </h2>
            </div>

            <ul className="mb-4 list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              {COMMITMENT_RULES.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>

            <label
              htmlFor="purpose-committed"
              className="flex cursor-pointer items-start gap-3 rounded-xl border border-amber-200/80 bg-white/90 p-3.5 dark:border-amber-900/50 dark:bg-slate-900/80"
            >
              <input
                id="purpose-committed"
                name="purposeCommitted"
                type="checkbox"
                checked={formValues.purposeCommitted}
                onChange={handleInputChange}
                disabled={isSubmitting}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 dark:border-slate-600 dark:bg-slate-800"
              />
              <span className="text-sm font-medium text-slate-800 dark:text-slate-100">
                Tôi cam kết tuân thủ quy định của StudyConnect và chịu trách nhiệm quản lý phòng học{' '}
                <span className="text-red-500">*</span>
              </span>
            </label>

            {fieldErrors.purposeCommitted && (
              <p className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">
                {fieldErrors.purposeCommitted}
              </p>
            )}
          </div>

          {/* Nút hành động */}
          <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-end">
            <Link
              to="/rooms"
              className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Hủy bỏ
            </Link>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400 dark:focus:ring-offset-slate-900"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Đang gửi yêu cầu...</span>
                </>
              ) : (
                <>
                  <FolderPlus className="h-4 w-4" />
                  <span>Gửi yêu cầu tạo phòng</span>
                </>
              )}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
