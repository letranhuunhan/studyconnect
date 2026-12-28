import {
  Archive,
  Building2,
  CheckCircle2,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Link,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom'
import LifecycleActionModal from '../../components/admin/lifecycle/LifecycleActionModal'
import LifecycleRoomCard from '../../components/admin/lifecycle/LifecycleRoomCard'
import MockRoleToolbar from '../../components/admin/lifecycle/MockRoleToolbar'
import RoomArchiveDetailModal from '../../components/admin/lifecycle/RoomArchiveDetailModal'
import {
  ALL_VALUE,
  MUTED_TEXT_CLASS,
  SMALL_OUTLINE_BUTTON_CLASS,
  STATUS_FILTER_OPTIONS,
  STRONG_TEXT_CLASS,
  TAB_IDS,
  normalizeText,
} from '../../components/admin/lifecycle/lifecycleUtils'
import {
  ADMIN_ROLE,
  ARCHIVED_RETENTION_DAYS,
  DEFAULT_MOCK_DEPARTMENT,
  LIFECYCLE_ROOM_STATUS,
  MOCK_DEPARTMENTS,
  USE_MOCK_API,
  archiveAdminRoom,
  fetchLifecycleRooms,
  lockAdminRoom,
  resetMockLifecycleRooms,
  restoreAdminRoom,
  unlockAdminRoom,
} from '../../services/adminRoomLifecycleApi'
import { getAuthSession } from '../../services/authApi'

const LIFECYCLE_ROUTE_PATH = '/admin/rooms/lifecycle'

function resolveEffectiveActor(session, effectiveMockRole) {
  if (USE_MOCK_API && effectiveMockRole !== 'session') {
    if (effectiveMockRole === ADMIN_ROLE.SCHOOL_ADMIN) {
      return {
        isAuthenticated: true,
        role: ADMIN_ROLE.SCHOOL_ADMIN,
        fullName: 'Admin Trường (Giả lập)',
        email: '',
        departmentId: null,
        departmentName: 'Toàn trường',
        departmentCode: 'ALL',
        isSimulated: true,
      }
    }
    if (effectiveMockRole === ADMIN_ROLE.DEPARTMENT_ADMIN) {
      return {
        isAuthenticated: true,
        role: ADMIN_ROLE.DEPARTMENT_ADMIN,
        fullName: 'Admin Khoa CNTT (Giả lập)',
        email: '',
        departmentId: DEFAULT_MOCK_DEPARTMENT.departmentId,
        departmentName: DEFAULT_MOCK_DEPARTMENT.name,
        departmentCode: DEFAULT_MOCK_DEPARTMENT.code,
        isSimulated: true,
      }
    }
    return {
      isAuthenticated: true,
      role: ADMIN_ROLE.STUDENT,
      fullName: 'Sinh viên (Giả lập)',
      email: '',
      departmentId: DEFAULT_MOCK_DEPARTMENT.departmentId,
      departmentName: DEFAULT_MOCK_DEPARTMENT.name,
      departmentCode: DEFAULT_MOCK_DEPARTMENT.code,
      isSimulated: true,
    }
  }

  if (!session) {
    return {
      isAuthenticated: false,
      role: null,
      fullName: '',
      email: '',
      departmentId: null,
      departmentName: '',
      departmentCode: '',
      isSimulated: false,
    }
  }

  const user = session.user || {}
  const facultyId =
    user.facultyId || user.faculty_id || user.departmentId || null
  // Chỉ dùng MOCK_DEPARTMENTS khi bật VITE_USE_MOCK_API === 'true'; luồng thật tra từ response.departments
  const matchedMockDept = USE_MOCK_API
    ? MOCK_DEPARTMENTS.find((dept) => dept.departmentId === facultyId)
    : null

  return {
    isAuthenticated: true,
    role: user.role || ADMIN_ROLE.STUDENT,
    fullName: user.fullName || user.full_name || 'Quản trị viên',
    email: user.email || '',
    departmentId: facultyId,
    departmentName:
      user.departmentName ||
      user.department_name ||
      matchedMockDept?.name ||
      '',
    departmentCode:
      user.departmentCode ||
      user.department_code ||
      matchedMockDept?.code ||
      '',
    isSimulated: false,
  }
}

function StatCard({
  label,
  value,
  hint,
  icon: IconComponent,
  toneClass,
  isActive,
  onClick,
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        'ulc-card flex flex-col gap-2 p-4 text-left transition-colors',
        isActive
          ? 'border-ulc-primary ring-2 ring-ulc-primary/20 dark:border-ulc-dark-accent dark:ring-ulc-dark-accent/25'
          : 'hover:border-ulc-primary/50 dark:hover:border-ulc-dark-accent/50',
      ].join(' ')}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`text-xs font-semibold ${MUTED_TEXT_CLASS}`}>
          {label}
        </span>
        <span
          className={`flex h-8 w-8 items-center justify-center rounded-ulc-sm ${toneClass}`}
        >
          <IconComponent className="h-4 w-4" />
        </span>
      </div>
      <div className={`text-2xl font-bold leading-tight ${STRONG_TEXT_CLASS}`}>
        {value}
      </div>
      {hint && <span className={`text-xs ${MUTED_TEXT_CLASS}`}>{hint}</span>}
    </button>
  )
}

