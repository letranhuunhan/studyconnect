import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  Search,
  X,
  XCircle,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  DEFAULT_ROOMS_PAGE_SIZE,
  FULL_DEMO_ROOM_ID,
  GROUP_TYPE_OPTIONS,
  ROOM_PRIVACY,
  ROOM_STATUS,
  ROOM_TYPE_FILTER_OPTIONS,
  USE_MOCK_API,
  getAuthenticatedUser,
  getAvailableFilterOptions,
  getDepartments,
  getMajorsForDepartment,
  getMyStudyGroups,
  getPendingCreatedRooms,
  searchRooms,
} from '../services/roomApi'

const SEARCH_DEBOUNCE_MS = 350

const INITIAL_FILTERS = {
  keyword: '',
  subject: '',
  faculty: '',
  major: '',
  groupType: '',
  privacy: 'all',
}

const ROOM_STATUS_BADGE_META = {
  [ROOM_STATUS.ACTIVE]: {
    label: 'Hoạt động',
    className:
      'bg-ulc-success-bg text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success',
  },
  [ROOM_STATUS.FULL]: {
    label: 'Đã đầy',
    className:
      'bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning',
  },
  [ROOM_STATUS.PENDING_APPROVAL]: {
    label: 'Chờ duyệt',
    className:
      'bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning',
  },
  [ROOM_STATUS.LOCKED]: {
    label: 'Tạm khóa',
    className:
      'bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger',
  },
  [ROOM_STATUS.ARCHIVED]: {
    label: 'Đã lưu trữ',
    className:
      'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
  },
  [ROOM_STATUS.REJECTED]: {
    label: 'Bị từ chối',
    className:
      'bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger',
  },
}

function getRoomStatusBadgeMeta(status) {
  return (
    ROOM_STATUS_BADGE_META[status] || {
      label: status || 'Hoạt động',
      className:
        'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
    }
  )
}

function formatCreatedTime(isoString) {
  if (!isoString) return ''
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(isoString))
  } catch {
    return ''
  }
}

function getSubjectBadgeCode(subject) {
  if (!subject) return 'ULC'
  const cleaned = subject
    .replace(/\(.*?\)/g, ' ')
    .replace(/[&\-–—/]/g, ' ')
    .trim()
  const words = cleaned.split(/\s+/).filter(Boolean)
  if (words.length === 1) {
    return words[0].slice(0, 4).toUpperCase()
  }
  return words
    .slice(0, 4)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
}

