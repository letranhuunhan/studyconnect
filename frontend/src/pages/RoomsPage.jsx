import {
  BookOpen,
  Building2,
  CheckCircle2,
  Clock,
  Filter,
  Globe,
  GraduationCap,
  Info,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  Search,
  SearchX,
  ShieldCheck,
  Users,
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
        const validMajors = value ? filterCatalog.majorsByFaculty[value] || [] : filterCatalog.allMajors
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

  const selectClassName =
    'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-colors focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:focus:border-indigo-400'

  return (
    <div className="w-full self-start space-y-6">
      {/* Header khu vực phòng học */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 md:flex-row md:items-center">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
            <Users className="h-3.5 w-3.5" />
            <span>Cộng đồng phòng học StudyConnect</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            Danh sách phòng học tập
          </h1>
          <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            Tìm kiếm phòng học đang hoạt động theo môn học, khoa, ngành và loại phòng. Các phòng đã đạt giới hạn thành viên (Full) được tự động ẩn khỏi danh sách tìm kiếm.
          </p>
        </div>

        <Link
          to="/rooms/create"
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 dark:bg-indigo-500 dark:hover:bg-indigo-400 dark:focus:ring-offset-slate-900"
        >
          <Plus className="h-4 w-4" />
          <span>Tạo phòng mới</span>
        </Link>
      </section>

      {/* Khu vực phòng người dùng vừa tạo (Pending Approval trong localStorage) */}
      {pendingCreatedRooms.length > 0 && (
        <section
          aria-label="Phòng học chờ Admin duyệt"
          className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 dark:border-amber-900/60 dark:bg-amber-950/25"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                <Clock className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-amber-950 dark:text-amber-200">
                  Phòng học bạn vừa tạo ({pendingCreatedRooms.length})
                </h2>
                <p className="text-xs text-amber-800/80 dark:text-amber-300/80">
                  Các phòng này đang chờ Admin phê duyệt (Pending Approval) và sẽ hiển thị công khai sau khi được duyệt.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {pendingCreatedRooms.map((room) => (
              <article
                key={room.id}
                className="flex flex-col justify-between gap-2.5 rounded-xl border border-amber-200/80 bg-white p-4 shadow-sm dark:border-amber-900/50 dark:bg-slate-900"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                      <Clock className="h-3 w-3" />
                      <span>Pending Approval</span>
                    </span>
                    <span
                      className={
                        room.privacy === ROOM_PRIVACY.PRIVATE
                          ? 'inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-500/15 dark:text-violet-300'
                          : 'inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700 dark:bg-sky-500/15 dark:text-sky-300'
                      }
                    >
                      {room.privacy === ROOM_PRIVACY.PRIVATE ? (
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

                  <h3 className="line-clamp-2 text-sm font-semibold text-slate-900 dark:text-white">
                    {room.name}
                  </h3>

                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {room.subject}
                    </span>{' '}
                    • {room.faculty} ({room.major})
                  </p>
                </div>

                <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <span>Sĩ số tối đa: {room.maxMembers}</span>
                  <span>{formatCreatedTime(room.createdAt)}</span>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Thanh tìm kiếm & Bộ lọc 4 tiêu chí */}
      <section
        aria-label="Tìm kiếm và bộ lọc phòng học"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="space-y-4">
          {/* Thanh tìm kiếm từ khóa */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="room-search"
                name="keyword"
                type="text"
                value={filters.keyword}
                onChange={handleFilterChange}
                placeholder="Tìm kiếm theo tên phòng, môn học, mục tiêu học tập..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400"
              />
              {filters.keyword && (
                <button
                  type="button"
                  onClick={() =>
                    setFilters((prev) => ({ ...prev, keyword: '' }))
                  }
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleResetFilters}
              disabled={!hasActiveFilters}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Xóa bộ lọc</span>
            </button>
          </div>

          {/* 4 tiêu chí lọc */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="filter-subject"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Môn học</span>
              </label>
              <select
                id="filter-subject"
                name="subject"
                value={filters.subject}
                onChange={handleFilterChange}
                className={selectClassName}
              >
                <option value="">Tất cả môn học</option>
                {filterCatalog.subjects.map((subject) => (
                  <option key={subject} value={subject}>
                    {subject}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-faculty"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>Khoa</span>
              </label>
              <select
                id="filter-faculty"
                name="faculty"
                value={filters.faculty}
                onChange={handleFilterChange}
                className={selectClassName}
              >
                <option value="">Tất cả khoa</option>
                {filterCatalog.faculties.map((faculty) => (
                  <option key={faculty} value={faculty}>
                    {faculty}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-major"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
              >
                <GraduationCap className="h-3.5 w-3.5" />
                <span>Ngành</span>
              </label>
              <select
                id="filter-major"
                name="major"
                value={filters.major}
                onChange={handleFilterChange}
                className={selectClassName}
              >
                <option value="">Tất cả ngành</option>
                {majorOptions.map((major) => (
                  <option key={major} value={major}>
                    {major}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-privacy"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
              >
                <Filter className="h-3.5 w-3.5" />
                <span>Loại phòng</span>
              </label>
              <select
                id="filter-privacy"
                name="privacy"
                value={filters.privacy}
                onChange={handleFilterChange}
                className={selectClassName}
              >
                {ROOM_TYPE_FILTER_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Thanh thống kê kết quả & ghi chú nghiệp vụ */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                Hiển thị {meta.total} / {meta.totalActiveAvailable} phòng Active còn chỗ
              </span>
              {meta.hiddenFullCount > 0 && (
                <span className="hidden rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300 sm:inline-block">
                  Đã ẩn {meta.hiddenFullCount} phòng Full theo quy định
                </span>
              )}
            </div>

            <div className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
              <Info className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
              <span>Đang dùng dữ liệu mô phỏng (chờ API phòng học của TV-05)</span>
            </div>
          </div>
        </div>
      </section>

      {/* Lưới thẻ phòng học hoặc trạng thái tải / rỗng */}
      {isLoading ? (
        <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-10 text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          <Loader2 className="h-7 w-7 animate-spin text-indigo-600 dark:text-indigo-400" />
          <p className="text-sm font-medium">Đang tải danh sách phòng học...</p>
        </div>
      ) : rooms.length === 0 ? (
        <section
          role="status"
          className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <SearchX className="h-7 w-7" />
          </div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            Không tìm thấy phòng học phù hợp
          </h2>
          <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
            Không có phòng học Active còn chỗ nào khớp với bộ lọc hiện tại. Bạn có thể xóa bộ lọc để xem lại tất cả phòng hoặc tự tạo một phòng học mới.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Xóa bộ lọc</span>
              </button>
            )}
            <Link
              to="/rooms/create"
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
            >
              <Plus className="h-4 w-4" />
              <span>Tạo phòng mới</span>
            </Link>
          </div>
        </section>
      ) : (
        <section
          aria-label="Kết quả danh sách phòng học"
          className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3"
        >
          {rooms.map((room) => {
            const isPrivate = room.privacy === ROOM_PRIVACY.PRIVATE
            const remainingSlots = room.maxMembers - room.currentMembers
            const occupancyPercent = Math.min(
              100,
              Math.round((room.currentMembers / room.maxMembers) * 100),
            )

            return (
              <article
                key={room.id}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/60"
              >
                <div>
                  {/* Hàng badge Loại phòng & Trạng thái Active */}
                  <div className="mb-3.5 flex items-center justify-between gap-2">
                    <span
                      className={
                        isPrivate
                          ? 'inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300'
                          : 'inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300'
                      }
                    >
                      {isPrivate ? (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          <span>Riêng tư</span>
                        </>
                      ) : (
                        <>
                          <Globe className="h-3.5 w-3.5" />
                          <span>Công khai</span>
                        </>
                      )}
                    </span>

                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      <span>{room.status}</span>
                    </span>
                  </div>

                  {/* Tên phòng */}
                  <h2 className="line-clamp-2 text-base font-semibold leading-snug text-slate-900 transition-colors group-hover:text-indigo-600 dark:text-white dark:group-hover:text-indigo-400">
                    {room.name}
                  </h2>

                  {/* Môn học / Khoa / Ngành */}
                  <dl className="mt-3.5 space-y-1.5 text-xs">
                    <div className="flex items-start gap-2 text-slate-700 dark:text-slate-200">
                      <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500 dark:text-indigo-400" />
                      <div>
                        <dt className="sr-only">Môn học</dt>
                        <dd className="font-semibold">{room.subject}</dd>
                      </div>
                    </div>
                    <div className="flex items-start gap-2 text-slate-500 dark:text-slate-400">
                      <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <div>
                        <dt className="sr-only">Khoa</dt>
                        <dd>Khoa {room.faculty}</dd>
                      </div>
                    </div>
                    <div className="flex items-start gap-2 text-slate-500 dark:text-slate-400">
                      <GraduationCap className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <div>
                        <dt className="sr-only">Ngành</dt>
                        <dd>Ngành {room.major}</dd>
                      </div>
                    </div>
                  </dl>

                  {/* Mô tả ngắn */}
                  <p className="mt-3.5 line-clamp-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {room.description}
                  </p>
                </div>

                {/* Sĩ số & hành động */}
                <div className="mt-5 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                        <Users className="h-3.5 w-3.5 text-slate-400" />
                        <span>
                          Sĩ số: {room.currentMembers}/{room.maxMembers}
                        </span>
                      </span>
                      <span className="font-medium text-emerald-600 dark:text-emerald-400">
                        Còn {remainingSlots} chỗ
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-indigo-600 transition-all dark:bg-indigo-400"
                        style={{ width: `${occupancyPercent}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {isPrivate
                        ? room.hasJoinCode
                          ? 'Yêu cầu mã tham gia'
                          : 'Trưởng nhóm duyệt'
                        : 'Mở cho sinh viên'}
                    </span>

                    <button
                      type="button"
                      onClick={() => setSelectedRoom(room)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-indigo-600 hover:text-white dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-indigo-500 dark:hover:text-white"
                    >
                      <span>Xem chi tiết</span>
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </section>
      )}

      {/* Modal xem trước nhanh thông tin phòng */}
      {selectedRoom && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="room-preview-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => setSelectedRoom(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={
                      selectedRoom.privacy === ROOM_PRIVACY.PRIVATE
                        ? 'inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-semibold text-violet-700 dark:bg-violet-500/15 dark:text-violet-300'
                        : 'inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300'
                    }
                  >
                    {selectedRoom.privacy === ROOM_PRIVACY.PRIVATE ? (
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
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" />
                    <span>{selectedRoom.status}</span>
                  </span>
                </div>
                <h2
                  id="room-preview-title"
                  className="text-xl font-bold text-slate-900 dark:text-white"
                >
                  {selectedRoom.name}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setSelectedRoom(null)}
                aria-label="Đóng chi tiết phòng"
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <dl className="mt-5 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm dark:border-slate-800 dark:bg-slate-800/50 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">
                  Môn học
                </dt>
                <dd className="mt-0.5 font-medium text-slate-900 dark:text-white">
                  {selectedRoom.subject}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">
                  Khoa
                </dt>
                <dd className="mt-0.5 font-medium text-slate-900 dark:text-white">
                  {selectedRoom.faculty}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">
                  Ngành
                </dt>
                <dd className="mt-0.5 font-medium text-slate-900 dark:text-white">
                  {selectedRoom.major}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">
                  Sĩ số hiện tại
                </dt>
                <dd className="mt-0.5 font-medium text-slate-900 dark:text-white">
                  {selectedRoom.currentMembers} / {selectedRoom.maxMembers} thành viên (còn{' '}
                  {selectedRoom.maxMembers - selectedRoom.currentMembers} chỗ)
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">
                  Trưởng nhóm
                </dt>
                <dd className="mt-0.5 font-medium text-slate-900 dark:text-white">
                  {selectedRoom.leaderName}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">
                  Cơ chế tham gia
                </dt>
                <dd className="mt-0.5 flex flex-wrap items-center gap-1.5 font-medium text-slate-900 dark:text-white">
                  {selectedRoom.requireApproval ? (
                    <span className="inline-flex items-center gap-1 text-xs">
                      <ShieldCheck className="h-3.5 w-3.5 text-indigo-500" />
                      Duyệt thành viên
                    </span>
                  ) : (
                    <span className="text-xs">Vào trực tiếp</span>
                  )}
                  {selectedRoom.hasJoinCode && (
                    <span className="inline-flex items-center gap-1 text-xs">
                      <KeyRound className="h-3.5 w-3.5 text-violet-500" />
                      Mã tham gia
                    </span>
                  )}
                </dd>
              </div>
            </dl>

            <div className="mt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Mục tiêu học tập
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {selectedRoom.description}
              </p>
            </div>

            <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tính năng gửi yêu cầu tham gia sẽ được nối khi hoàn tất API phòng học.
              </p>
              <button
                type="button"
                onClick={() => setSelectedRoom(null)}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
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
