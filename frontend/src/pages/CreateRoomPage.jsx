import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  Plus,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import {
  FACULTY_OPTIONS,
  GROUP_TYPE_OPTIONS,
  MAX_JOINED_GROUPS,
  ROOM_PRIVACY,
  SUBJECT_SUGGESTIONS,
  USE_MOCK_API,
  createRoom,
  getAuthenticatedUser,
  getDepartments,
  getMajorsForDepartment,
  getMyStudyGroups,
  isValidUuid,
} from '../services/roomApi'

// Khớp CreateStudyGroupRequest trên Backend (name: <=200, subject: <=150, purpose: <=1000, max_members: 5..30, invite_code: 4..50)
const MIN_MEMBERS = 5
const MAX_MEMBERS = 30
const MAX_NAME_LENGTH = 200
const MAX_SUBJECT_LENGTH = 150
const MAX_DESCRIPTION_LENGTH = 1000
const JOIN_CODE_REGEX = /^[A-Za-z0-9_-]{4,50}$/
const CREATE_ROOM_PATH = '/rooms/create'

const INITIAL_FORM_VALUES = {
  name: '',
  subject: '',
  groupType: GROUP_TYPE_OPTIONS[0].value,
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

const ROOM_STATUS_BADGE = {
  'Pending Approval': {
    label: 'Chờ phê duyệt',
    cls: 'bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning',
  },
  Active: {
    label: 'Đang hoạt động',
    cls: 'bg-ulc-success-bg text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success',
  },
  Full: {
    label: 'Đã đầy',
    cls: 'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent',
  },
  Locked: {
    label: 'Đang khóa',
    cls: 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
  },
  Rejected: {
    label: 'Từ chối',
    cls: 'bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger',
  },
  Archived: {
    label: 'Lưu trữ',
    cls: 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
  },
}

function validateCreateRoomForm(values) {
  const errors = {}
  const trimmedName = values.name.trim()
  const trimmedSubject = values.subject.trim()
  const trimmedGroupType = (values.groupType || '').trim()
  const trimmedFaculty = values.faculty.trim()
  const trimmedMajor = values.major.trim()
  const trimmedDescription = values.description.trim()
  const parsedMaxMembers = Number(values.maxMembers)

  if (!trimmedName) {
    errors.name = 'Vui lòng nhập tên phòng học.'
  } else if (trimmedName.length < 5) {
    errors.name = 'Tên phòng học quá ngắn (cần ít nhất 5 ký tự).'
  } else if (trimmedName.length > MAX_NAME_LENGTH) {
    errors.name = `Tên phòng học không được vượt quá ${MAX_NAME_LENGTH} ký tự.`
  }

  if (!trimmedSubject) {
    errors.subject = 'Vui lòng nhập tên môn học.'
  } else if (trimmedSubject.length < 2) {
    errors.subject = 'Tên môn học phải có ít nhất 2 ký tự.'
  } else if (trimmedSubject.length > MAX_SUBJECT_LENGTH) {
    errors.subject = `Tên môn học không được vượt quá ${MAX_SUBJECT_LENGTH} ký tự.`
  }

  if (!trimmedGroupType) {
    errors.groupType = 'Vui lòng chọn loại phòng học.'
  } else if (trimmedGroupType.length < 2 || trimmedGroupType.length > 50) {
    errors.groupType = 'Loại phòng học phải từ 2 đến 50 ký tự.'
  }

  if (!trimmedFaculty) {
    errors.faculty = 'Vui lòng chọn khoa.'
  } else if (!USE_MOCK_API && !isValidUuid(values.departmentId)) {
    errors.faculty =
      'Khoa chưa có mã hợp lệ từ hệ thống. Vui lòng tải lại danh sách khoa.'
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
  } else if (trimmedDescription.length > MAX_DESCRIPTION_LENGTH) {
    errors.description = `Mô tả không được vượt quá ${MAX_DESCRIPTION_LENGTH} ký tự.`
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
  const currentUserId = currentUser?.id || ''
  const isGuestBlocked = !USE_MOCK_API && !currentUserId
  const userRole = currentUser?.role || ''
  const userFacultyId = currentUser?.facultyId || ''

  const [departments, setDepartments] = useState([])
  const [departmentsLoading, setDepartmentsLoading] = useState(!isGuestBlocked)
  const [departmentsError, setDepartmentsError] = useState('')
  const [deptReloadTick, setDeptReloadTick] = useState(0)

  const [groupLimitInfo, setGroupLimitInfo] = useState(null)
  const [myRooms, setMyRooms] = useState([])
  const [myRoomsLoading, setMyRoomsLoading] = useState(!isGuestBlocked && !USE_MOCK_API)
  const [formValues, setFormValues] = useState(INITIAL_FORM_VALUES)
  const [fieldErrors, setFieldErrors] = useState({})
  const [submitError, setSubmitError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [createdRoom, setCreatedRoom] = useState(null)

  const redirectToLogin = useCallback(
    ({ expired = false } = {}) => {
      navigate(`/login?redirect=${encodeURIComponent(CREATE_ROOM_PATH)}`, {
        replace: true,
        state: {
          from: CREATE_ROOM_PATH,
          redirectTo: CREATE_ROOM_PATH,
          ...(expired
            ? {
                sessionExpired: true,
                authMessage:
                  'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục tạo phòng học.',
              }
            : {}),
        },
      })
    },
    [navigate],
  )

  useEffect(() => {
    if (isGuestBlocked) {
      return undefined
    }

    let isCancelled = false

    const loadDepartments = async () => {
      setDepartmentsLoading(true)
      setDepartmentsError('')
      try {
        const list = await getDepartments()
        if (isCancelled) return
        if (Array.isArray(list) && list.length > 0) {
          setDepartments(list)
        } else {
          setDepartments([])
          if (!USE_MOCK_API) {
            setDepartmentsError(
              'Không thể tải danh sách khoa từ máy chủ. Vui lòng thử lại.',
            )
          }
        }
      } catch (error) {
        if (isCancelled) return
        setDepartments([])
        if (!USE_MOCK_API) {
          setDepartmentsError(
            error?.message ||
              'Không thể tải danh sách khoa từ máy chủ. Vui lòng thử lại.',
          )
        }
      } finally {
        if (!isCancelled) {
          setDepartmentsLoading(false)
        }
      }
    }

    loadDepartments()
    return () => {
      isCancelled = true
    }
  }, [isGuestBlocked, deptReloadTick])

  // Cảnh báo sớm giới hạn 10 nhóm (BR-03) khi sinh viên đã đăng nhập mở trang tạo phòng
  useEffect(() => {
    if (isGuestBlocked || USE_MOCK_API || !currentUserId) {
      return undefined
    }

    let isCancelled = false

    const checkGroupLimit = async () => {
      setMyRoomsLoading(true)
      try {
        const myData = await getMyStudyGroups()
        if (isCancelled || !myData) return
        const activeCount = Number(myData.activeGroupCount ?? 0)
        const maxGroups = Number(myData.maxActiveGroups ?? MAX_JOINED_GROUPS)
        setGroupLimitInfo({
          activeCount,
          maxGroups,
          isAtLimit: activeCount >= maxGroups,
        })

        const merged = new Map()
        const pendingList = Array.isArray(myData.pendingOrRejectedCreated)
          ? myData.pendingOrRejectedCreated
          : []
        const joinedList = Array.isArray(myData.joinedGroups)
          ? myData.joinedGroups
          : []

        for (const item of [...pendingList, ...joinedList]) {
          const id = String(item?.groupId || item?.id || '')
          if (!id || merged.has(id)) continue
          merged.set(id, {
            id,
            name: item?.name || 'Phòng học',
            status: item?.status || 'Active',
            rejectionReason: item?.rejectionReason || item?.rejection_reason || '',
          })
        }
        setMyRooms([...merged.values()])
      } catch (error) {
        if (isCancelled) return
        if (error?.status === 401) {
          redirectToLogin({ expired: true })
        }
      } finally {
        if (!isCancelled) {
          setMyRoomsLoading(false)
        }
      }
    }

    checkGroupLimit()
    return () => {
      isCancelled = true
    }
  }, [isGuestBlocked, currentUserId, redirectToLogin])

  const facultyOptions = useMemo(() => {
    if (departments.length > 0) {
      return departments.map((dept) => ({
        id: dept.departmentId,
        code: dept.code || '',
        name: dept.name,
      }))
    }
    if (USE_MOCK_API) {
      return FACULTY_OPTIONS.map((name) => ({ id: '', code: '', name }))
    }
    return []
  }, [departments])

  const selectedFacultyOption = useMemo(() => {
    if (!formValues.faculty) return null
    return (
      facultyOptions.find(
        (opt) =>
          (formValues.departmentId && opt.id === formValues.departmentId) ||
          opt.name === formValues.faculty,
      ) || null
    )
  }, [facultyOptions, formValues.faculty, formValues.departmentId])

  const majorOptions = useMemo(() => {
    if (!formValues.faculty) return []
    return getMajorsForDepartment(selectedFacultyOption || formValues.faculty)
  }, [formValues.faculty, selectedFacultyOption])

  // Chặn gọn khách chưa đăng nhập ngay khi mở /rooms/create ở chế độ API thật (NFR-SEC-02)
  if (isGuestBlocked) {
    return (
      <Navigate
        to={`/login?redirect=${encodeURIComponent(CREATE_ROOM_PATH)}`}
        replace
        state={{ from: CREATE_ROOM_PATH, redirectTo: CREATE_ROOM_PATH }}
      />
    )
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
        const nextMajors = value
          ? getMajorsForDepartment(matchedDept || value)
          : []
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
        redirectToLogin({ expired: true })
        return
      }
      if (response?.success && response?.data) {
        setCreatedRoom(response.data)
        setGroupLimitInfo((prev) => {
          if (!prev) return prev
          const nextCount = prev.activeCount + 1
          return {
            ...prev,
            activeCount: nextCount,
            isAtLimit: nextCount >= prev.maxGroups,
          }
        })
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
    const isCreatedActive = createdRoom.status === 'Active'

    return (
      <div className="flex w-full flex-col gap-6">
        <section className="flex flex-col gap-2">
          <span className="text-xs font-bold uppercase leading-[17px] tracking-wide text-ulc-primary dark:text-ulc-dark-accent">
            {isCreatedActive ? 'PHÒNG HỌC  /  TẠO TRỰC TIẾP' : 'PHÒNG HỌC  /  XÁC NHẬN'}
          </span>
          <h1 className="text-3xl font-bold leading-tight tracking-tight text-ulc-text dark:text-ulc-dark-text sm:text-[38px] sm:leading-[52px]">
            {isCreatedActive ? 'Đã tạo phòng học thành công' : 'Đã gửi yêu cầu tạo phòng'}
          </h1>
          <p className="text-[15px] leading-[21px] text-ulc-secondary dark:text-ulc-dark-secondary">
            {isCreatedActive
              ? 'Phòng đã được kích hoạt ngay ở trạng thái Active và sẵn sàng đón thành viên.'
              : 'Yêu cầu của bạn đã vào hàng đợi của nhà trường và đang ở trạng thái Pending Approval.'}
          </p>
        </section>

        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          <section className="ulc-card flex flex-1 flex-col gap-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-2xl font-bold leading-[33px] text-ulc-text dark:text-ulc-dark-text">
                {createdRoom.name}
              </h2>
              {isCreatedActive ? (
                <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-success-bg px-3 py-2 text-xs font-semibold leading-[17px] text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Active (Đang hoạt động)</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-warning-bg px-3 py-2 text-xs font-semibold leading-[17px] text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                  <Clock className="h-3.5 w-3.5" />
                  <span>Pending Approval (Chờ phê duyệt)</span>
                </span>
              )}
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
              {createdRoom.groupType && (
                <div className="flex items-center justify-between gap-4">
                  <dt className="font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                    Loại phòng
                  </dt>
                  <dd className="text-right font-semibold text-ulc-text dark:text-ulc-dark-text">
                    {createdRoom.groupType}
                  </dd>
                </div>
              )}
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
            {isCreatedActive ? (
              <p className="text-sm leading-[19px] text-ulc-secondary dark:text-ulc-dark-secondary">
                Phòng đã xuất hiện ngay trong danh sách Khám phá phòng và bạn là trưởng nhóm.
              </p>
            ) : (
              <>
                <p className="text-sm leading-[19px] text-ulc-secondary dark:text-ulc-dark-secondary">
                  Phòng chưa xuất hiện trong kết quả tìm kiếm. Khi được duyệt, phòng
                  sẽ hoạt động và bạn trở thành trưởng nhóm.
                </p>
                <p className="text-[13px] leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
                  {USE_MOCK_API
                    ? 'Yêu cầu của bạn đã được lưu tạm ở chế độ Mock để theo dõi trạng thái Pending Approval ở đầu trang Khám phá phòng.'
                    : 'Yêu cầu của bạn đã được ghi nhận trên hệ thống ở trạng thái Pending Approval. Bạn có thể theo dõi trạng thái ở đầu trang Khám phá phòng.'}
                </p>
              </>
            )}

            <div className="mt-2 flex flex-col gap-2.5">
              {createdRoom.id && (
                <Link
                  to={`/rooms/${createdRoom.id}`}
                  className="ulc-btn-primary w-full"
                >
                  <span>{isCreatedActive ? 'Vào phòng học ngay' : 'Xem trạng thái phòng'}</span>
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
  const isDirectActiveUser =
    userRole === 'SchoolAdmin' ||
    (userRole === 'DepartmentAdmin' &&
      (!userFacultyId || !formValues.faculty || formValues.faculty === userFacultyId))

  return (
    <div className="flex w-full flex-col gap-6">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex flex-col gap-2">
          <span className="text-xs font-bold uppercase leading-[17px] tracking-wide text-ulc-primary dark:text-ulc-dark-accent">
            {isDirectActiveUser ? 'PHÒNG HỌC  /  QUẢN TRỊ VIÊN' : 'PHÒNG HỌC  /  YÊU CẦU MỚI'}
          </span>
          <h1 className="text-3xl font-bold leading-tight tracking-tight text-ulc-text dark:text-ulc-dark-text sm:text-[38px] sm:leading-[52px]">
            Tạo phòng học
          </h1>
        </div>

        <Link to="/rooms" className="ulc-btn-secondary shrink-0">
          <ArrowLeft className="h-4 w-4" />
          <span>Quay lại tìm phòng</span>
        </Link>
      </section>

      {/* Thông báo yêu cầu đăng nhập (chỉ hiện ở chế độ Mock vì chế độ thật đã điều hướng thẳng sang /login) */}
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
            onClick={() => redirectToLogin()}
            className="ulc-btn-primary shrink-0 py-2 text-xs"
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>Đăng nhập ngay</span>
          </button>
        </section>
      )}

      {/* Cảnh báo sớm giới hạn 10 nhóm theo BR-03 (không chặn UI) */}
      {groupLimitInfo?.isAtLimit && (
        <section
          role="status"
          className="flex flex-col justify-between gap-3 rounded-ulc-card border border-ulc-warning/40 bg-ulc-warning-bg px-5 py-4 text-ulc-warning dark:border-ulc-dark-warning/40 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="text-xs font-medium leading-[18px]">
              Bạn hiện đã đạt giới hạn{' '}
              <strong>
                {groupLimitInfo.activeCount}/{groupLimitInfo.maxGroups} nhóm
              </strong>{' '}
              đang tham gia / chờ duyệt (quy định BR-03). Yêu cầu tạo thêm phòng
              mới sẽ bị hệ thống từ chối cho tới khi bạn rời ít nhất 1 nhóm.
            </p>
          </div>
          <Link to="/rooms" className="ulc-btn-secondary shrink-0 py-2 text-xs">
            <span>Xem các phòng</span>
          </Link>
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
                {submitError || 'Vui lòng điền đầy đủ thông tin'}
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
                maxLength={MAX_NAME_LENGTH}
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
                  Từ 5 đến {MAX_NAME_LENGTH} ký tự, nêu rõ môn học hoặc mục tiêu
                  chính của nhóm.
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div className="flex flex-col gap-2">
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
                  maxLength={MAX_SUBJECT_LENGTH}
                  list="subject-suggestions"
                  placeholder="VD: Cơ sở Dữ liệu"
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
                  htmlFor="room-group-type"
                  className="text-sm font-semibold leading-[19px] text-ulc-text dark:text-ulc-dark-text"
                >
                  Loại phòng{' '}
                  <span className="text-ulc-danger dark:text-ulc-dark-danger">
                    *
                  </span>
                </label>
                <div className="relative">
                  <select
                    id="room-group-type"
                    name="groupType"
                    value={formValues.groupType}
                    onChange={handleInputChange}
                    disabled={isSubmitting}
                    className={getFieldClass(
                      'groupType',
                      'ulc-select appearance-none pr-9 cursor-pointer',
                    )}
                  >
                    {GROUP_TYPE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ulc-secondary dark:text-ulc-dark-secondary" />
                </div>
                {fieldErrors.groupType && (
                  <p className="text-[13px] leading-[18px] text-ulc-danger dark:text-ulc-dark-danger">
                    {fieldErrors.groupType}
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
                    disabled={
                      isSubmitting ||
                      (!USE_MOCK_API &&
                        (departmentsLoading || Boolean(departmentsError)))
                    }
                    className={getFieldClass(
                      'faculty',
                      'ulc-select appearance-none pr-9',
                      !USE_MOCK_API &&
                        (departmentsLoading || Boolean(departmentsError))
                        ? 'cursor-not-allowed bg-ulc-muted opacity-70 dark:bg-ulc-dark-muted'
                        : 'cursor-pointer',
                    )}
                  >
                    <option value="">
                      {!USE_MOCK_API && departmentsLoading
                        ? 'Đang tải danh sách khoa...'
                        : !USE_MOCK_API && departmentsError
                          ? 'Không tải được danh sách khoa'
                          : 'Chọn khoa'}
                    </option>
                    {facultyOptions.map((faculty) => (
                      <option key={faculty.id || faculty.name} value={faculty.name}>
                        {faculty.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ulc-secondary dark:text-ulc-dark-secondary" />
                </div>
                {!USE_MOCK_API && departmentsError && (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-ulc-sm border border-ulc-danger/40 bg-ulc-danger-bg px-3 py-2 text-xs text-ulc-danger dark:border-ulc-dark-danger/40 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger"
                  >
                    <span>{departmentsError}</span>
                    <button
                      type="button"
                      onClick={() => setDeptReloadTick((tick) => tick + 1)}
                      disabled={isSubmitting || departmentsLoading}
                      className="inline-flex items-center gap-1 rounded-ulc-sm border border-ulc-danger/40 bg-ulc-surface px-2 py-1 font-semibold text-ulc-danger transition-colors hover:bg-ulc-danger-bg dark:border-ulc-dark-danger/40 dark:bg-ulc-dark-surface dark:text-ulc-dark-danger dark:hover:bg-ulc-dark-danger-bg"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Thử lại</span>
                    </button>
                  </div>
                )}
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
                        maxLength={50}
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
                      className="mt-0.5 h-4 w-4 rounded border-ulc-border accent-ulc-primary dark:border-ulc-dark-border dark:accent-ulc-dark-accent"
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
                  {formValues.description.trim().length}/{MAX_DESCRIPTION_LENGTH}
                </span>
              </div>
              <textarea
                id="room-description"
                name="description"
                rows={4}
                maxLength={MAX_DESCRIPTION_LENGTH}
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
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-ulc-border accent-ulc-primary dark:border-ulc-dark-border dark:accent-ulc-dark-accent"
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
                disabled={isSubmitting || !formValues.purposeCommitted}
                title={
                  !formValues.purposeCommitted
                    ? 'Vui lòng tick xác nhận cam kết để mở nút tạo phòng'
                    : undefined
                }
                className="ulc-btn-primary"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{isDirectActiveUser ? 'Đang tạo phòng...' : 'Đang gửi yêu cầu...'}</span>
                  </>
                ) : (
                  <span>{isDirectActiveUser ? 'Tạo phòng ngay' : 'Gửi yêu cầu phê duyệt'}</span>
                )}
              </button>

              {isSubmitting ? (
                <button
                  type="button"
                  disabled
                  className="ulc-btn-secondary"
                >
                  Hủy bỏ
                </button>
              ) : (
                <Link to="/rooms" className="ulc-btn-secondary">
                  Hủy bỏ
                </Link>
              )}
            </div>
          </form>
        </section>

        <aside className="ulc-card flex w-full shrink-0 flex-col gap-4 p-6 lg:w-[340px]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold leading-[25px] text-ulc-text dark:text-ulc-dark-text">
              Theo dõi trạng thái phòng
            </h2>
            {groupLimitInfo && (
              <span className="rounded-ulc-badge bg-ulc-accent-soft px-2.5 py-0.5 text-xs font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                {groupLimitInfo.activeCount}/{groupLimitInfo.maxGroups}
              </span>
            )}
          </div>

          {myRoomsLoading ? (
            <div className="space-y-2.5">
              <div className="h-14 animate-pulse rounded-ulc-md bg-ulc-muted dark:bg-ulc-dark-muted" />
              <div className="h-14 animate-pulse rounded-ulc-md bg-ulc-muted dark:bg-ulc-dark-muted" />
            </div>
          ) : myRooms.length === 0 ? (
            <p className="text-sm text-ulc-secondary dark:text-ulc-dark-secondary">
              Bạn chưa có phòng hoặc yêu cầu tạo phòng nào.
            </p>
          ) : (
            <ul className="flex max-h-[420px] flex-col gap-2.5 overflow-y-auto pr-0.5">
              {myRooms.map((room) => {
                const meta = ROOM_STATUS_BADGE[room.status] || {
                  label: room.status,
                  cls: 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
                }
                return (
                  <li
                    key={room.id}
                    className="rounded-ulc-md border border-ulc-border p-3 transition-colors hover:bg-ulc-muted/60 dark:border-ulc-dark-border dark:hover:bg-ulc-dark-muted/60"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        to={`/rooms/${encodeURIComponent(room.id)}`}
                        className="line-clamp-2 text-sm font-semibold text-ulc-text hover:text-ulc-primary hover:underline dark:text-ulc-dark-text dark:hover:text-ulc-dark-accent"
                      >
                        {room.name}
                      </Link>
                      <span
                        className={`shrink-0 rounded-ulc-badge px-2 py-0.5 text-[11px] font-semibold ${meta.cls}`}
                      >
                        {meta.label}
                      </span>
                    </div>
                    {room.status === 'Rejected' && room.rejectionReason && (
                      <p className="mt-1.5 text-xs text-ulc-danger dark:text-ulc-dark-danger">
                        Lý do: {room.rejectionReason}
                      </p>
                    )}
                  </li>
                )
              })}
            </ul>
          )}

          <Link to="/rooms" className="ulc-btn-secondary w-full py-2.5 text-xs">
            <span>Xem tất cả phòng</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </aside>
      </div>
    </div>
  )
}