function ListSkeleton() {
  return (
    <div
      className="flex flex-col gap-4"
      aria-busy="true"
      aria-label="Đang tải danh sách phòng quản trị"
    >
      {[0, 1, 2].map((item) => (
        <div
          key={item}
          className="ulc-card h-44 animate-pulse bg-ulc-muted dark:bg-ulc-dark-muted"
        />
      ))}
    </div>
  )
}

export default function AdminRoomLifecyclePage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const [session] = useState(getAuthSession)
  const [mockRoleOverride, setMockRoleOverride] = useState('session')
  const [keyword, setKeyword] = useState('')
  const [statusFilter, setStatusFilter] = useState(ALL_VALUE)
  const [departmentFilter, setDepartmentFilter] = useState(ALL_VALUE)
  const [reloadKey, setReloadKey] = useState(0)
  const [referenceTimeMs, setReferenceTimeMs] = useState(() => Date.now())

  const [response, setResponse] = useState({
    key: null,
    rooms: [],
    departments: [],
    error: null,
  })

  const [dialog, setDialog] = useState(null)
  const [detailRoomId, setDetailRoomId] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')
  const [scopeWarning, setScopeWarning] = useState('')

  const activeTab =
    searchParams.get('tab') === TAB_IDS.ARCHIVED
      ? TAB_IDS.ARCHIVED
      : TAB_IDS.ALL

  const handleTabChange = useCallback(
    (nextTab) => {
      setSearchParams(
        (prevParams) => {
          const nextParams = new URLSearchParams(prevParams)
          if (nextTab === TAB_IDS.ARCHIVED) {
            nextParams.set('tab', TAB_IDS.ARCHIVED)
          } else {
            nextParams.delete('tab')
          }
          return nextParams
        },
        { replace: true },
      )
    },
    [setSearchParams],
  )

  const currentRouteWithSearch = `${location.pathname || LIFECYCLE_ROUTE_PATH}${location.search || ''}`
  const loginRedirectUrl = `/login?redirect=${encodeURIComponent(currentRouteWithSearch)}`
  const loginRedirectState = useMemo(
    () => ({
      from: currentRouteWithSearch,
      redirectTo: currentRouteWithSearch,
    }),
    [currentRouteWithSearch],
  )

  const effectiveMockRole = USE_MOCK_API ? mockRoleOverride : 'session'

  const effectiveActor = useMemo(
    () => resolveEffectiveActor(session, effectiveMockRole),
    [session, effectiveMockRole],
  )

  const redirectToLogin = useCallback(() => {
    navigate(loginRedirectUrl, { state: loginRedirectState })
  }, [navigate, loginRedirectUrl, loginRedirectState])

  const isSchoolAdmin = effectiveActor.role === ADMIN_ROLE.SCHOOL_ADMIN
  const isDepartmentAdmin = effectiveActor.role === ADMIN_ROLE.DEPARTMENT_ADMIN
  const canAccessPage =
    effectiveActor.isAuthenticated && (isSchoolAdmin || isDepartmentAdmin)

  const requestKey = canAccessPage
    ? JSON.stringify([
        USE_MOCK_API,
        effectiveActor.role,
        effectiveActor.departmentId,
        reloadKey,
      ])
    : null

  useEffect(() => {
    if (!canAccessPage || !requestKey) return undefined
    let isCancelled = false

    fetchLifecycleRooms({
      actor: effectiveActor,
    })
      .then((result) => {
        if (isCancelled) return
        setResponse({
          key: requestKey,
          rooms: result.rooms,
          departments: result.departments,
          error: null,
        })
      })
      .catch((error) => {
        if (isCancelled) return
        setResponse({
          key: requestKey,
          rooms: [],
          departments: [],
          error,
        })
      })

    return () => {
      isCancelled = true
    }
  }, [canAccessPage, requestKey, effectiveActor])

  const isLoading = Boolean(requestKey) && response.key !== requestKey
  const loadError = response.key === requestKey ? response.error : null
  const rooms = useMemo(
    () => (response.key === requestKey ? response.rooms : []),
    [response.key, response.rooms, requestKey],
  )

  // Tổng hợp danh sách khoa từ API thật + phòng hiện có (phục vụ lọc cho Admin trường & nhãn phạm vi Admin khoa)
  const departmentOptions = useMemo(() => {
    const map = new Map()
    ;(response.departments || []).forEach((dept) => {
      if (dept.departmentId) {
        map.set(dept.departmentId, {
          departmentId: dept.departmentId,
          code: dept.code || '',
          name: dept.name || dept.departmentId,
        })
      }
    })
    rooms.forEach((room) => {
      if (room.departmentId && !map.has(room.departmentId)) {
        map.set(room.departmentId, {
          departmentId: room.departmentId,
          code: room.departmentCode || '',
          name: room.departmentName || room.departmentId,
        })
      }
    })
    return Array.from(map.values())
  }, [response.departments, rooms])

  // Xác định nhãn phạm vi khoa cho DepartmentAdmin (luồng thật tra từ response.departments, không phụ thuộc MOCK_DEPARTMENTS)
  const departmentScopeLabel = useMemo(() => {
    if (!isDepartmentAdmin) return ''
    if (effectiveActor.departmentName) {
      return effectiveActor.departmentCode
        ? `${effectiveActor.departmentName} (${effectiveActor.departmentCode})`
        : effectiveActor.departmentName
    }
    if (effectiveActor.departmentId) {
      const matchedApiDept = (response.departments || []).find(
        (dept) => dept.departmentId === effectiveActor.departmentId,
      )
      if (matchedApiDept?.name) {
        return matchedApiDept.code
          ? `${matchedApiDept.name} (${matchedApiDept.code})`
          : matchedApiDept.name
      }
    }
    const fromRooms = rooms.find((room) => room.departmentName)
    if (fromRooms) {
      return fromRooms.departmentCode
        ? `${fromRooms.departmentName} (${fromRooms.departmentCode})`
        : fromRooms.departmentName
    }
    return 'Khoa được phân công'
  }, [isDepartmentAdmin, effectiveActor, response.departments, rooms])

  // Ở chế độ API thật, BE admin_groups đã lọc đúng tất cả khoa mà DepartmentAdmin quản lý (kể cả đa khoa).
  // Chỉ lọc client-side theo departmentId khi chạy chế độ Mock (USE_MOCK_API === true).
  const scopedRooms = useMemo(() => {
    if (USE_MOCK_API && isDepartmentAdmin && effectiveActor.departmentId) {
      return rooms.filter(
        (room) => room.departmentId === effectiveActor.departmentId,
      )
    }
    return rooms
  }, [rooms, isDepartmentAdmin, effectiveActor.departmentId])

  const detailRoom = useMemo(
    () =>
      detailRoomId
        ? scopedRooms.find((room) => room.groupId === detailRoomId) || null
        : null,
    [scopedRooms, detailRoomId],
  )

  const stats = useMemo(() => {
    let activeCount = 0
    let fullCount = 0
    let lockedCount = 0
    let archivedCount = 0

    scopedRooms.forEach((room) => {
      if (room.status === LIFECYCLE_ROOM_STATUS.ACTIVE) activeCount += 1
      else if (room.status === LIFECYCLE_ROOM_STATUS.FULL) fullCount += 1
      else if (room.status === LIFECYCLE_ROOM_STATUS.LOCKED) lockedCount += 1
      else if (room.status === LIFECYCLE_ROOM_STATUS.ARCHIVED) archivedCount += 1
    })

    return {
      total: scopedRooms.length,
      activeCount,
      fullCount,
      locked: lockedCount,
      archived: archivedCount,
    }
  }, [scopedRooms])

  const visibleRooms = useMemo(() => {
    const normalizedKeyword = normalizeText(keyword)
    return scopedRooms.filter((room) => {
      if (activeTab === TAB_IDS.ARCHIVED) {
        if (room.status !== LIFECYCLE_ROOM_STATUS.ARCHIVED) return false
      } else if (statusFilter !== ALL_VALUE && room.status !== statusFilter) {
        return false
      }

      if (
        isSchoolAdmin &&
        departmentFilter !== ALL_VALUE &&
        room.departmentId !== departmentFilter
      ) {
        return false
      }

      if (!normalizedKeyword) return true
      const searchable = normalizeText(
        `${room.name} ${room.subjectName} ${room.leaderName} ${room.leaderEmail} ${room.departmentName} ${room.major}`,
      )
      return searchable.includes(normalizedKeyword)
    })
  }, [
    scopedRooms,
    activeTab,
    statusFilter,
    isSchoolAdmin,
    departmentFilter,
    keyword,
  ])

  const hasActiveFilters =
    Boolean(keyword.trim()) ||
    (activeTab === TAB_IDS.ALL && statusFilter !== ALL_VALUE) ||
    (isSchoolAdmin && departmentFilter !== ALL_VALUE)

  function handleReload() {
    setScopeWarning('')
    setReferenceTimeMs(Date.now())
    setReloadKey((key) => key + 1)
  }

  function handleResetMockData() {
    if (!USE_MOCK_API) return
    resetMockLifecycleRooms()
    setNotice('Đã đặt lại toàn bộ dữ liệu phòng mẫu về trạng thái ban đầu.')
    setScopeWarning('')
    setReferenceTimeMs(Date.now())
    setReloadKey((key) => key + 1)
  }

  function handleMockRoleChange(nextRole) {
    if (!USE_MOCK_API) return
    setMockRoleOverride(nextRole)
    setDepartmentFilter(ALL_VALUE)
    setScopeWarning('')
    setNotice('')
    setDialog(null)
    setDetailRoomId(null)
  }

  function clearFilters() {
    setKeyword('')
    setStatusFilter(ALL_VALUE)
    setDepartmentFilter(ALL_VALUE)
  }

  function openActionDialog(type, room) {
    setActionError('')
    setScopeWarning('')
    setDialog({ type, room })
  }

  async function handleConfirmDialog(reasonText) {
    if (!dialog) return
    const { type, room } = dialog
    setIsSubmitting(true)
    setActionError('')

    try {
      let result
      let successMessage = ''

      if (type === 'lock') {
        result = await lockAdminRoom({
          groupId: room.groupId,
          reason: reasonText,
          actor: effectiveActor,
          roomSnapshot: room,
        })
        successMessage = `Đã khóa phòng "${room.name}" (chuyển sang trạng thái Locked).`
      } else if (type === 'unlock') {
        result = await unlockAdminRoom({
          groupId: room.groupId,
          reason: reasonText,
          actor: effectiveActor,
          roomSnapshot: room,
        })
        successMessage = `Đã mở khóa phòng "${room.name}" (trạng thái ${result.room.status}).`
      } else if (type === 'archive') {
        result = await archiveAdminRoom({
          groupId: room.groupId,
          reason: reasonText,
          actor: effectiveActor,
          roomSnapshot: room,
        })
        successMessage = `Đã giải tán phòng "${room.name}" và chuyển sang lưu trữ Archived (tối thiểu ${ARCHIVED_RETENTION_DAYS} ngày).`
      } else if (type === 'restore') {
        result = await restoreAdminRoom({
          groupId: room.groupId,
          reason: reasonText,
          actor: effectiveActor,
          roomSnapshot: room,
        })
        successMessage = `Đã khôi phục phòng "${room.name}" hoạt động trở lại (${result.room.status}).`
      }

      if (result?.room) {
        setResponse((prev) => ({
          ...prev,
          rooms: prev.rooms.map((item) =>
            item.groupId === result.room.groupId ? result.room : item,
          ),
        }))
      }

      setReferenceTimeMs(Date.now())
      setNotice(successMessage)
      setDialog(null)
    } catch (error) {
      // [NFR-SEC-02] Khi token hết hạn (401), adminRoomLifecycleApi đã xóa phiên -> điều hướng /login?redirect=...
      if (error?.requiresAuth || error?.status === 401) {
        setDialog(null)
        setDetailRoomId(null)
        redirectToLogin()
        return
      }
      if (
        error?.status === 403 &&
        error?.errorCode === 'DEPARTMENT_SCOPE_FORBIDDEN'
      ) {
        const friendlyMessage =
          error.message ||
          'Bạn không có quyền thao tác phòng học thuộc khoa khác ngoài phạm vi được phân công.'
        setScopeWarning(friendlyMessage)
        setActionError(friendlyMessage)
      } else if (error?.status === 409) {
        setActionError(
          error?.message ||
            'Trạng thái phòng học đã thay đổi trên hệ thống. Danh sách đang được tải lại.',
        )
        setReferenceTimeMs(Date.now())
        setReloadKey((key) => key + 1)
      } else {
        setActionError(
          error?.message || 'Thao tác thất bại. Vui lòng thử lại.',
        )
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  // Trường hợp 1: Chưa đăng nhập
  if (!effectiveActor.isAuthenticated) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        {USE_MOCK_API && (
          <MockRoleToolbar
            mockRoleOverride={mockRoleOverride}
            onRoleChange={handleMockRoleChange}
            onResetMockData={handleResetMockData}
          />
        )}

        <div className="ulc-card flex flex-col items-start gap-3 p-6">
          <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-accent-soft px-2.5 py-1 text-xs font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
            <ShieldCheck className="h-3.5 w-3.5" />
            Khu vực Quản trị
          </span>
          <h1 className={`text-xl font-bold ${STRONG_TEXT_CLASS}`}>
            Quản lý &amp; Lưu trữ phòng học
          </h1>
          <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
            Bạn cần đăng nhập bằng tài khoản <strong>Admin khoa</strong> hoặc{' '}
            <strong>Admin trường</strong> để quản lý khóa, giải tán và lưu trữ
            phòng học.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Link
              to={loginRedirectUrl}
              state={loginRedirectState}
              className="ulc-btn-primary"
            >
              Đăng nhập ngay
            </Link>
            <Link to="/rooms" className="ulc-btn-secondary">
              Về danh sách phòng học
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const isGlobalForbidden =
    !canAccessPage ||
    (loadError?.status === 403 &&
      loadError?.errorCode !== 'DEPARTMENT_SCOPE_FORBIDDEN')

  // Trường hợp 2: Sai role (Sinh viên / Moderator) hoặc Server trả 403 FORBIDDEN
  if (isGlobalForbidden) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        {USE_MOCK_API && (
          <MockRoleToolbar
            mockRoleOverride={mockRoleOverride}
            onRoleChange={handleMockRoleChange}
            onResetMockData={handleResetMockData}
          />
        )}

        <div
          role="alert"
          className="ulc-card flex flex-col items-start gap-3 border-ulc-danger/30 p-6 dark:border-ulc-dark-danger/30"
        >
          <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-danger-bg px-2.5 py-1 text-xs font-semibold text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger">
            <ShieldBan className="h-3.5 w-3.5" />
            403 · Không có quyền truy cập
          </span>
          <h1 className={`text-xl font-bold ${STRONG_TEXT_CLASS}`}>
            Không có quyền truy cập
          </h1>
          <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
            Trang Quản lý &amp; Lưu trữ phòng học chỉ dành cho{' '}
            <strong className={STRONG_TEXT_CLASS}>
              Admin khoa (DepartmentAdmin)
            </strong>{' '}
            và{' '}
            <strong className={STRONG_TEXT_CLASS}>
              Admin trường (SchoolAdmin)
            </strong>
            .{loadError?.message ? ` (${loadError.message})` : ''}
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Link to="/rooms" className="ulc-btn-secondary">
              Về trang phòng học
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const isDepartmentScopeError =
    loadError?.status === 403 &&
    loadError?.errorCode === 'DEPARTMENT_SCOPE_FORBIDDEN'

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      {/* Thanh Mock CHỈ hiển thị khi bật VITE_USE_MOCK_API === 'true' */}
      {USE_MOCK_API && (
        <MockRoleToolbar
          mockRoleOverride={mockRoleOverride}
          onRoleChange={handleMockRoleChange}
          onResetMockData={handleResetMockData}
        />
      )}

      {/* Tiêu đề trang & Badge phạm vi quản trị */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-ulc-primary dark:text-ulc-dark-accent">
            Quản trị / Quản lý &amp; Lưu trữ phòng
          </p>
          <h1
            className={`text-2xl font-bold leading-tight sm:text-3xl ${STRONG_TEXT_CLASS}`}
          >
            Quản lý vòng đời &amp; Lưu trữ phòng học
          </h1>
          <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
            Khóa / mở khóa phòng vi phạm, giải tán sang trạng thái Archived (lưu
            trữ ≥ {ARCHIVED_RETENTION_DAYS} ngày) và khôi phục phòng khi giải
            quyết khiếu nại.
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {isSchoolAdmin ? (
              <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-accent-soft px-3 py-1 text-xs font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                <ShieldCheck className="h-3.5 w-3.5" />
                Phạm vi: Toàn trường (Admin trường · Có quyền khôi phục)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-warning-bg px-3 py-1 text-xs font-semibold text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                <Building2 className="h-3.5 w-3.5" />
                Phạm vi Khoa: {departmentScopeLabel} (Admin khoa)
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleReload}
          disabled={isLoading}
          className="ulc-btn-secondary"
        >
          <RefreshCw
            className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
          />
          Tải lại
        </button>
      </header>

      {/* Thông báo thành công */}
      {notice && (
        <div
          role="status"
          className="ulc-card flex items-center justify-between gap-3 border-ulc-success/40 bg-ulc-success-bg/60 px-4 py-3 text-sm dark:border-ulc-dark-success/40 dark:bg-ulc-dark-success-bg/50"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-ulc-success dark:text-ulc-dark-success" />
            <span className={STRONG_TEXT_CLASS}>{notice}</span>
          </div>
          <button
            type="button"
            aria-label="Đóng thông báo"
            onClick={() => setNotice('')}
            className={`rounded-ulc-sm p-1 ${MUTED_TEXT_CLASS} hover:text-ulc-text dark:hover:text-ulc-dark-text`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Cảnh báo 403 ngoài phạm vi khoa thân thiện — không khóa mất bộ lọc (AC-10) */}
      {(scopeWarning || isDepartmentScopeError) && (
        <div
          role="alert"
          className="ulc-card flex flex-wrap items-start justify-between gap-3 border-ulc-warning/40 bg-ulc-warning-bg/70 px-4 py-3 text-sm dark:border-ulc-dark-warning/40 dark:bg-ulc-dark-warning-bg/50"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-ulc-warning dark:text-ulc-dark-warning" />
            <div>
              <p className="font-semibold text-ulc-warning dark:text-ulc-dark-warning">
                Giới hạn phạm vi quản trị cấp Khoa (403)
              </p>
              <p className={`mt-0.5 text-xs ${STRONG_TEXT_CLASS}`}>
                {scopeWarning ||
                  loadError?.message ||
                  'Tài khoản Admin khoa chỉ được phép xem và thao tác phòng học thuộc đúng Khoa được phân công.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isDepartmentScopeError && (
              <button
                type="button"
                onClick={handleReload}
                className={SMALL_OUTLINE_BUTTON_CLASS}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Tải lại theo khoa của tôi
              </button>
            )}
            {scopeWarning && (
              <button
                type="button"
                aria-label="Đóng cảnh báo phạm vi"
                onClick={() => setScopeWarning('')}
                className={`rounded-ulc-sm p-1 ${MUTED_TEXT_CLASS}`}
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Thẻ thống kê nhanh */}
      <section
        aria-label="Thống kê nhanh vòng đời phòng"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <StatCard
          label="Tổng phòng quản lý"
          value={stats.total}
          hint={isSchoolAdmin ? 'Toàn trường' : departmentScopeLabel}
          icon={Users}
          toneClass="bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent"
          isActive={activeTab === TAB_IDS.ALL && statusFilter === ALL_VALUE}
          onClick={() => {
            handleTabChange(TAB_IDS.ALL)
            setStatusFilter(ALL_VALUE)
          }}
        />
        <StatCard
          label="Đang hoạt động (Active)"
          value={stats.activeCount}
          hint={
            stats.fullCount > 0
              ? `Chưa gồm ${stats.fullCount} phòng đã đủ chỗ (Full)`
              : 'Khớp bộ lọc trạng thái Active'
          }
          icon={CheckCircle2}
          toneClass="bg-ulc-success-bg text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success"
          isActive={
            activeTab === TAB_IDS.ALL &&
            statusFilter === LIFECYCLE_ROOM_STATUS.ACTIVE
          }
          onClick={() => {
            handleTabChange(TAB_IDS.ALL)
            setStatusFilter(LIFECYCLE_ROOM_STATUS.ACTIVE)
          }}
        />
        <StatCard
          label="Đang khóa (Locked)"
          value={stats.locked}
          hint="Tạm ngưng tương tác"
          icon={Lock}
          toneClass="bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning"
          isActive={
            activeTab === TAB_IDS.ALL &&
            statusFilter === LIFECYCLE_ROOM_STATUS.LOCKED
          }
          onClick={() => {
            handleTabChange(TAB_IDS.ALL)
            setStatusFilter(LIFECYCLE_ROOM_STATUS.LOCKED)
          }}
        />
        <StatCard
          label="Đã lưu trữ (Archived)"
          value={stats.archived}
          hint={`Lưu trữ tối thiểu ${ARCHIVED_RETENTION_DAYS} ngày`}
          icon={Archive}
          toneClass="bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger"
          isActive={activeTab === TAB_IDS.ARCHIVED}
          onClick={() => handleTabChange(TAB_IDS.ARCHIVED)}
        />
      </section>

      {/* Tabs chuyển giữa Quản lý tất cả vòng đời & Danh sách phòng Archived */}
      <div
        role="tablist"
        aria-label="Chế độ xem vòng đời phòng học"
        className="flex flex-wrap gap-2 border-b border-ulc-border dark:border-ulc-dark-border"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === TAB_IDS.ALL}
          onClick={() => handleTabChange(TAB_IDS.ALL)}
          className={[
            '-mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors',
            activeTab === TAB_IDS.ALL
              ? 'border-ulc-primary text-ulc-primary dark:border-ulc-dark-accent dark:text-ulc-dark-accent'
              : `border-transparent ${MUTED_TEXT_CLASS} hover:text-ulc-text dark:hover:text-ulc-dark-text`,
          ].join(' ')}
        >
          Quản lý vòng đời phòng
          <span className="rounded-ulc-badge bg-ulc-muted px-2 py-0.5 text-xs dark:bg-ulc-dark-muted">
            {stats.total}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === TAB_IDS.ARCHIVED}
          onClick={() => handleTabChange(TAB_IDS.ARCHIVED)}
          className={[
            '-mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors',
            activeTab === TAB_IDS.ARCHIVED
              ? 'border-ulc-primary text-ulc-primary dark:border-ulc-dark-accent dark:text-ulc-dark-accent'
              : `border-transparent ${MUTED_TEXT_CLASS} hover:text-ulc-text dark:hover:text-ulc-dark-text`,
          ].join(' ')}
        >
          <Archive className="h-4 w-4" />
          Phòng đã lưu trữ (Archived)
          <span className="rounded-ulc-badge bg-ulc-danger-bg px-2 py-0.5 text-xs text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger">
            {stats.archived}
          </span>
        </button>
      </div>

      {/* Ghi chú chính sách lưu trữ >= 90 ngày & phân quyền Khôi phục trên tab Archived */}
      {activeTab === TAB_IDS.ARCHIVED && (
        <div className="ulc-card flex flex-col gap-1.5 bg-ulc-muted p-4 text-sm dark:bg-ulc-dark-muted">
          <div className="flex flex-wrap items-center gap-2 font-semibold">
            <ShieldBan className="h-4 w-4 text-ulc-danger dark:text-ulc-dark-danger" />
            <span className={STRONG_TEXT_CLASS}>
              Chính sách phòng đã lưu trữ (Archived · OPEN-12, AC-09)
            </span>
          </div>
          <p className={`text-xs leading-5 ${MUTED_TEXT_CLASS}`}>
            Thành viên thông thường bị chặn truy cập toàn bộ phòng{' '}
            <strong className={STRONG_TEXT_CLASS}>Archived</strong>. Dữ liệu được
            bảo toàn tối thiểu{' '}
            <strong className={STRONG_TEXT_CLASS}>
              {ARCHIVED_RETENTION_DAYS} ngày
            </strong>{' '}
            để phục vụ tra cứu lịch sử và giải quyết khiếu nại.{' '}
            {isSchoolAdmin ? (
              <strong className="text-ulc-primary dark:text-ulc-dark-accent">
                Với vai trò Admin trường, bạn có thể nhấn &quot;Khôi phục
                phòng&quot; trong thời hạn {ARCHIVED_RETENTION_DAYS} ngày để đưa
                phòng hoạt động trở lại.
              </strong>
            ) : (
              <strong className="text-ulc-warning dark:text-ulc-dark-warning">
                Chỉ Admin trường mới có quyền khôi phục phòng đã lưu trữ. Admin
                khoa chỉ có quyền xem danh sách lưu trữ trong khoa phụ trách.
              </strong>
            )}
          </p>
        </div>
      )}

      {/* Thanh tìm kiếm & Bộ lọc */}
      <section
        aria-label="Tìm kiếm và bộ lọc phòng học"
        className="flex flex-col gap-3"
      >
        <div
          className={[
            'grid gap-3',
            activeTab === TAB_IDS.ALL && isSchoolAdmin
              ? 'md:grid-cols-[2fr_1fr_1fr]'
              : activeTab === TAB_IDS.ALL || isSchoolAdmin
                ? 'md:grid-cols-[2fr_1fr]'
                : 'grid-cols-1',
          ].join(' ')}
        >
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ulc-secondary dark:text-ulc-dark-secondary"
            />
            <input
              type="search"
              aria-label="Tìm theo tên phòng, môn học, trưởng nhóm"
              placeholder="Tìm theo tên phòng, môn học, trưởng nhóm..."
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              className="ulc-input pl-10"
            />
          </div>

          {activeTab === TAB_IDS.ALL && (
            <select
              aria-label="Lọc theo trạng thái phòng"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="ulc-select"
            >
              {STATUS_FILTER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          )}

          {isSchoolAdmin && (
            <select
              aria-label="Lọc theo Khoa"
              value={departmentFilter}
              onChange={(event) => setDepartmentFilter(event.target.value)}
              className="ulc-select"
            >
              <option value={ALL_VALUE}>Tất cả các khoa</option>
              {departmentOptions.map((dept) => (
                <option key={dept.departmentId} value={dept.departmentId}>
                  {dept.name}
                  {dept.code ? ` (${dept.code})` : ''}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className={MUTED_TEXT_CLASS}>
            Đang hiển thị{' '}
            <strong className={STRONG_TEXT_CLASS}>{visibleRooms.length}</strong>{' '}
            phòng
            {activeTab === TAB_IDS.ARCHIVED ? ' đã lưu trữ (Archived)' : ''}
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="font-semibold text-ulc-primary hover:underline dark:text-ulc-dark-accent"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
      </section>

      {/* Nội dung danh sách */}
      {isLoading && <ListSkeleton />}

      {!isLoading && loadError && !isDepartmentScopeError && (
        <div
          role="alert"
          className="ulc-card flex flex-col items-start gap-3 p-6"
        >
          <p className="text-sm text-ulc-danger dark:text-ulc-dark-danger">
            {loadError.message || 'Không thể tải danh sách phòng học.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="ulc-btn-primary"
              onClick={handleReload}
            >
              Thử lại
            </button>
            {(loadError.status === 401 || loadError.requiresAuth) && (
              <Link
                to={loginRedirectUrl}
                state={loginRedirectState}
                className="ulc-btn-secondary"
              >
                Đăng nhập lại
              </Link>
            )}
          </div>
        </div>
      )}

      {!isLoading && !loadError && visibleRooms.length === 0 && (
        <div className="ulc-card flex flex-col items-center gap-2 p-8 text-center">
          <Archive className="h-8 w-8 text-ulc-secondary dark:text-ulc-dark-secondary" />
          <p className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>
            {activeTab === TAB_IDS.ARCHIVED
              ? 'Không có phòng học nào ở trạng thái đã lưu trữ (Archived).'
              : 'Không tìm thấy phòng học phù hợp với bộ lọc hiện tại.'}
          </p>
          <p className={`text-xs ${MUTED_TEXT_CLASS}`}>
            Thử thay đổi từ khóa tìm kiếm hoặc đặt lại bộ lọc trạng thái / khoa.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="ulc-btn-secondary mt-2"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
      )}

      {!isLoading && !loadError && visibleRooms.length > 0 && (
        <div className="flex flex-col gap-4">
          {visibleRooms.map((room) => (
            <LifecycleRoomCard
              key={room.groupId}
              room={room}
              isSchoolAdmin={isSchoolAdmin}
              referenceTimeMs={referenceTimeMs}
              onViewDetail={(target) => setDetailRoomId(target.groupId)}
              onLock={(target) => openActionDialog('lock', target)}
              onUnlock={(target) => openActionDialog('unlock', target)}
              onArchive={(target) => openActionDialog('archive', target)}
              onRestore={(target) => openActionDialog('restore', target)}
            />
          ))}
        </div>
      )}

      {/* Modal xem chi tiết / đối chiếu dữ liệu lưu trữ (AC-09) */}
      {detailRoom && (
        <RoomArchiveDetailModal
          room={detailRoom}
          isSchoolAdmin={isSchoolAdmin}
          referenceTimeMs={referenceTimeMs}
          onClose={() => setDetailRoomId(null)}
          onRestore={(target) => {
            setDetailRoomId(null)
            openActionDialog('restore', target)
          }}
        />
      )}

      {/* Modal thao tác Khóa / Mở khóa / Giải tán / Khôi phục */}
      {dialog && (
        <LifecycleActionModal
          key={`${dialog.type}-${dialog.room.groupId}`}
          dialog={dialog}
          isSubmitting={isSubmitting}
          errorMessage={actionError}
          onCancel={() => setDialog(null)}
          onConfirm={handleConfirmDialog}
        />
      )}
    </div>
  )
}
