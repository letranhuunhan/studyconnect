import {
  Archive,
  BarChart3,
  ClipboardCheck,
  Flag,
  FileWarning,
  HeartHandshake,
  KeyRound,
  LogIn,
  LogOut,
  Menu,
  Plus,
  ScrollText,
  Search,
  User,
  UserCog,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import campusBg from '../assets/hcmus-campus.jpg'
import hcmusLogo from '../assets/hcmus-logo-transparent.png'
import hcmusLogoWhite from '../assets/hcmus-logo-white.png'
import { useTheme } from '../context/ThemeContext'
import useAuthSession from '../hooks/useAuthSession'
import {
  logoutUser,
  syncAuthSessionFromServer,
} from '../services/authApi'
import NotificationDropdown from './NotificationDropdown'

const workspaceNavItems = [
  { to: '/rooms', label: 'Khám phá phòng', icon: Search, end: true },
  { to: '/rooms/joined', label: 'Phòng đã tham gia', icon: Users, end: true },
  { to: '/rooms/create', label: 'Tạo phòng', icon: Plus, end: false },
  { to: '/contributions', label: 'Đánh giá đóng góp', icon: HeartHandshake, end: false },
  { to: '/reports/me', label: 'Báo cáo của tôi', icon: FileWarning, end: true },
]
const authNavItems = [
  { to: '/login', label: 'Đăng nhập', icon: LogIn },
  { to: '/register', label: 'Đăng ký', icon: UserPlus },
  { to: '/verify-otp', label: 'Xác thực OTP', icon: KeyRound },
]


// Mục quản trị: chỉ hiện với vai trò quản trị tương ứng (server vẫn kiểm tra quyền)
const adminNavItems = [
  {
    to: '/admin/dashboard',
    label: 'Dashboard thống kê',
    icon: BarChart3,
    roles: ['SchoolAdmin', 'DepartmentAdmin'],
  },
  {
    to: '/admin/rooms/approval',
    label: 'Duyệt phòng',
    icon: ClipboardCheck,
    roles: ['SchoolAdmin', 'DepartmentAdmin'],
  },
  {
    to: '/admin/rooms/lifecycle',
    label: 'Quản lý & Lưu trữ phòng',
    icon: Archive,
    roles: ['SchoolAdmin', 'DepartmentAdmin'],
  },
  {
    to: '/admin/accounts',
    label: 'Quản lý tài khoản',
    icon: UserCog,
    roles: ['SchoolAdmin'],
  },
  {
    to: '/moderation/reports',
    label: 'Hàng đợi kiểm duyệt',
    icon: Flag,
    roles: ['Moderator', 'DepartmentAdmin', 'SchoolAdmin'],
  },
  {
    to: '/admin/audit-logs',
    label: 'Nhật ký hệ thống',
    icon: ScrollText,
    roles: ['SchoolAdmin', 'DepartmentAdmin'],
  },
]

const ROUTE_BREADCRUMBS = {
  '/rooms': 'Cộng đồng  /  Phòng học',
  '/rooms/joined': 'Cộng đồng  /  Phòng đã tham gia',
  '/rooms/create': 'Cộng đồng  /  Phòng học',
  '/contributions': 'Nhóm học  /  Đánh giá đóng góp',
  '/login': 'Tài khoản  /  Đăng nhập',
  '/register': 'Tài khoản  /  Đăng ký',
  '/verify-otp': 'Tài khoản  /  Xác thực OTP',
  '/admin/dashboard': 'Quản trị  /  Dashboard thống kê',
  '/admin/audit-logs': 'Quản trị  /  Nhật ký hệ thống',
  '/admin/rooms/approval': 'Quản trị  /  Duyệt phòng',
  '/admin/rooms/lifecycle': 'Quản trị  /  Quản lý & Lưu trữ phòng',
  '/admin/accounts': 'Quản trị  /  Tài khoản',
  '/moderation/reports': 'Kiểm duyệt  /  Báo cáo',
  '/reports/me': 'Tài khoản  /  Báo cáo của tôi',
  '/profile': 'Tài khoản  /  Hồ sơ cá nhân',
}
// Trang có tham số (:roomId) không khớp khóa cố định ở trên nên nhận diện bằng biểu thức chính quy
const DYNAMIC_BREADCRUMBS = [
  { pattern: /^\/rooms\/[^/]+\/schedule$/, label: 'Cộng đồng  /  Lịch rảnh nhóm' },
  { pattern: /^\/rooms\/[^/]+\/call$/, label: 'Cộng đồng  /  Video call' },
  { pattern: /^\/members\/[^/]+$/, label: 'Cộng đồng  /  Hồ sơ thành viên' },
  {
    pattern: /^\/rooms\/[^/]+\/contributions$/,
    label: ROUTE_BREADCRUMBS['/contributions'],
  },
]
function getBreadcrumb(pathname) {
  if (ROUTE_BREADCRUMBS[pathname]) return ROUTE_BREADCRUMBS[pathname]
  const matched = DYNAMIC_BREADCRUMBS.find((item) => item.pattern.test(pathname))
  return matched?.label ?? 'Cộng đồng  /  Phòng học'
}


export default function Layout() {
  const { isDark, setTheme } = useTheme()
  const location = useLocation()
  const navigate = useNavigate()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const session = useAuthSession()
  const hasToken = Boolean(session?.accessToken || session?.token)
  const isStaffRoute =
    location.pathname.startsWith('/admin') ||
    location.pathname.startsWith('/moderation')

  useEffect(() => {
    if (!hasToken) return undefined
    const controller = new AbortController()
    void syncAuthSessionFromServer(controller.signal)
    return () => controller.abort()
  }, [hasToken, isStaffRoute, location.pathname])

  async function handleLogout() {
    setMobileMenuOpen(false)
    await logoutUser()
    navigate('/login', { replace: true })
  }
  const displayName = session?.user?.fullName || 'Sinh viên HCMUS'
  const roleLabel = session?.user?.role || 'Sinh viên'
  const visibleAdminNavItems = adminNavItems.filter((item) =>
    item.roles.includes(session?.user?.role),
  )
   const breadcrumb = getBreadcrumb(location.pathname)

  const isAuthRoute = ['/login', '/register', '/verify-otp'].includes(
    location.pathname,
  )

  const getSidebarLinkClass = ({ isActive }) =>
    [
      'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm leading-[19px] transition-all',
      isActive
        ? 'border border-white/80 bg-white/65 font-semibold text-ulc-primary shadow-[0_4px_14px_rgba(17,53,154,0.10),inset_0_1px_1px_rgba(255,255,255,0.9)] dark:border-white/20 dark:bg-white/15 dark:text-ulc-dark-accent dark:shadow-[0_4px_14px_rgba(0,0,0,0.25)]'
        : 'font-medium text-ulc-text hover:bg-white/40 dark:text-ulc-dark-text dark:hover:bg-white/10',
    ].join(' ')

  const sidebarContent = (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Nhận diện thương hiệu cố định ở đỉnh sidebar */}
      <div className="shrink-0 px-5 pb-4 pt-5">
        <Link
          to="/rooms"
          onClick={() => setMobileMenuOpen(false)}
          className="flex items-center gap-2.5"
        >
          <img
            src={hcmusLogo}
            alt="Logo Trường ĐH Khoa học Tự nhiên"
            className="h-10 w-11 shrink-0 object-contain drop-shadow-[0_0_8px_rgba(255,255,255,0.85)] dark:hidden"
          />
          <img
            src={hcmusLogoWhite}
            alt="Logo Trường ĐH Khoa học Tự nhiên"
            className="hidden h-10 w-11 shrink-0 object-contain drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)] dark:block"
          />
          <div className="min-w-0">
            <div className="truncate text-[15px] font-bold leading-[21px] text-ulc-text dark:text-ulc-dark-text">
              studyconnect
            </div>
            <div className="truncate text-xs font-medium leading-[17px] text-ulc-secondary dark:text-ulc-dark-secondary">
              Cộng đồng học tập
            </div>
          </div>
        </Link>
        <div className="mt-5 h-px w-full bg-ulc-border dark:bg-ulc-dark-border" />
      </div>

      {/* Chỉ cuộn từ Không gian học tập trở xuống */}
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 pb-5 pt-1">
        {/* Không gian học tập */}
        <nav aria-label="Điều hướng chính" className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <span className="px-1 text-[11px] font-bold uppercase leading-[15px] tracking-wider text-ulc-secondary dark:text-ulc-dark-secondary">
            Không gian học tập
          </span>
          {workspaceNavItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileMenuOpen(false)}
                className={getSidebarLinkClass}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            )
          })}
        </div>

        {visibleAdminNavItems.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className="px-1 text-[11px] font-bold uppercase leading-[15px] tracking-wider text-ulc-secondary dark:text-ulc-dark-secondary">
              Quản trị
            </span>
            {visibleAdminNavItems.map((item) => {
              const Icon = item.icon
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={getSidebarLinkClass}
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              )
            })}
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <span className="px-1 text-[11px] font-bold uppercase leading-[15px] tracking-wider text-ulc-secondary dark:text-ulc-dark-secondary">
            Tài khoản
          </span>
          {hasToken ? (
            <>
              <NavLink
                to="/profile"
                onClick={() => setMobileMenuOpen(false)}
                className={getSidebarLinkClass}
              >
                <User className="h-[18px] w-[18px] shrink-0" />
                <span>Hồ sơ của tôi</span>
              </NavLink>
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center gap-2.5 rounded-ulc-sm px-2.5 py-2.5 text-left text-sm font-medium leading-[19px] text-ulc-danger transition-colors hover:bg-ulc-danger-bg dark:text-ulc-dark-danger dark:hover:bg-ulc-dark-danger-bg"
              >
                <LogOut className="h-[18px] w-[18px] shrink-0" />
                <span>Đăng xuất</span>
              </button>
            </>
          ) : (
            authNavItems.map((item) => {
              const Icon = item.icon
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={getSidebarLinkClass}
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              )
            })
          )}
        </div>
      </nav>

      {/* Spacer đẩy tài khoản xuống đáy */}
      <div className="flex-1" />

      <div className="h-px w-full bg-ulc-border dark:bg-ulc-dark-border" />

        {/* Tài khoản hiện tại */}
        <div className="flex flex-col gap-0.5">
          <div className="truncate text-sm font-semibold leading-[19px] text-ulc-text dark:text-ulc-dark-text">
            {displayName}
          </div>
          <div className="truncate text-xs leading-[17px] text-ulc-secondary dark:text-ulc-dark-secondary">
            {session?.user?.email || 'Tài khoản sinh viên'}
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <div className="relative flex min-h-screen w-full text-ulc-text transition-colors duration-200 dark:text-ulc-dark-text">
      {/* Nền khuôn viên HCMUS sắc nét phía sau + lớp phủ không làm đục ảnh để kính khúc xạ rõ */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: `url(${campusBg})` }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-gradient-to-b from-white/25 via-sky-50/32 to-slate-100/40 transition-colors duration-200 dark:from-[#060b16]/52 dark:via-[#081020]/60 dark:to-[#050914]/70"
      />

      {/* Sidebar Desktop (238px Liquid Glass) */}
      <aside className="liquid-sidebar relative z-10 hidden w-[238px] shrink-0 overflow-hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        {sidebarContent}
      </aside>

      {/* Sidebar Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu điều hướng"
        >
          <div
            className="fixed inset-0 bg-[rgba(5,9,18,0.45)] backdrop-blur-[3px] dark:bg-[rgba(5,9,18,0.70)]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="liquid-sidebar relative z-10 flex h-full w-[260px] flex-col overflow-hidden !bg-white/75 dark:!bg-[#0d1424]/80">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Đóng menu"
              className="absolute right-3 top-4 rounded-ulc-sm p-1.5 text-ulc-secondary hover:bg-white/50 hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:bg-white/10 dark:hover:text-ulc-dark-text"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Khu vực nội dung bên phải */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Thanh tiêu đề (Header 72px Liquid Glass) */}
        <header className="liquid-header sticky top-0 z-20 flex h-[72px] shrink-0 items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
          <div className="flex min-w-0 items-center gap-3">
             {hasToken && <NotificationDropdown />}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở menu điều hướng"
              className="inline-flex items-center justify-center rounded-ulc-sm border border-ulc-border bg-ulc-muted p-2 text-ulc-text transition-colors hover:bg-ulc-accent-soft dark:border-ulc-dark-border dark:bg-ulc-dark-muted dark:text-ulc-dark-text dark:hover:bg-ulc-dark-accent-soft lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="truncate text-sm font-medium leading-[19px] text-ulc-secondary dark:text-ulc-dark-secondary">
              {breadcrumb}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            {/* ULC / Theme Switcher (Light | Dark) */}
            <div
              role="group"
              aria-label="Chuyển đổi giao diện Sáng / Tối"
              className="inline-flex items-center gap-1 rounded-ulc-md border border-ulc-border bg-ulc-muted p-1 dark:border-ulc-dark-border dark:bg-ulc-dark-muted"
            >
              <button
                type="button"
                onClick={() => setTheme('light')}
                aria-pressed={!isDark}
                className={[
                  'rounded-ulc-sm px-2.5 py-1.5 text-xs font-semibold leading-[17px] transition-colors',
                  !isDark
                    ? 'bg-ulc-accent-soft text-ulc-primary'
                    : 'text-ulc-dark-secondary hover:text-ulc-dark-text',
                ].join(' ')}
              >
                Light
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                aria-pressed={isDark}
                className={[
                  'rounded-ulc-sm px-2.5 py-1.5 text-xs font-semibold leading-[17px] transition-colors',
                  isDark
                    ? 'bg-ulc-dark-accent-soft text-ulc-dark-accent'
                    : 'text-ulc-secondary hover:text-ulc-text',
                ].join(' ')}
              >
                Dark
              </button>
            </div>

            {/* ULC / Badge (Sinh viên) */}
            <span className="hidden rounded-ulc-badge bg-ulc-accent-soft px-2.5 py-[5px] text-xs font-semibold leading-[17px] text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent sm:inline-flex">
              {roleLabel}
            </span>
          </div>
        </header>

        {/* Nội dung màn hình (padding 40px trên desktop theo Figma ULC) */}
        <main
          className={[
            'flex flex-1 flex-col px-4 py-6 sm:px-6 sm:py-8 lg:p-10',
            isAuthRoute ? 'items-center justify-center' : 'items-stretch',
          ].join(' ')}
        >
          <Outlet />
        </main>
      </div>
    </div>
  )
}
