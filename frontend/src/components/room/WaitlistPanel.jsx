import {
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  UserPlus,
  XCircle,
} from 'lucide-react'
import {
  MAX_JOINED_GROUPS,
  MAX_WAITLIST_SIZE,
  ROOM_PRIVACY,
  WAITLIST_STATUS,
} from '../../services/roomApi'
import { OUTLINE_DANGER_BTN_CLASS, formatCountdown } from './roomUtils'

export default function WaitlistPanel({
  room,
  currentUser,
  isAuthenticated,
  isFullState,
  forceWaitlistMode = false,
  showJoinCard,
  membership,
  waitlistInfo,
  groupLimit,
  busyAction,
  nowMs,
  waitlistInviteCode,
  waitlistInviteError,
  onWaitlistInviteCodeChange,
  onJoinWaitlist,
  onLeaveWaitlist,
  onRequireLogin,
}) {
  const isPrivate = room.privacy === ROOM_PRIVACY.PRIVATE
  const isAtLimit = Boolean(groupLimit?.isAtLimit)
  const maxSize = waitlistInfo.maxSize || MAX_WAITLIST_SIZE
  const effectiveFullState = Boolean(isFullState || forceWaitlistMode)

  const isWaitlistJoinDisabled =
    Boolean(busyAction) ||
    waitlistInfo.isFull ||
    (isAuthenticated && isAtLimit) ||
    membership.isMember ||
    waitlistInfo.isUserInWaitlist ||
    !effectiveFullState

  const waitlistDisableReason = membership.isMember
    ? 'Bạn đã là thành viên của phòng này.'
    : waitlistInfo.isFull
      ? `Danh sách chờ đã đủ tối đa ${maxSize}/${maxSize} sinh viên (OPEN-02).`
      : isAuthenticated && isAtLimit
        ? `Bạn đã tham gia ${groupLimit.joinedCount}/${groupLimit.maxGroups || MAX_JOINED_GROUPS} nhóm (đạt giới hạn < 10 nhóm — BR-03 / AC-03).`
        : !effectiveFullState
          ? 'Phòng hiện vẫn còn chỗ trống, bạn có thể tham gia phòng trực tiếp.'
          : ''

  const handleWaitlistSubmit = (event) => {
    event.preventDefault()
    if (!isAuthenticated) {
      onRequireLogin()
      return
    }
    onJoinWaitlist()
  }

  return (
    <section
      aria-label="Danh sách chờ phòng học"
      className="ulc-card overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ulc-border px-5 py-4 dark:border-ulc-dark-border">
        <h2 className="text-base font-bold leading-[22px] text-ulc-text dark:text-ulc-dark-text xl:text-lg xl:leading-7">
          Danh sách chờ ({waitlistInfo.count}/{maxSize})
        </h2>

        <div className="flex flex-wrap items-center gap-1.5">
          {!showJoinCard && isAuthenticated && groupLimit && (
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

          {waitlistInfo.isUserInWaitlist ? (
            <span className="rounded-ulc-badge bg-ulc-accent-soft px-2.5 py-0.5 text-[11px] font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
              {waitlistInfo.isUserHoldingSlot
                ? 'Vị trí #1'
                : waitlistInfo.userPosition
                  ? `Bạn: #${waitlistInfo.userPosition}`
                  : 'Đang chờ'}
            </span>
          ) : waitlistInfo.isFull ? (
            <span className="rounded-ulc-badge bg-ulc-danger-bg px-2.5 py-0.5 text-[11px] font-semibold text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger">
              Đã đủ {maxSize}/{maxSize}
            </span>
          ) : null}
        </div>
      </div>

      {/* Nội dung danh sách chờ: phân quyền chặt theo NFR-SEC-04 */}
      {!waitlistInfo.canViewEntries ? (
        <div className="flex items-start gap-3 px-5 py-5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
            <Lock className="h-3.5 w-3.5" />
          </span>
          <div className="flex flex-col gap-1">
            <p className="text-[13px] font-semibold text-ulc-text dark:text-ulc-dark-text">
              Hiện có {waitlistInfo.count}/{maxSize} sinh viên đang chờ
            </p>
            <p className="text-xs leading-[17px] text-ulc-secondary dark:text-ulc-dark-secondary">
              {waitlistInfo.accessNotice ||
                'Chi tiết thứ tự hàng chờ chỉ hiển thị cho thành viên phòng hoặc sinh viên đang trong danh sách chờ.'}
            </p>
          </div>
        </div>
      ) : waitlistInfo.entries.length === 0 ? (
        <div className="px-5 py-6 text-center">
          <p className="text-[13px] font-semibold text-ulc-text dark:text-ulc-dark-text">
            Chưa có sinh viên chờ (0/{maxSize})
          </p>
          <p className="mt-1 text-xs leading-[17px] text-ulc-secondary dark:text-ulc-dark-secondary">
            Đăng ký ngay để nhận suất giữ chỗ 24 giờ khi có thành viên rời phòng.
          </p>
        </div>
      ) : (
        <ol className="divide-y divide-ulc-border dark:divide-ulc-dark-border">
          {waitlistInfo.entries.map((entry, index) => {
            const position = entry.waitlistPosition ?? index + 1
            const isMe = Boolean(currentUser && entry.userId === currentUser.id)
            const isHolding = entry.status === WAITLIST_STATUS.HOLDING
            const entryRemainingMs = entry.holdExpiresAt
              ? Math.max(0, new Date(entry.holdExpiresAt).getTime() - nowMs)
              : 0

            return (
              <li
                key={entry.id}
                className={[
                  'flex items-start justify-between gap-3 px-5 py-3.5 transition-colors',
                  isMe
                    ? 'bg-ulc-accent-soft/35 dark:bg-ulc-dark-accent-soft/25'
                    : '',
                ].join(' ')}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[13px] font-bold leading-[18px] text-ulc-text dark:text-ulc-dark-text">
                      #{position} {entry.fullName}
                    </span>
                    {isMe && (
                      <span className="rounded-ulc-badge bg-ulc-primary px-1.5 py-0.5 text-[10px] font-bold leading-3 text-white dark:bg-ulc-dark-accent dark:text-ulc-dark-bg">
                        Bạn
                      </span>
                    )}
                  </div>

                  {/* NFR-SEC-04: Tuyệt đối không hiển thị MSSV / studentId trong Waitlist */}
                  {isHolding ? (
                    <p className="mt-0.5 font-mono text-xs font-medium tabular-nums text-ulc-warning dark:text-ulc-dark-warning">
                      Giữ chỗ 24h · {formatCountdown(entryRemainingMs)}
                    </p>
                  ) : (
                    <p className="mt-0.5 text-xs leading-4 text-ulc-secondary dark:text-ulc-dark-secondary">
                      Đang chờ suất trống theo thứ tự ưu tiên
                    </p>
                  )}
                </div>

                <div className="shrink-0 pt-0.5">
                  {isHolding ? (
                    <span className="inline-flex items-center rounded-ulc-badge bg-ulc-warning-bg px-2.5 py-1 text-[11px] font-semibold leading-4 text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                      Đang giữ chỗ
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-ulc-badge bg-ulc-muted px-2.5 py-1 text-[11px] font-semibold leading-4 text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
                      Chờ slot
                    </span>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      )}

      {/* Thanh hành động duy nhất của Danh sách chờ (không lặp nút Xác nhận / Từ chối của banner 24h) */}
      <div className="flex flex-col gap-2.5 border-t border-ulc-border bg-ulc-muted/40 px-5 py-3.5 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/35">
        {!membership.isMember && !waitlistInfo.isUserInWaitlist && (
          <form onSubmit={handleWaitlistSubmit} className="flex flex-col gap-2.5">
            {forceWaitlistMode && !waitlistInfo.isFull && (
              <p className="rounded-ulc-sm border border-ulc-warning/35 bg-ulc-warning-bg px-3 py-2 text-xs font-medium leading-[17px] text-ulc-warning dark:border-ulc-dark-warning/35 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                Phòng vừa đủ sĩ số hoặc đang có suất giữ chỗ 24 giờ cho hàng
                chờ. Bạn có thể đăng ký vào Danh sách chờ ngay bên dưới.
              </p>
            )}

            {/* Bắt buộc nhập inviteCode khi đăng ký Waitlist vào phòng Private đã đầy */}
            {isAuthenticated && isPrivate && effectiveFullState && (
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="waitlist-invite-code"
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
                    id="waitlist-invite-code"
                    type="text"
                    value={waitlistInviteCode}
                    onChange={(event) =>
                      onWaitlistInviteCodeChange(event.target.value)
                    }
                    placeholder="Nhập mã mời để đăng ký danh sách chờ"
                    disabled={isWaitlistJoinDisabled}
                    className={[
                      'ulc-input py-2.5 pl-9 text-xs',
                      waitlistInviteError
                        ? '!border-ulc-danger !bg-ulc-danger-bg dark:!border-ulc-dark-danger dark:!bg-ulc-dark-danger-bg'
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  />
                </div>
                {waitlistInviteError && (
                  <p className="text-xs font-medium leading-4 text-ulc-danger dark:text-ulc-dark-danger">
                    {waitlistInviteError}
                  </p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={isWaitlistJoinDisabled}
              className="ulc-btn-primary w-full py-2.5 text-xs"
            >
              {busyAction === 'join-waitlist' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : !isAuthenticated ? (
                <LogIn className="h-3.5 w-3.5" />
              ) : (
                <UserPlus className="h-3.5 w-3.5" />
              )}
              <span>
                {waitlistInfo.isFull
                  ? `Danh sách chờ đã đủ (${maxSize}/${maxSize})`
                  : !isAuthenticated
                    ? 'Đăng nhập để đăng ký danh sách chờ'
                    : 'Đăng ký vào danh sách chờ'}
              </span>
            </button>
          </form>
        )}

        {waitlistInfo.isUserInWaitlist && !waitlistInfo.isUserHoldingSlot && (
          <button
            type="button"
            onClick={onLeaveWaitlist}
            disabled={Boolean(busyAction)}
            className={`${OUTLINE_DANGER_BTN_CLASS} w-full py-2.5`}
          >
            {busyAction === 'leave-waitlist' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <XCircle className="h-3.5 w-3.5" />
            )}
            <span>Hủy chờ</span>
          </button>
        )}

        {waitlistInfo.isUserHoldingSlot && (
          <div className="rounded-ulc-sm border border-ulc-warning/35 bg-ulc-warning-bg px-3 py-2 text-xs font-medium leading-[18px] text-ulc-warning dark:border-ulc-dark-warning/35 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
            Đến lượt bạn nhận suất giữ chỗ 24 giờ — hãy chọn{' '}
            <strong>Xác nhận vào phòng</strong> hoặc <strong>Từ chối</strong> ở
            thông báo phía trên.
          </div>
        )}

        {waitlistDisableReason && !waitlistInfo.isUserInWaitlist && (
          <p className="text-[11px] font-medium leading-4 text-ulc-danger dark:text-ulc-dark-danger">
            {waitlistDisableReason}
          </p>
        )}

        <p className="text-[11px] leading-4 text-ulc-secondary dark:text-ulc-dark-secondary">
          Tối đa {maxSize} sinh viên · Tự động giữ chỗ 24 giờ cho vị trí #1 khi
          có chỗ trống (OPEN-02).
        </p>
      </div>
    </section>
  )
}