export default function RoomsPage() {
  const navigate = useNavigate()
  const filterCatalog = useMemo(() => getAvailableFilterOptions(), [])

  const [departments, setDepartments] = useState([])
  const [departmentsLoading, setDepartmentsLoading] = useState(true)
  const [departmentsError, setDepartmentsError] = useState('')
  const [deptReloadTick, setDeptReloadTick] = useState(0)

  const [filters, setFilters] = useState(INITIAL_FILTERS)
  const [debouncedKeyword, setDebouncedKeyword] = useState('')
  const [page, setPage] = useState(1)

  const [rooms, setRooms] = useState([])
  const [discoveredSubjects, setDiscoveredSubjects] = useState([])
  const [unfilteredActiveTotal, setUnfilteredActiveTotal] = useState(null)
  const [pagination, setPagination] = useState({
    page: 1,
    limit: DEFAULT_ROOMS_PAGE_SIZE,
    total: 0,
    totalPages: 1,
  })
  const [meta, setMeta] = useState({
    total: 0,
    totalActiveAvailable: 0,
    hiddenFullCount: 0,
  })
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadTick, setReloadTick] = useState(0)
  const [pendingCreatedRooms, setPendingCreatedRooms] = useState(() =>
    USE_MOCK_API ? getPendingCreatedRooms() : [],
  )
  const [copiedRoomId, setCopiedRoomId] = useState('')
  const copyTimerRef = useRef(null)
  const listTopRef = useRef(null)

  useEffect(() => {
    let isCancelled = false

    const loadDepartments = async () => {
      setDepartmentsLoading(true)
      setDepartmentsError('')
      try {
        const deptList = await getDepartments()
        if (isCancelled) return
        if (Array.isArray(deptList)) {
          setDepartments(deptList)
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
  }, [deptReloadTick])

  useEffect(() => {
    let isCancelled = false

    const loadMyPendingRooms = async () => {
      if (!USE_MOCK_API && getAuthenticatedUser()) {
        try {
          const myData = await getMyStudyGroups()
          if (!isCancelled && Array.isArray(myData?.pendingOrRejectedCreated)) {
            setPendingCreatedRooms(
              myData.pendingOrRejectedCreated.map((item) => ({
                id: item.groupId,
                name: item.name,
                status: item.status,
                rejectionReason: item.rejectionReason,
                createdAt: item.createdAt,
              })),
            )
          }
        } catch {
          // Không chặn hiển thị danh sách phòng chính nếu gọi /me lỗi
        }
      }
    }

    loadMyPendingRooms()
    return () => {
      isCancelled = true
    }
  }, [])

  // Debounce từ khóa tìm kiếm 350ms để tránh spam API và nhấp nháy spinner khi gõ tiếng Việt
  useEffect(() => {
    if (filters.keyword === debouncedKeyword) {
      return undefined
    }
    const timerId = window.setTimeout(() => {
      setDebouncedKeyword(filters.keyword)
      setPage(1)
    }, SEARCH_DEBOUNCE_MS)

    return () => {
      window.clearTimeout(timerId)
    }
  }, [filters.keyword, debouncedKeyword])

  const facultySelectOptions = useMemo(() => {
    if (departments.length > 0) {
      return departments.map((dept) => ({
        value: USE_MOCK_API ? dept.name : dept.departmentId,
        label: dept.name,
        code: dept.code || '',
        department: dept,
      }))
    }
    if (USE_MOCK_API) {
      return filterCatalog.faculties.map((name) => ({
        value: name,
        label: name,
        code: '',
        department: { name },
      }))
    }
    return []
  }, [departments, filterCatalog.faculties])

  const selectedFacultyOption = useMemo(() => {
    if (!filters.faculty) return null
    return (
      facultySelectOptions.find((opt) => opt.value === filters.faculty) || null
    )
  }, [filters.faculty, facultySelectOptions])

  const majorOptions = useMemo(() => {
    if (!selectedFacultyOption) {
      return filterCatalog.allMajors
    }
    return getMajorsForDepartment(
      selectedFacultyOption.department || selectedFacultyOption.label,
    )
  }, [selectedFacultyOption, filterCatalog.allMajors])

  const subjectOptions = useMemo(() => {
    const merged = new Set(filterCatalog.subjects)
    discoveredSubjects.forEach((subject) => {
      if (subject) merged.add(subject)
    })
    return Array.from(merged).sort((a, b) => a.localeCompare(b, 'vi'))
  }, [filterCatalog.subjects, discoveredSubjects])

  const hasActiveFilters = Boolean(
    filters.keyword.trim() ||
      filters.subject ||
      filters.faculty ||
      filters.major ||
      filters.groupType ||
      filters.privacy !== 'all',
  )

  const hasAppliedFilters = Boolean(
    debouncedKeyword.trim() ||
      filters.subject ||
      filters.faculty ||
      filters.major ||
      filters.groupType ||
      filters.privacy !== 'all',
  )

  useEffect(() => {
    let isCancelled = false

    const loadRooms = async () => {
      setIsLoading(true)
      setLoadError('')
      try {
        const response = await searchRooms({
          keyword: debouncedKeyword,
          subject: filters.subject,
          faculty: filters.faculty,
          departmentId: !USE_MOCK_API ? filters.faculty : '',
          major: filters.major,
          groupType: filters.groupType,
          privacy: filters.privacy,
          page,
          limit: DEFAULT_ROOMS_PAGE_SIZE,
        })
        if (isCancelled) return
        if (response?.success && response?.data) {
          const nextRooms = response.data.rooms || []
          const nextPagination = response.data.pagination || {
            page,
            limit: DEFAULT_ROOMS_PAGE_SIZE,
            total: response.data.total ?? nextRooms.length,
            totalPages: Math.max(
              1,
              Math.ceil(
                (response.data.total ?? nextRooms.length) /
                  DEFAULT_ROOMS_PAGE_SIZE,
              ),
            ),
          }

          setRooms(nextRooms)
          setPagination(nextPagination)
          setMeta({
            total: response.data.total,
            totalActiveAvailable: response.data.totalActiveAvailable,
            hiddenFullCount: response.data.hiddenFullCount,
          })

          // Giữ lại các môn học thật từng nhận từ API để không bị mất khỏi dropdown sau khi lọc
          if (nextRooms.length > 0) {
            setDiscoveredSubjects((prev) => {
              const merged = new Set(prev)
              let changed = false
              nextRooms.forEach((room) => {
                if (room.subject && !merged.has(room.subject)) {
                  merged.add(room.subject)
                  changed = true
                }
              })
              return changed ? Array.from(merged) : prev
            })
          }

          // Chỉ cập nhật tổng số phòng đang hoạt động khi chưa áp dụng bộ lọc
          if (!hasAppliedFilters) {
            setUnfilteredActiveTotal(
              response.data.totalActiveAvailable ?? response.data.total,
            )
          }
        } else {
          setRooms([])
          setLoadError(
            response?.message || 'Không thể tải danh sách phòng học.',
          )
        }
      } catch {
        if (!isCancelled) {
          setRooms([])
          setLoadError('Không thể tải danh sách phòng học. Vui lòng thử lại.')
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false)
        }
      }
    }

    loadRooms()

    return () => {
      isCancelled = true
    }
  }, [
    debouncedKeyword,
    filters.subject,
    filters.faculty,
    filters.major,
    filters.groupType,
    filters.privacy,
    hasAppliedFilters,
    page,
    reloadTick,
  ])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const handleCopyRoomLink = async (event, roomId) => {
    event.stopPropagation()
    event.preventDefault()
    const directUrl = `${window.location.origin}/rooms/${roomId}`
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(directUrl)
      } else {
        const textarea = document.createElement('textarea')
        textarea.value = directUrl
        textarea.setAttribute('readonly', '')
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.select()
        document.execCommand('copy')
        document.body.removeChild(textarea)
      }
      setCopiedRoomId(roomId)
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current)
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedRoomId('')
      }, 2000)
    } catch {
      // Bỏ qua nếu trình duyệt chặn quyền clipboard
    }
  }

  const handleFilterChange = (event) => {
    const { name, value } = event.target
    setFilters((prev) => {
      if (name === 'faculty') {
        const matched = facultySelectOptions.find((opt) => opt.value === value)
        const validMajors = matched
          ? getMajorsForDepartment(matched.department || matched.label)
          : filterCatalog.allMajors
        const keepMajor = prev.major && validMajors.includes(prev.major)
        return {
          ...prev,
          faculty: value,
          major: keepMajor ? prev.major : '',
        }
      }
      return { ...prev, [name]: value }
    })

    if (name !== 'keyword') {
      setPage(1)
    }
  }

  const handleClearKeyword = () => {
    setFilters((prev) => ({ ...prev, keyword: '' }))
    setDebouncedKeyword('')
    setPage(1)
  }

  const handleResetFilters = () => {
    setFilters(INITIAL_FILTERS)
    setDebouncedKeyword('')
    setPage(1)
  }

  const handlePageChange = (nextPage) => {
    if (nextPage < 1 || nextPage > pagination.totalPages || nextPage === page) {
      return
    }
    setPage(nextPage)
    if (listTopRef.current) {
      listTopRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  const selectWrapperClass = 'relative w-full'
  const selectInputClass = 'ulc-select appearance-none pr-9 cursor-pointer'

  return (
    <div className="flex w-full flex-col gap-6">
      {/* Tiêu đề trang (Figma C01) */}
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex flex-col gap-2">
          <span className="text-xs font-bold uppercase leading-[17px] tracking-wide text-ulc-primary dark:text-ulc-dark-accent">
            PHÒNG HỌC  /  KHÁM PHÁ
          </span>
          <h1 className="text-3xl font-bold leading-tight tracking-tight text-ulc-text dark:text-ulc-dark-text sm:text-[38px] sm:leading-[52px]">
            Khám phá phòng học
          </h1>
          <p className="text-[15px] leading-[21px] text-ulc-secondary dark:text-ulc-dark-secondary">
            Tìm nhóm cùng môn hoặc ngành và xem thông tin trước khi tham gia.
          </p>
        </div>

        <Link to="/rooms/create" className="ulc-btn-primary shrink-0">
          <Plus className="h-4 w-4" />
          <span>Tạo phòng</span>
        </Link>
      </section>

      {/* Banner tổng quan màu xanh HCMUS (Figma C01) */}
      <section
        aria-label="Tổng quan phòng học đang hoạt động"
        className="flex flex-col gap-2 rounded-ulc-card bg-ulc-primary p-[22px] text-white dark:bg-ulc-primary-dark"
      >
        <span className="text-[11px] font-bold uppercase leading-[15px] tracking-wider text-ulc-on-primary-soft dark:text-ulc-dark-on-primary-soft">
          TỔNG QUAN PHÒNG HỌC
        </span>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <p className="text-xl font-bold leading-[28px] text-white sm:text-2xl sm:leading-[33px]">
              {unfilteredActiveTotal !== null
                ? `${unfilteredActiveTotal} phòng đang hoạt động & còn chỗ`
                : `${meta.total} phòng phù hợp`}
            </p>
            <p className="text-sm font-medium leading-[19px] text-ulc-on-primary-soft dark:text-ulc-dark-on-primary-soft">
              {hasAppliedFilters
                ? `Đang hiển thị ${meta.total} phòng phù hợp với bộ lọc hiện tại`
                : meta.hiddenFullCount > 0
                  ? `Đã tự động ẩn ${meta.hiddenFullCount} phòng đã đủ sĩ số (Full) khỏi danh sách tìm kiếm`
                  : 'Chỉ hiển thị phòng đang hoạt động và còn chỗ'}
            </p>
          </div>

          {/* Nút demo phòng Full hardcode: CHỈ hiển thị khi bật VITE_USE_MOCK_API === 'true' */}
          {USE_MOCK_API && (
            <Link
              to={`/rooms/${FULL_DEMO_ROOM_ID}`}
              className="inline-flex items-center gap-1.5 rounded-ulc-control border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Mở thử link trực tiếp phòng đã đầy (Demo Waitlist)</span>
            </Link>
          )}
        </div>
      </section>

      {/* Khu vực phòng người dùng vừa tạo (Pending Approval / Rejected) */}
      {pendingCreatedRooms.length > 0 && (
        <section
          aria-label="Phòng học bạn đã gửi yêu cầu tạo"
          className="rounded-ulc-card border border-ulc-border bg-ulc-muted p-5 dark:border-ulc-dark-border dark:bg-ulc-dark-muted"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-base font-bold leading-[22px] text-ulc-text dark:text-ulc-dark-text">
                  Yêu cầu tạo phòng của bạn ({pendingCreatedRooms.length})
                </h2>
                <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-warning-bg px-3 py-1 text-xs font-semibold leading-[17px] text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                  <Clock className="h-3.5 w-3.5" />
                  <span>Chờ duyệt / Đã phản hồi</span>
                </span>
              </div>
              <p className="text-[13px] leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
                Các phòng chờ Admin phê duyệt sẽ tự động hiển thị công khai sau
                khi được duyệt.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {pendingCreatedRooms.map((room) => {
              const isRejected = room.status === ROOM_STATUS.REJECTED
              const isPrivate = room.privacy === ROOM_PRIVACY.PRIVATE
              const detailLinkState = isRejected
                ? { rejectionReason: room.rejectionReason }
                : undefined
              return (
                <article
                  key={room.id}
                  onClick={() =>
                    navigate(
                      `/rooms/${room.id}`,
                      detailLinkState ? { state: detailLinkState } : undefined,
                    )
                  }
                  className="ulc-card flex cursor-pointer flex-col justify-between gap-3 p-[18px] transition-colors hover:border-ulc-primary dark:hover:border-ulc-dark-accent"
                >
                  <div className="flex flex-col gap-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {isRejected ? (
                        <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-danger-bg px-2.5 py-[5px] text-xs font-semibold leading-[17px] text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger">
                          <XCircle className="h-3 w-3" />
                          <span>Bị từ chối</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-warning-bg px-2.5 py-[5px] text-xs font-semibold leading-[17px] text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                          <Clock className="h-3 w-3" />
                          <span>Chờ phê duyệt</span>
                        </span>
                      )}

                      {room.privacy && (
                        <span
                          className={
                            isPrivate
                              ? 'inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-muted px-2.5 py-[5px] text-xs font-semibold leading-[17px] text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary'
                              : 'inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-accent-soft px-2.5 py-[5px] text-xs font-semibold leading-[17px] text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
                          }
                        >
                          {isPrivate ? (
                            <>
                              <Lock className="h-3 w-3" />
                              <span>Riêng tư</span>
                            </>
                          ) : (
                            <>
                              <Globe className="h-3 w-3" />
                              <span>Công khai</span>
                            </>
                          )}
                        </span>
                      )}
                    </div>

                    <h3 className="line-clamp-2 text-base font-bold leading-[22px] text-ulc-text dark:text-ulc-dark-text">
                      <Link
                        to={`/rooms/${room.id}`}
                        state={detailLinkState}
                        onClick={(event) => event.stopPropagation()}
                        className="hover:underline"
                      >
                        {room.name}
                      </Link>
                    </h3>

                    {room.subject && (
                      <p className="text-xs leading-[17px] text-ulc-secondary dark:text-ulc-dark-secondary">
                        <span className="font-semibold text-ulc-text dark:text-ulc-dark-text">
                          {room.subject}
                        </span>
                        {room.faculty ? ` · ${room.faculty}` : ''}
                        {room.major ? ` (${room.major})` : ''}
                      </p>
                    )}

                    {isRejected && room.rejectionReason && (
                      <p className="rounded-ulc-sm bg-ulc-danger-bg px-2.5 py-1.5 text-xs leading-[17px] text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger">
                        Lý do: {room.rejectionReason}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-ulc-border pt-3 text-xs leading-[17px] text-ulc-secondary dark:border-ulc-dark-border dark:text-ulc-dark-secondary">
                    <span>
                      {room.maxMembers
                        ? `Sĩ số tối đa: ${room.maxMembers}`
                        : 'Xem trạng thái'}
                    </span>
                    <span>{formatCreatedTime(room.createdAt)}</span>
                  </div>
                </article>
              )
            })}
          </div>
        </section>
      )}

      {/* Thanh tìm kiếm và bộ lọc 5 tiêu chí (Figma C01 + group_type FR-JOIN-01) */}
      <section
        ref={listTopRef}
        aria-label="Tìm kiếm và bộ lọc phòng học"
        className="flex scroll-mt-24 flex-col gap-3"
      >
        <div className="flex flex-col gap-2">
          <div className="relative w-full">
            <label htmlFor="room-search" className="sr-only">
              Tìm kiếm phòng học
            </label>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ulc-secondary dark:text-ulc-dark-secondary" />
            <input
              id="room-search"
              name="keyword"
              type="text"
              value={filters.keyword}
              onChange={handleFilterChange}
              placeholder="Tìm theo tên phòng, môn học hoặc mô tả…"
              className="ulc-input pl-10 pr-9"
            />
            {filters.keyword && (
              <button
                type="button"
                onClick={handleClearKeyword}
                aria-label="Xóa từ khóa tìm kiếm"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-ulc-sm p-1 text-ulc-secondary transition-colors hover:bg-ulc-muted hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted dark:hover:text-ulc-dark-text"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
            <div className={selectWrapperClass}>
              <label htmlFor="filter-subject" className="sr-only">
                Môn học
              </label>
              <select
                id="filter-subject"
                name="subject"
                value={filters.subject}
                onChange={handleFilterChange}
                className={selectInputClass}
              >
                <option value="">Môn học (Tất cả)</option>
                {subjectOptions.map((subject) => (
                  <option key={subject} value={subject}>
                    {subject}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ulc-secondary dark:text-ulc-dark-secondary" />
            </div>

            <div className={selectWrapperClass}>
              <label htmlFor="filter-faculty" className="sr-only">
                Khoa
              </label>
              <select
                id="filter-faculty"
                name="faculty"
                value={filters.faculty}
                onChange={handleFilterChange}
                disabled={
                  !USE_MOCK_API &&
                  (departmentsLoading || Boolean(departmentsError))
                }
                className={[
                  selectInputClass,
                  !USE_MOCK_API &&
                  (departmentsLoading || Boolean(departmentsError))
                    ? 'cursor-not-allowed opacity-70'
                    : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <option value="">
                  {!USE_MOCK_API && departmentsLoading
                    ? 'Đang tải danh sách khoa...'
                    : !USE_MOCK_API && departmentsError
                      ? 'Không tải được khoa'
                      : 'Khoa (Tất cả)'}
                </option>
                {facultySelectOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ulc-secondary dark:text-ulc-dark-secondary" />
            </div>

            <div className={selectWrapperClass}>
              <label htmlFor="filter-major" className="sr-only">
                Ngành
              </label>
              <select
                id="filter-major"
                name="major"
                value={filters.major}
                onChange={handleFilterChange}
                className={selectInputClass}
              >
                <option value="">Ngành (Tất cả)</option>
                {majorOptions.map((major) => (
                  <option key={major} value={major}>
                    {major}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ulc-secondary dark:text-ulc-dark-secondary" />
            </div>

            <div className={selectWrapperClass}>
              <label htmlFor="filter-group-type" className="sr-only">
                Loại phòng
              </label>
              <select
                id="filter-group-type"
                name="groupType"
                value={filters.groupType}
                onChange={handleFilterChange}
                className={selectInputClass}
              >
                <option value="">Loại phòng (Tất cả)</option>
                {GROUP_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ulc-secondary dark:text-ulc-dark-secondary" />
            </div>

            <div className={selectWrapperClass}>
              <label htmlFor="filter-privacy" className="sr-only">
                Chế độ phòng
              </label>
              <select
                id="filter-privacy"
                name="privacy"
                value={filters.privacy}
                onChange={handleFilterChange}
                className={selectInputClass}
              >
                {ROOM_TYPE_FILTER_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.value === 'all' ? 'Chế độ (Tất cả)' : option.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ulc-secondary dark:text-ulc-dark-secondary" />
            </div>
          </div>
        </div>

        {/* Thông báo lỗi tải danh sách khoa ở chế độ API thật (không fallback cứng) */}
        {!USE_MOCK_API && departmentsError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-ulc-control border border-ulc-danger/40 bg-ulc-danger-bg px-4 py-2.5 text-xs text-ulc-danger dark:border-ulc-dark-danger/40 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{departmentsError}</span>
            </div>
            <button
              type="button"
              onClick={() => setDeptReloadTick((tick) => tick + 1)}
              className="inline-flex items-center gap-1.5 rounded-ulc-sm border border-ulc-danger/40 bg-ulc-surface px-2.5 py-1 font-semibold text-ulc-danger transition-colors hover:bg-ulc-danger-bg dark:border-ulc-dark-danger/40 dark:bg-ulc-dark-surface dark:text-ulc-dark-danger dark:hover:bg-ulc-dark-danger-bg"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Thử lại</span>
            </button>
          </div>
        )}

        {/* Hàng trạng thái kết quả & nút xóa bộ lọc */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-bold leading-[28px] text-ulc-text dark:text-ulc-dark-text">
              {meta.total} phòng phù hợp
            </h2>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 rounded-ulc-control bg-ulc-accent-soft px-3 py-1.5 text-xs font-semibold leading-[17px] text-ulc-primary transition-colors hover:bg-[#DCE6FF] dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent dark:hover:bg-[#283963]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Xóa bộ lọc</span>
              </button>
            )}
          </div>

          <p className="text-[13px] leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
            Chỉ hiển thị phòng đang hoạt động và còn chỗ
          </p>
        </div>
      </section>

      {/* Lưới thẻ phòng học hoặc trạng thái tải / lỗi / rỗng */}
      {isLoading ? (
        <div className="ulc-card flex min-h-[240px] flex-col items-center justify-center gap-3 p-10 text-ulc-secondary dark:text-ulc-dark-secondary">
          <Loader2 className="h-7 w-7 animate-spin text-ulc-primary dark:text-ulc-dark-accent" />
          <p className="text-sm font-medium">Đang tải danh sách phòng học...</p>
        </div>
      ) : loadError ? (
        <section
          role="alert"
          className="flex flex-col items-start gap-3 rounded-ulc-card border border-ulc-danger/50 bg-ulc-danger-bg p-6 text-ulc-danger dark:border-ulc-dark-danger/45 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <h2 className="text-lg font-bold">Không thể tải danh sách phòng học</h2>
          </div>
          <p className="text-sm leading-[20px] opacity-90">{loadError}</p>
          <button
            type="button"
            onClick={() => setReloadTick((tick) => tick + 1)}
            className="ulc-btn-secondary py-2 text-xs"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Thử tải lại</span>
          </button>
        </section>
      ) : rooms.length === 0 ? (
        <section
          role="status"
          className="flex flex-col items-start gap-2.5 rounded-ulc-card border border-ulc-border bg-ulc-muted p-6 dark:border-ulc-dark-border dark:bg-ulc-dark-muted"
        >
          <h2 className="text-2xl font-bold leading-[33px] text-ulc-text dark:text-ulc-dark-text">
            Không tìm thấy phòng phù hợp
          </h2>
          <p className="max-w-xl text-[15px] leading-[21px] text-ulc-secondary dark:text-ulc-dark-secondary">
            Thử đổi từ khóa hoặc bỏ bớt bộ lọc để xem thêm phòng đang hoạt động.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="ulc-btn-secondary"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Xóa bộ lọc</span>
              </button>
            )}
            <Link to="/rooms/create" className="ulc-btn-primary">
              <Plus className="h-4 w-4" />
              <span>Tạo phòng</span>
            </Link>
          </div>
        </section>
      ) : (
        <div className="flex flex-col gap-5">
          <section
            aria-label="Kết quả danh sách phòng học"
            className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
          >
            {rooms.map((room) => {
              const isPrivate = room.privacy === ROOM_PRIVACY.PRIVATE
              const subjectCode = getSubjectBadgeCode(room.subject)
              const statusMeta = getRoomStatusBadgeMeta(room.status)

              return (
                <article
                  key={room.id}
                  onClick={() => navigate(`/rooms/${room.id}`)}
                  className="ulc-card group flex cursor-pointer flex-col gap-[11px] p-[18px] transition-colors hover:border-ulc-primary dark:hover:border-ulc-dark-accent"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center rounded-ulc-sm bg-ulc-accent-soft px-[9px] py-[7px] text-xs font-bold leading-[17px] text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                        {subjectCode}
                      </span>
                      {room.groupType && (
                        <span className="inline-flex items-center rounded-ulc-sm bg-ulc-muted px-2 py-[5px] text-[11px] font-semibold leading-[15px] text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
                          {room.groupType}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={
                          isPrivate
                            ? 'inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-warning-bg px-2.5 py-[5px] text-xs font-semibold leading-[17px] text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning'
                            : 'inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-accent-soft px-2.5 py-[5px] text-xs font-semibold leading-[17px] text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
                        }
                      >
                        {isPrivate ? (
                          <>
                            <Lock className="h-3 w-3" />
                            <span>Riêng tư</span>
                          </>
                        ) : (
                          <span>Công khai</span>
                        )}
                      </span>

                      <span
                        className={`inline-flex items-center rounded-ulc-badge px-3 py-[5px] text-xs font-semibold leading-[17px] ${statusMeta.className}`}
                      >
                        {statusMeta.label}
                      </span>
                    </div>
                  </div>

                  <h3 className="line-clamp-2 text-base font-bold leading-[22px] text-ulc-text transition-colors group-hover:text-ulc-primary dark:text-ulc-dark-text dark:group-hover:text-ulc-dark-accent">
                    <Link
                      to={`/rooms/${room.id}`}
                      onClick={(event) => event.stopPropagation()}
                      className="hover:underline"
                    >
                      {room.name}
                    </Link>
                  </h3>

                  <p className="line-clamp-3 text-[13px] leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
                    {room.description}
                  </p>

                  <div className="flex-1" />

                  <p className="text-xs leading-[17px] text-ulc-secondary dark:text-ulc-dark-secondary">
                    <span className="font-medium text-ulc-text dark:text-ulc-dark-text">
                      {room.subject}
                    </span>{' '}
                    · {room.faculty} — {room.major}
                  </p>

                  <div className="h-px w-full bg-ulc-border dark:bg-ulc-dark-border" />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[13px] leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
                      {room.currentMembers} / {room.maxMembers} thành viên
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={(event) => handleCopyRoomLink(event, room.id)}
                        title="Sao chép link trực tiếp phòng học"
                        className="inline-flex items-center gap-1 rounded-ulc-sm border border-ulc-border bg-ulc-muted px-2 py-1 text-xs font-semibold text-ulc-secondary transition-colors hover:border-ulc-primary hover:text-ulc-primary dark:border-ulc-dark-border dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary dark:hover:border-ulc-dark-accent dark:hover:text-ulc-dark-accent"
                      >
                        {copiedRoomId === room.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-ulc-success dark:text-ulc-dark-success" />
                            <span className="text-ulc-success dark:text-ulc-dark-success">
                              Đã chép
                            </span>
                          </>
                        ) : (
                          <>
                            <Link2 className="h-3.5 w-3.5" />
                            <span>Copy link</span>
                          </>
                        )}
                      </button>

                      <Link
                        to={`/rooms/${room.id}`}
                        onClick={(event) => event.stopPropagation()}
                        className="inline-flex items-center gap-1 text-[13px] font-semibold leading-[18px] text-ulc-primary transition-colors hover:underline dark:text-ulc-dark-accent"
                      >
                        <span>Xem chi tiết</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                </article>
              )
            })}
          </section>

          {/* Thanh phân trang */}
          {pagination.totalPages > 1 && (
            <nav
              aria-label="Phân trang danh sách phòng học"
              className="ulc-card flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <span className="text-xs font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                Hiển thị {(pagination.page - 1) * pagination.limit + 1}–
                {Math.min(pagination.page * pagination.limit, pagination.total)}{' '}
                trên tổng {pagination.total} phòng
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handlePageChange(pagination.page - 1)}
                  disabled={pagination.page <= 1 || isLoading}
                  className="ulc-btn-secondary px-3 py-1.5 text-xs"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Trang trước</span>
                </button>

                <span className="px-2 text-xs font-semibold text-ulc-text dark:text-ulc-dark-text">
                  Trang {pagination.page}/{pagination.totalPages}
                </span>

                <button
                  type="button"
                  onClick={() => handlePageChange(pagination.page + 1)}
                  disabled={
                    pagination.page >= pagination.totalPages || isLoading
                  }
                  className="ulc-btn-secondary px-3 py-1.5 text-xs"
                >
                  <span>Trang sau</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </nav>
          )}
        </div>
      )}
    </div>
  )
}
