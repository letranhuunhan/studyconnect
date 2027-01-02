import { useEffect, useRef, useState } from 'react'
import {
  Crown,
  Flag,
  Loader2,
  Lock,
  LogIn,
  Menu,
  ShieldCheck,
  UserMinus,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatDateTime, getInitials } from './roomUtils'

export default function RoomMemberList({
  room,
  currentUser,
  isAuthenticated,
  membersAccess,
  isLeader = false,
  busyMemberId = null,
  onRequireLogin,
  onReportMember,
  onToggleViceLeader,
  onTransferLeader,
  onKickMember,
}) {
  const canViewMembers = Boolean(membersAccess?.canViewMembers)
  const members = Array.isArray(room.members) ? room.members : []
  const [openMenuId, setOpenMenuId] = useState(null)
  const listRef = useRef(null)

  useEffect(() => {
    if (!openMenuId) return undefined

    const handleClickOutside = (event) => {
      if (listRef.current && !listRef.current.contains(event.target)) {
        setOpenMenuId(null)
      }
    }
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpenMenuId(null)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [openMenuId])

  return (
    <section
      aria-label="Danh sách thành viên hiện tại"
      className="ulc-card overflow-visible"
    >
      <div className="flex items-center justify-between gap-2 border-b border-ulc-border px-5 py-4 dark:border-ulc-dark-border">
        <h2 className="text-base font-bold leading-[22px] text-ulc-text dark:text-ulc-dark-text xl:text-lg xl:leading-7">
          Danh sách thành viên ({room.currentMembers}/{room.maxMembers})
        </h2>
        <span className="text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
          {canViewMembers ? 'Đang hoạt động trong phòng' : 'Bảo vệ quyền riêng tư'}
        </span>
      </div>

      {/* NFR-SEC-04: Không gọi bừa API /members hoặc hiển thị thông tin nhạy cảm với khách / người ngoài phòng */}
      {!canViewMembers ? (
        <div className="flex flex-col items-start gap-3 px-5 py-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
              <Lock className="h-4 w-4" />
            </span>
            <div className="flex flex-col gap-0.5">
              <p className="text-sm font-semibold text-ulc-text dark:text-ulc-dark-text">
                Danh sách thành viên chỉ hiển thị cho thành viên phòng
              </p>
              <p className="text-xs leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
                {membersAccess?.accessNotice ||
                  'Hãy tham gia phòng học để xem danh sách thành viên đang hoạt động.'}
              </p>
            </div>
          </div>

          {!isAuthenticated && (
            <button
              type="button"
              onClick={onRequireLogin}
              className="ulc-btn-secondary shrink-0 py-2 text-xs"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Đăng nhập</span>
            </button>
          )}
        </div>
      ) : members.length === 0 ? (
        <div className="px-5 py-6 text-center text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
          Hiện chưa có dữ liệu thành viên trong phòng.
        </div>
      ) : (
        <ul ref={listRef} className="divide-y divide-ulc-border dark:divide-ulc-dark-border">
          {members.map((member, index) => {
            const isMe = Boolean(currentUser && member.id === currentUser.id)
            const isMemberLeader =
              member.groupRole === 'Leader' ||
              (member.role || '').includes('Trưởng nhóm')
            const isMemberViceLeader =
              member.groupRole === 'ViceLeader' ||
              (member.role || '').includes('Phó nhóm')
            const isBusy = busyMemberId === member.id
            const isMenuOpen = openMenuId === member.id
            const openUpward = index >= members.length - 1 && members.length > 2
            const subtitle =
              [member.departmentName, member.major].filter(Boolean).join(' · ') ||
              (member.joinedAt
                ? `Tham gia lúc ${formatDateTime(member.joinedAt)}`
                : 'Thành viên hoạt động')

            const showLeaderMenu = isLeader && !isMe && !isMemberLeader

            return (
              <li
                key={member.id}
                className={[
                  'flex items-center justify-between gap-3 px-5 py-3.5 transition-colors',
                  isMe
                    ? 'bg-ulc-accent-soft/35 dark:bg-ulc-dark-accent-soft/25'
                    : 'hover:bg-ulc-muted/50 dark:hover:bg-ulc-dark-muted/35',
                  index === members.length - 1 ? 'rounded-b-ulc-card' : '',
                ].join(' ')}
              >
                <div className="flex min-w-0 items-center gap-3">
                  {member.avatarUrl ? (
                    <img
                      src={member.avatarUrl}
                      alt={member.fullName}
                      className="h-9 w-9 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ulc-accent-soft text-xs font-bold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                      {getInitials(member.fullName)}
                    </span>
                  )}

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Link
                        to={isMe ? '/profile' : `/members/${encodeURIComponent(member.id)}`}
                        className="truncate text-sm font-bold leading-[19px] text-ulc-text hover:text-ulc-primary hover:underline dark:text-ulc-dark-text dark:hover:text-ulc-dark-accent"
                      >
                        {member.fullName}
                      </Link>
                      {isMe && (
                        <span className="rounded-ulc-badge bg-ulc-primary px-2 py-0.5 text-[10px] font-bold leading-3 text-white dark:bg-ulc-dark-accent dark:text-ulc-dark-bg">
                          Bạn
                        </span>
                      )}
                    </div>
                    {/* NFR-SEC-04: Tuyệt đối không hiển thị MSSV / studentId của thành viên */}
                    <p className="truncate text-xs leading-4 text-ulc-secondary dark:text-ulc-dark-secondary">
                      {subtitle}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className={[
                      'rounded-ulc-badge px-3 py-1 text-xs font-semibold leading-4',
                      isMemberLeader
                        ? 'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
                        : isMemberViceLeader
                          ? 'bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning'
                          : 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
                    ].join(' ')}
                  >
                    {member.role}
                  </span>

                  {showLeaderMenu ? (
                    <div className="relative">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          setOpenMenuId((prev) =>
                            prev === member.id ? null : member.id,
                          )
                        }
                        title={`Tùy chọn cho ${member.fullName}`}
                        aria-label={`Tùy chọn cho ${member.fullName}`}
                        aria-haspopup="menu"
                        aria-expanded={isMenuOpen}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-ulc-sm border border-ulc-border bg-ulc-surface text-ulc-secondary transition-colors hover:border-ulc-primary/50 hover:text-ulc-primary disabled:cursor-not-allowed disabled:opacity-50 dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-secondary dark:hover:border-ulc-dark-accent/50 dark:hover:text-ulc-dark-accent"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Menu className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>

                      {isMenuOpen && (
                        <div
                          role="menu"
                          className={[
                            'ulc-card absolute right-0 z-30 w-48 p-1.5 shadow-xl',
                            openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
                          ].join(' ')}
                        >
                          {onToggleViceLeader && (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuId(null)
                                onToggleViceLeader(member)
                              }}
                              className="flex w-full items-center gap-2 rounded-ulc-sm px-2.5 py-2 text-left text-xs font-medium text-ulc-text transition-colors hover:bg-ulc-muted/80 dark:text-ulc-dark-text dark:hover:bg-ulc-dark-muted/80"
                            >
                              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-ulc-primary dark:text-ulc-dark-accent" aria-hidden="true" />
                              <span>
                                {isMemberViceLeader ? 'Gỡ phó nhóm' : 'Phong phó nhóm'}
                              </span>
                            </button>
                          )}

                          {onTransferLeader && (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuId(null)
                                onTransferLeader(member)
                              }}
                              className="flex w-full items-center gap-2 rounded-ulc-sm px-2.5 py-2 text-left text-xs font-medium text-ulc-text transition-colors hover:bg-ulc-muted/80 dark:text-ulc-dark-text dark:hover:bg-ulc-dark-muted/80"
                            >
                              <Crown className="h-3.5 w-3.5 shrink-0 text-ulc-warning dark:text-ulc-dark-warning" aria-hidden="true" />
                              <span>Trưởng nhóm</span>
                            </button>
                          )}

                          {onKickMember && (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuId(null)
                                onKickMember(member)
                              }}
                              className="flex w-full items-center gap-2 rounded-ulc-sm px-2.5 py-2 text-left text-xs font-medium text-ulc-danger transition-colors hover:bg-ulc-danger-bg/70 dark:text-ulc-dark-danger dark:hover:bg-ulc-dark-danger-bg/70"
                            >
                              <UserMinus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>Trục xuất</span>
                            </button>
                          )}

                          {onReportMember && (
                            <>
                              <div className="my-1 border-t border-ulc-border/70 dark:border-ulc-dark-border/70" />
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenMenuId(null)
                                  onReportMember(member)
                                }}
                                className="flex w-full items-center gap-2 rounded-ulc-sm px-2.5 py-2 text-left text-xs font-medium text-ulc-secondary transition-colors hover:bg-ulc-danger-bg/60 hover:text-ulc-danger dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-danger-bg/60 dark:hover:text-ulc-dark-danger"
                              >
                                <Flag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>Báo cáo</span>
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    !isMe &&
                    onReportMember && (
                      <button
                        type="button"
                        onClick={() => onReportMember(member)}
                        title={`Báo cáo thành viên ${member.fullName}`}
                        aria-label={`Báo cáo thành viên ${member.fullName}`}
                        className="inline-flex items-center gap-1 rounded-ulc-sm border border-ulc-border bg-ulc-surface px-2 py-1 text-[11px] font-semibold text-ulc-secondary transition-colors hover:border-ulc-danger/50 hover:text-ulc-danger dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-secondary dark:hover:border-ulc-dark-danger/50 dark:hover:text-ulc-dark-danger"
                      >
                        <Flag className="h-3 w-3" aria-hidden="true" />
                        <span className="hidden sm:inline">Báo cáo</span>
                      </button>
                    )
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
