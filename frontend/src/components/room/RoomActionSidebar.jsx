import {
  CalendarDays,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  Send,
  Video,
  XCircle,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { ROOM_PRIVACY, formatGroupRoleLabel } from '../../services/roomApi'
import { OUTLINE_DANGER_BTN_CLASS, formatDateTime } from './roomUtils'

export default function RoomActionSidebar({
  room,
  isAuthenticated,
  isPendingApproval,
  isFullState,
  membership,
  groupLimit,
  busyAction,
  inviteCodeInput,
  inviteCodeError,
  onInviteCodeChange,
  onJoinRoom,
  onOpenLeaveModal,
  onCancelJoinRequest,
  onRequireLogin,
}) {
  const isPrivate = room.privacy === ROOM_PRIVACY.PRIVATE
  const isAtLimit = Boolean(groupLimit?.isAtLimit)

  const handleFormSubmit = (event) => {
    event.preventDefault()
    if (!isAuthenticated) {
      onRequireLogin()
      return
    }
    onJoinRoom()
  }

  return (
    <section className="ulc-card overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-ulc-border px-5 py-4 dark:border-ulc-dark-border">
        <h2 className="text-base font-bold leading-[22px] text-ulc-text dark:text-ulc-dark-text xl:text-lg xl:leading-7">
          Tham gia phòng học
        </h2>
        {isAuthenticated && groupLimit && (
          <span
            className={[
              'rounded-ulc-badge px-2.5 py-0.5 text-[11px] font-semibold leading-4',
              isAtLimit
                ? 'bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger'
                : 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
            ].join(' ')}
          >
            {groupLimit.joinedCount}/{groupLimit.maxGroups} nhóm
          </span>
        )}
      </div>

      <div className="flex flex-col gap-4 p-5">
        {/* Trường hợp 1: Phòng đang chờ phê duyệt */}
        {isPendingApproval && (
          <div className="flex flex-col gap-1.5 rounded-ulc-md bg-ulc-muted p-3.5 text-xs leading-[18px] text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
            <p className="font-semibold text-ulc-text dark:text-ulc-dark-text">
              Chưa mở đăng ký tham gia
            </p>
            <p>
              Phòng này đang chờ nhà trường phê duyệt. Bạn có thể sao chép liên kết ở đầu trang để theo dõi trạng thái phê duyệt.
            </p>
          </div>
        )}

        {/* Trường hợp 2: Người dùng đã là thành viên (duy nhất 1 nút Rời phòng trên toàn trang) */}
        {!isPendingApproval && membership.isMember && (
          <div className="flex flex-col gap-3">
            <div className="flex items-start gap-2.5 rounded-ulc-md border border-ulc-success/30 bg-ulc-success-bg p-3.5 text-ulc-success dark:border-ulc-dark-success/30 dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="flex flex-col gap-0.5">
                <span className="text-[13px] font-bold leading-[18px]">
                  Bạn đang là {formatGroupRoleLabel(membership.groupRole).toLowerCase()} phòng này
                </span>
                <span className="text-xs leading-[17px] opacity-90">
                  Nếu rời phòng khi có người chờ, suất trống sẽ tự động giữ chỗ 24 giờ cho vị trí #1 (OPEN-02).
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Link
                to={`/rooms/${room.id}/schedule`}
                className="ulc-btn-secondary px-3 py-2.5 text-xs"
              >
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Lịch rảnh</span>
              </Link>
              <Link
                to={`/rooms/${room.id}/call`}
                className="ulc-btn-primary px-3 py-2.5 text-xs"
              >
                <Video className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Video call</span>
              </Link>
            </div>

            <button
              type="button"
              onClick={onOpenLeaveModal}
              disabled={Boolean(busyAction)}
              className={`${OUTLINE_DANGER_BTN_CLASS} w-full py-2.5`}
            >
              {busyAction === 'leave-room' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LogOut className="h-3.5 w-3.5" />
              )}
              <span>Rời phòng</span>
            </button>
          </div>
        )}

        {/* Trường hợp 3: Đã gửi yêu cầu duyệt tham gia phòng */}
        {!isPendingApproval &&
          !membership.isMember &&
          membership.hasPendingRequest && (
            <div className="flex flex-col gap-3">
              <div className="flex items-start gap-2.5 rounded-ulc-md border border-ulc-warning/30 bg-ulc-warning-bg p-3.5 text-ulc-warning dark:border-ulc-dark-warning/30 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                <Clock className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="flex flex-col gap-0.5">
                  <span className="text-[13px] font-bold leading-[18px]">
                    Đang chờ Trưởng nhóm duyệt
                  </span>
                  <span className="text-xs leading-[17px] opacity-90">
                    {membership.pendingRequest?.requestedAt
                      ? `Gửi lúc ${formatDateTime(membership.pendingRequest.requestedAt)}`
                      : 'Yêu cầu tham gia của bạn đang chờ Trưởng nhóm hoặc Phó nhóm xét duyệt.'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onCancelJoinRequest}
                disabled={Boolean(busyAction)}
                className={`${OUTLINE_DANGER_BTN_CLASS} w-full py-2.5`}
              >
                {busyAction === 'cancel-request' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <XCircle className="h-3.5 w-3.5" />
                )}
                <span>Hủy yêu cầu tham gia</span>
              </button>
            </div>
          )}

        {/* Trường hợp 4: Phòng còn chỗ (Đang hoạt động) */}
        {!isPendingApproval &&
          !membership.isMember &&
          !membership.hasPendingRequest &&
          !isFullState && (
            <form onSubmit={handleFormSubmit} className="flex flex-col gap-3.5">
              <div className="rounded-ulc-md bg-ulc-muted/80 p-3.5 text-xs leading-[18px] text-ulc-secondary dark:bg-ulc-dark-muted/80 dark:text-ulc-dark-secondary">
                Phòng hiện còn{' '}
                <strong className="text-ulc-text dark:text-ulc-dark-text">
                  {room.openUnreservedSlots} chỗ trống
                </strong>
                .{' '}
                {!isAuthenticated
                  ? 'Vui lòng đăng nhập bằng tài khoản sinh viên để tham gia phòng học này.'
                  : isPrivate
                    ? room.requireApproval
                      ? 'Đây là phòng Riêng tư có bật duyệt thành viên: hãy nhập mã mời do Trưởng nhóm cung cấp để gửi yêu cầu xét duyệt.'
                      : 'Đây là phòng Riêng tư: nhập mã mời hợp lệ do Trưởng nhóm cung cấp để vào phòng.'
                    : room.requireApproval
                      ? 'Phòng bật chế độ duyệt thành viên: gửi yêu cầu để Trưởng nhóm xét duyệt.'
                      : 'Đây là phòng Công khai, bạn có thể tham gia ngay lập tức.'}
              </div>

              {/* Phòng Riêng tư: ô nhập mã mời (không in gợi ý/lộ mã mời) */}
              {isAuthenticated && isPrivate && (
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="detail-invite-code"
                    className="text-xs font-semibold text-ulc-text dark:text-ulc-dark-text"
                  >
                    Mã mời phòng riêng tư (Invite Code){' '}
                    <span className="text-ulc-danger dark:text-ulc-dark-danger">
                      *
                    </span>
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ulc-secondary dark:text-ulc-dark-secondary" />
                    <input
                      id="detail-invite-code"
                      type="text"
                      value={inviteCodeInput}
                      onChange={(event) =>
                        onInviteCodeChange(event.target.value)
                      }
                      placeholder="Nhập mã mời do Trưởng nhóm cung cấp"
                      disabled={Boolean(busyAction) || isAtLimit}
                      className={[
                        'ulc-input py-2.5 pl-9 text-xs',
                        inviteCodeError
                          ? '!border-ulc-danger !bg-ulc-danger-bg dark:!border-ulc-dark-danger dark:!bg-ulc-dark-danger-bg'
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    />
                  </div>
                  {inviteCodeError && (
                    <p className="text-xs font-medium leading-4 text-ulc-danger dark:text-ulc-dark-danger">
                      {inviteCodeError}
                    </p>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={Boolean(busyAction) || (isAuthenticated && isAtLimit)}
                className="ulc-btn-primary w-full py-2.5 text-xs"
              >
                {busyAction === 'join-room' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : !isAuthenticated ? (
                  <LogIn className="h-3.5 w-3.5" />
                ) : room.requireApproval ? (
                  <Send className="h-3.5 w-3.5" />
                ) : (
                  <LogIn className="h-3.5 w-3.5" />
                )}
                <span>
                  {!isAuthenticated
                    ? 'Đăng nhập để tham gia phòng'
                    : room.requireApproval
                      ? 'Gửi yêu cầu tham gia'
                      : 'Tham gia phòng'}
                </span>
              </button>
            </form>
          )}
      </div>
    </section>
  )
}
