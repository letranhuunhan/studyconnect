import {
  ArrowRight,
  ChevronDown,
  Clock,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ROOM_PRIVACY,
  ROOM_TYPE_FILTER_OPTIONS,
  getAvailableFilterOptions,
  getPendingCreatedRooms,
  searchRooms,
} from '../services/roomApi'

const INITIAL_FILTERS = {
  keyword: '',
  subject: '',
  faculty: '',
  major: '',
  privacy: 'all',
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
  const filterCatalog = useMemo(() => getAvailableFilterOptions(), [])

  const [filters, setFilters] = useState(INITIAL_FILTERS)
  const [rooms, setRooms] = useState([])
  const [meta, setMeta] = useState({
    total: 0,
    totalActiveAvailable: 0,
    hiddenFullCount: 0,
  })
  const [isLoading, setIsLoading] = useState(true)
  const [pendingCreatedRooms] = useState(() => getPendingCreatedRooms())
  const [selectedRoom, setSelectedRoom] = useState(null)

  const majorOptions = useMemo(() => {
    if (filters.faculty && filterCatalog.majorsByFaculty[filters.faculty]) {
      return filterCatalog.majorsByFaculty[filters.faculty]
    }
    return filterCatalog.allMajors
  }, [filters.faculty, filterCatalog])

  const hasActiveFilters = Boolean(
    filters.keyword.trim() ||
      filters.subject ||
      filters.faculty ||
      filters.major ||
      filters.privacy !== 'all',
  )

  useEffect(() => {
    let isCancelled = false

    const loadRooms = async () => {
      setIsLoading(true)
      try {
        const response = await searchRooms(filters)
        if (!isCancelled && response?.success) {
          setRooms(response.data.rooms)
          setMeta({
            total: response.data.total,
            totalActiveAvailable: response.data.totalActiveAvailable,
            hiddenFullCount: response.data.hiddenFullCount,
          })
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
  }, [filters])

  useEffect(() => {
    if (!selectedRoom) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setSelectedRoom(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedRoom])

  const handleFilterChange = (event) => {
    const { name, value } = event.target
    setFilters((prev) => {
      if (name === 'faculty') {
        const validMajors = value
          ? filterCatalog.majorsByFaculty[value] || []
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
  }

  const handleResetFilters = () => {
    setFilters(INITIAL_FILTERS)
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

      {/* Banner tổng quan màu xanh HCMUS (Figma C01: #11359A Light / #102455 Dark) */}
      <section
        aria-label="Tổng quan phòng học đang hoạt động"
        className="flex flex-col gap-[7px] rounded-ulc-card bg-ulc-primary p-[22px] text-white dark:bg-ulc-primary-dark"
      >
        <span className="text-[11px] font-bold uppercase leading-[15px] tracking-wider text-ulc-on-primary-soft dark:text-ulc-dark-on-primary-soft">
          TỔNG QUAN PHÒNG HỌC
        </span>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xl font-bold leading-[28px] text-white sm:text-2xl sm:leading-[33px]">
            {meta.totalActiveAvailable} phòng đang hoạt động &amp; còn chỗ
          </p>
          <p className="text-sm font-medium leading-[19px] text-ulc-on-primary-soft dark:text-ulc-dark-on-primary-soft">
            {meta.hiddenFullCount > 0
              ? `Đã tự động ẩn ${meta.hiddenFullCount} phòng đã đủ sĩ số (Full)`
              : 'Chỉ hiển thị phòng đang hoạt động và còn chỗ'}
          </p>
        </div>
      </section>

      {/* Khu vực phòng người dùng vừa tạo (Pending Approval trong localStorage) */}
      {pendingCreatedRooms.length > 0 && (
        <section
          aria-label="Phòng học chờ Admin duyệt"
          className="rounded-ulc-card border border-ulc-border bg-ulc-muted p-5 dark:border-ulc-dark-border dark:bg-ulc-dark-muted"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-base font-bold leading-[22px] text-ulc-text dark:text-ulc-dark-text">
                  Phòng học bạn vừa tạo ({pendingCreatedRooms.length})
                </h2>
                <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-warning-bg px-3 py-1 text-xs font-semibold leading-[17px] text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                  <Clock className="h-3.5 w-3.5" />
                  <span>Pending Approval</span>
                </span>
              </div>
              <p className="text-[13px] leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
                Các phòng này đang chờ Admin phê duyệt và sẽ tự động hiển thị công khai sau khi được duyệt.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {pendingCreatedRooms.map((room) => {
              const isPrivate = room.privacy === ROOM_PRIVACY.PRIVATE
              return (
                <article
                  key={room.id}
                  className="ulc-card flex flex-col justify-between gap-3 p-[18px]"
                >
                  <div className="flex flex-col gap-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-warning-bg px-2.5 py-[5px] text-xs font-semibold leading-[17px] text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                        <Clock className="h-3 w-3" />
                        <span>Pending Approval</span>
                      </span>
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
                    </div>

                    <h3 className="line-clamp-2 text-base font-bold leading-[22px] text-ulc-text dark:text-ulc-dark-text">
                      {room.name}
                    </h3>

                    <p className="text-xs leading-[17px] text-ulc-secondary dark:text-ulc-dark-secondary">
                      <span className="font-semibold text-ulc-text dark:text-ulc-dark-text">
                        {room.subject}
                      </span>{' '}
                      · {room.faculty} ({room.major})
                    </p>
                  </div>

                  <div className="flex items-center justify-between border-t border-ulc-border pt-3 text-xs leading-[17px] text-ulc-secondary dark:border-ulc-dark-border dark:text-ulc-dark-secondary">
                    <span>Sĩ số tối đa: {room.maxMembers}</span>
                    <span>{formatCreatedTime(room.createdAt)}</span>
                  </div>
                </article>
              )
            })}
          </div>
        </section>
      )}

      {/* Thanh tìm kiếm và bộ lọc 4 tiêu chí (Figma C01) */}
      <section aria-label="Tìm kiếm và bộ lọc phòng học" className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-12">
          {/* Ô tìm kiếm từ khóa (hỗ trợ tìm không dấu) */}
          <div className="relative sm:col-span-2 lg:col-span-4">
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
              placeholder="Tìm theo tên phòng hoặc môn học…"
              className="ulc-input pl-10 pr-9"
            />
            {filters.keyword && (
              <button
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, keyword: '' }))}
                aria-label="Xóa từ khóa tìm kiếm"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-ulc-sm p-1 text-ulc-secondary transition-colors hover:bg-ulc-muted hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted dark:hover:text-ulc-dark-text"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* 1. Môn học */}
          <div className={`${selectWrapperClass} lg:col-span-2`}>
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
              {filterCatalog.subjects.map((subject) => (
                <option key={subject} value={subject}>
                  {subject}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ulc-secondary dark:text-ulc-dark-secondary" />
          </div>

          {/* 2. Khoa */}
          <div className={`${selectWrapperClass} lg:col-span-2`}>
            <label htmlFor="filter-faculty" className="sr-only">
              Khoa
            </label>
            <select
              id="filter-faculty"
              name="faculty"
              value={filters.faculty}
              onChange={handleFilterChange}
              className={selectInputClass}
            >
              <option value="">Khoa (Tất cả)</option>
              {filterCatalog.faculties.map((faculty) => (
                <option key={faculty} value={faculty}>
                  {faculty}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ulc-secondary dark:text-ulc-dark-secondary" />
          </div>

          {/* 3. Ngành */}
          <div className={`${selectWrapperClass} lg:col-span-2`}>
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

          {/* 4. Loại phòng */}
          <div className={`${selectWrapperClass} lg:col-span-2`}>
            <label htmlFor="filter-privacy" className="sr-only">
              Loại phòng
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

        {/* Hàng trạng thái kết quả & nút xóa bộ lọc (Figma C01) */}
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

      {/* Lưới thẻ phòng học hoặc trạng thái tải / rỗng */}
      {isLoading ? (
        <div className="ulc-card flex min-h-[240px] flex-col items-center justify-center gap-3 p-10 text-ulc-secondary dark:text-ulc-dark-secondary">
          <Loader2 className="h-7 w-7 animate-spin text-ulc-primary dark:text-ulc-dark-accent" />
          <p className="text-sm font-medium">Đang tải danh sách phòng học...</p>
        </div>
      ) : rooms.length === 0 ? (
        /* Trạng thái kết quả rỗng theo Figma C06 */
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
        /* Lưới 3 cột thẻ phòng học theo Figma C01 */
        <section
          aria-label="Kết quả danh sách phòng học"
          className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
        >
          {rooms.map((room) => {
            const isPrivate = room.privacy === ROOM_PRIVACY.PRIVATE
            const subjectCode = getSubjectBadgeCode(room.subject)

            return (
              <article
                key={room.id}
                className="ulc-card group flex flex-col gap-[11px] p-[18px] transition-colors hover:border-ulc-primary dark:hover:border-ulc-dark-accent"
              >
                {/* Hàng mã môn + loại phòng + trạng thái hoạt động */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center rounded-ulc-sm bg-ulc-accent-soft px-[9px] py-[7px] text-xs font-bold leading-[17px] text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                    {subjectCode}
                  </span>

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

                    <span className="inline-flex items-center rounded-ulc-badge bg-ulc-success-bg px-3 py-[5px] text-xs font-semibold leading-[17px] text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success">
                      Hoạt động
                    </span>
                  </div>
                </div>

                {/* Tên phòng (Heading S: 16/22 Bold) */}
                <h3 className="line-clamp-2 text-base font-bold leading-[22px] text-ulc-text transition-colors group-hover:text-ulc-primary dark:text-ulc-dark-text dark:group-hover:text-ulc-dark-accent">
                  {room.name}
                </h3>

                {/* Mô tả ngắn (Body S: 13/18 Regular) */}
                <p className="line-clamp-3 text-[13px] leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
                  {room.description}
                </p>

                {/* Căn đáy thẻ */}
                <div className="flex-1" />

                {/* Môn học · Khoa · Ngành (12/17 Regular) */}
                <p className="text-xs leading-[17px] text-ulc-secondary dark:text-ulc-dark-secondary">
                  <span className="font-medium text-ulc-text dark:text-ulc-dark-text">
                    {room.subject}
                  </span>{' '}
                  · {room.faculty} — {room.major}
                </p>

                {/* Đường phân cách 1px */}
                <div className="h-px w-full bg-ulc-border dark:bg-ulc-dark-border" />

                {/* Sức chứa và thao tác */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
                    {room.currentMembers} / {room.maxMembers} thành viên
                  </span>

                  <button
                    type="button"
                    onClick={() => setSelectedRoom(room)}
                    className="inline-flex items-center gap-1 text-[13px] font-semibold leading-[18px] text-ulc-primary transition-colors hover:underline dark:text-ulc-dark-accent"
                  >
                    <span>Xem phòng</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </article>
            )
          })}
        </section>
      )}

      {/* Modal chi tiết phòng (phong cách Figma C02) */}
      {selectedRoom && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="room-preview-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(5,9,18,0.48)] p-4 dark:bg-[rgba(5,9,18,0.72)]"
          onClick={() => setSelectedRoom(null)}
        >
          <div
            className="ulc-card max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6"
            onClick={(event) => event.stopPropagation()}
          >
            {/* Header Modal */}
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-bold uppercase leading-[17px] tracking-wide text-ulc-primary dark:text-ulc-dark-accent">
                  KHÁM PHÁ PHÒNG  /  CHI TIẾT
                </span>
                <h2
                  id="room-preview-title"
                  className="text-2xl font-bold leading-[33px] text-ulc-text dark:text-ulc-dark-text"
                >
                  {selectedRoom.name}
                </h2>
                <p className="text-sm leading-[19px] text-ulc-secondary dark:text-ulc-dark-secondary">
                  {selectedRoom.faculty} ·{' '}
                  {selectedRoom.privacy === ROOM_PRIVACY.PRIVATE
                    ? 'Phòng riêng tư'
                    : 'Phòng công khai'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedRoom(null)}
                aria-label="Đóng chi tiết phòng"
                className="rounded-ulc-sm p-1.5 text-ulc-secondary transition-colors hover:bg-ulc-muted hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted dark:hover:text-ulc-dark-text"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Khung thông tin nhanh (Figma C02: #EAF0FF / #202E51) */}
            <div className="mt-5 flex flex-col gap-3 rounded-ulc-card border border-ulc-border bg-ulc-accent-soft p-5 dark:border-ulc-dark-border dark:bg-ulc-dark-accent-soft">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-ulc-badge bg-ulc-success-bg px-3 py-1.5 text-xs font-semibold leading-[17px] text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success">
                  Đang hoạt động
                </span>

                {selectedRoom.requireApproval ? (
                  <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-warning-bg px-3 py-1.5 text-xs font-semibold leading-[17px] text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Cần duyệt thành viên</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-ulc-badge bg-ulc-surface px-3 py-1.5 text-xs font-semibold leading-[17px] text-ulc-primary dark:bg-ulc-dark-surface dark:text-ulc-dark-accent">
                    Vào trực tiếp
                  </span>
                )}

                {selectedRoom.hasJoinCode && (
                  <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-surface px-3 py-1.5 text-xs font-semibold leading-[17px] text-ulc-text dark:bg-ulc-dark-surface dark:text-ulc-dark-text">
                    <KeyRound className="h-3.5 w-3.5 text-ulc-primary dark:text-ulc-dark-accent" />
                    <span>Yêu cầu mã tham gia</span>
                  </span>
                )}
              </div>

              <p className="text-base font-bold leading-[22px] text-ulc-text dark:text-ulc-dark-text">
                {selectedRoom.subject}
              </p>
              <p className="text-sm leading-[21px] text-ulc-secondary dark:text-ulc-dark-secondary">
                {selectedRoom.description}
              </p>
            </div>

            {/* Chi tiết các thuộc tính phòng (Figma C02 key-value rows) */}
            <dl className="mt-5 flex flex-col gap-3 rounded-ulc-card border border-ulc-border bg-ulc-surface p-5 text-sm dark:border-ulc-dark-border dark:bg-ulc-dark-surface">
              <div className="flex items-center justify-between gap-4">
                <dt className="font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                  Khoa
                </dt>
                <dd className="text-right font-semibold text-ulc-text dark:text-ulc-dark-text">
                  {selectedRoom.faculty}
                </dd>
              </div>
              <div className="h-px w-full bg-ulc-border dark:bg-ulc-dark-border" />
              <div className="flex items-center justify-between gap-4">
                <dt className="font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                  Ngành
                </dt>
                <dd className="text-right font-semibold text-ulc-text dark:text-ulc-dark-text">
                  {selectedRoom.major}
                </dd>
              </div>
              <div className="h-px w-full bg-ulc-border dark:bg-ulc-dark-border" />
              <div className="flex items-center justify-between gap-4">
                <dt className="font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                  Thành viên
                </dt>
                <dd className="text-right font-semibold text-ulc-text dark:text-ulc-dark-text">
                  {selectedRoom.currentMembers} / {selectedRoom.maxMembers} (còn{' '}
                  {selectedRoom.maxMembers - selectedRoom.currentMembers} chỗ)
                </dd>
              </div>
              <div className="h-px w-full bg-ulc-border dark:bg-ulc-dark-border" />
              <div className="flex items-center justify-between gap-4">
                <dt className="font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                  Trưởng nhóm
                </dt>
                <dd className="text-right font-semibold text-ulc-text dark:text-ulc-dark-text">
                  {selectedRoom.leaderName}
                </dd>
              </div>
            </dl>

            {/* Ghi chú khi phòng đầy / API */}
            <div className="mt-4 flex flex-col gap-1 rounded-ulc-card border border-ulc-border bg-ulc-muted p-4 dark:border-ulc-dark-border dark:bg-ulc-dark-muted">
              <span className="text-sm font-semibold leading-[19px] text-ulc-primary dark:text-ulc-dark-accent">
                Lưu ý tham gia phòng
              </span>
              <p className="text-[13px] leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
                Khi phòng đủ sĩ số, phòng sẽ tự động ẩn khỏi kết quả tìm kiếm. Tính năng gửi yêu cầu tham gia sẽ được kết nối khi hoàn tất API phòng học.
              </p>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedRoom(null)}
                className="ulc-btn-primary"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
