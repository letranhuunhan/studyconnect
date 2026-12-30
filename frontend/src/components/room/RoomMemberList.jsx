import { Flag, Lock, LogIn } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatDateTime, getInitials } from './roomUtils'

export default function RoomMemberList({
  room,
  currentUser,
  isAuthenticated,
  membersAccess,
  onRequireLogin,
  onReportMember,
}) {
  const canViewMembers = Boolean(membersAccess?.canViewMembers)
  const members = Array.isArray(room.members) ? room.members : []

  return (
    <section
      aria-label="Danh sách thành viên hiện tại"
      className="ulc-card overflow-hidden"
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
        <ul className="divide-y divide-ulc-border dark:divide-ulc-dark-border">
          {members.map((member) => {
            const isMe = Boolean(currentUser && member.id === currentUser.id)
            const isLeader =
              member.groupRole === 'Leader' ||
              (member.role || '').includes('Trưởng nhóm')
            const subtitle =
              [member.departmentName, member.major].filter(Boolean).join(' · ') ||
              (member.joinedAt
                ? `Tham gia lúc ${formatDateTime(member.joinedAt)}`
                : 'Thành viên hoạt động')

            return (
              <li
                key={member.id}
                className={[
                  'flex items-center justify-between gap-3 px-5 py-3.5 transition-colors',
                  isMe
                    ? 'bg-ulc-accent-soft/35 dark:bg-ulc-dark-accent-soft/25'
                    : 'hover:bg-ulc-muted/50 dark:hover:bg-ulc-dark-muted/35',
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
                      isLeader
                        ? 'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
                        : 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
                    ].join(' ')}
                  >
                    {member.role}
                  </span>
                  {!isMe && onReportMember && (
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
