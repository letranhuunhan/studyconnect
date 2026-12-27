import {
  CheckCircle2,
  Clock,
  Globe,
  KeyRound,
  Lock,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { ROOM_PRIVACY } from '../../services/roomApi'
import { formatDateTime } from './roomUtils'

export default function RoomHeaderCard({
  room,
  isPendingApproval,
  isFullState,
}) {
  const isPrivate = room.privacy === ROOM_PRIVACY.PRIVATE
  const capacityPercent = Math.min(
    100,
    Math.round((room.currentMembers / Math.max(1, room.maxMembers)) * 100),
  )

  return (
    <section className="ulc-card overflow-hidden">
      {/* Header card + badges */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-ulc-border px-5 py-4 dark:border-ulc-dark-border">
        <h2 className="text-base font-bold leading-[22px] text-ulc-text dark:text-ulc-dark-text xl:text-lg xl:leading-7">
          Thông tin phòng học
        </h2>

        <div className="flex flex-wrap items-center gap-1.5">
          {isPendingApproval ? (
            <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-warning-bg px-2.5 py-1 text-xs font-semibold leading-4 text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
              <Clock className="h-3 w-3" />
              <span>Chờ phê duyệt</span>
            </span>
          ) : isFullState ? (
            <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-danger-bg px-2.5 py-1 text-xs font-semibold leading-4 text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger">
              <Users className="h-3 w-3" />
              <span>Đã đầy</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-success-bg px-2.5 py-1 text-xs font-semibold leading-4 text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success">
              <CheckCircle2 className="h-3 w-3" />
              <span>Đang hoạt động · Còn {room.openUnreservedSlots} chỗ</span>
            </span>
          )}

          <span
            className={
              isPrivate
                ? 'inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-warning-bg px-2.5 py-1 text-xs font-semibold leading-4 text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning'
                : 'inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-accent-soft px-2.5 py-1 text-xs font-semibold leading-4 text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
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

          {room.requireApproval && (
            <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-muted px-2.5 py-1 text-xs font-semibold leading-4 text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
              <ShieldCheck className="h-3 w-3 text-ulc-primary dark:text-ulc-dark-accent" />
              <span>Cần duyệt</span>
            </span>
          )}

          {isPrivate && room.hasJoinCode && (
            <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-muted px-2.5 py-1 text-xs font-semibold leading-4 text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
              <KeyRound className="h-3 w-3 text-ulc-primary dark:text-ulc-dark-accent" />
              <span>Yêu cầu mã mời</span>
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-4 p-5">
        {/* Mô tả & Mục tiêu học tập */}
        <div className="flex flex-col gap-1.5 rounded-ulc-md bg-ulc-muted/70 px-4 py-3.5 dark:bg-ulc-dark-muted/70">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ulc-secondary dark:text-ulc-dark-secondary">
            Mục tiêu học tập
          </span>
          <p className="text-sm leading-[21px] text-ulc-text dark:text-ulc-dark-text">
            {room.description || room.purpose || 'Chưa có mô tả chi tiết.'}
          </p>
        </div>

        {/* Thông số phòng gọn gàng 4 cột trên desktop */}
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-ulc-sm border border-ulc-border/80 bg-ulc-surface px-3 py-2.5 dark:border-ulc-dark-border dark:bg-ulc-dark-bg/40">
            <dt className="text-[11px] font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
              Môn học
            </dt>
            <dd className="mt-0.5 text-[13px] font-semibold leading-[18px] text-ulc-text dark:text-ulc-dark-text">
              {room.subject || '—'}
            </dd>
          </div>

          <div className="rounded-ulc-sm border border-ulc-border/80 bg-ulc-surface px-3 py-2.5 dark:border-ulc-dark-border dark:bg-ulc-dark-bg/40">
            <dt className="text-[11px] font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
              Khoa / Ngành
            </dt>
            <dd className="mt-0.5 text-[13px] font-semibold leading-[18px] text-ulc-text dark:text-ulc-dark-text">
              {room.faculty} · {room.major}
            </dd>
          </div>

          <div className="rounded-ulc-sm border border-ulc-border/80 bg-ulc-surface px-3 py-2.5 dark:border-ulc-dark-border dark:bg-ulc-dark-bg/40">
            <dt className="text-[11px] font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
              {room.leaderName ? 'Trưởng nhóm' : 'Hình thức nhóm'}
            </dt>
            <dd className="mt-0.5 text-[13px] font-semibold leading-[18px] text-ulc-text dark:text-ulc-dark-text">
              {room.leaderName || room.groupType || 'Học nhóm'}
            </dd>
          </div>

          <div className="rounded-ulc-sm border border-ulc-border/80 bg-ulc-surface px-3 py-2.5 dark:border-ulc-dark-border dark:bg-ulc-dark-bg/40">
            <dt className="text-[11px] font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
              Ngày thành lập
            </dt>
            <dd className="mt-0.5 text-[13px] font-semibold leading-[18px] text-ulc-text dark:text-ulc-dark-text">
              {formatDateTime(room.createdAt)}
            </dd>
          </div>
        </dl>

        {/* Thanh tiến độ sĩ số */}
        <div className="flex flex-col gap-2 border-t border-ulc-border pt-3.5 dark:border-ulc-dark-border">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-ulc-secondary dark:text-ulc-dark-secondary">
              Sĩ số phòng học
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-ulc-text dark:text-ulc-dark-text">
                {room.currentMembers} / {room.maxMembers} thành viên
              </span>
              {room.holdingSlotsCount > 0 && (
                <span className="rounded-ulc-badge bg-ulc-warning-bg px-2 py-0.5 text-[11px] font-semibold text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                  +{room.holdingSlotsCount} giữ chỗ 24h
                </span>
              )}
            </div>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-ulc-muted dark:bg-ulc-dark-muted">
            <div
              className={[
                'h-full rounded-full transition-all duration-300',
                isFullState
                  ? 'bg-ulc-danger dark:bg-ulc-dark-danger'
                  : 'bg-ulc-primary dark:bg-ulc-dark-accent',
              ].join(' ')}
              style={{ width: `${capacityPercent}%` }}
            />
          </div>
        </div>
      </div>
    </section>
  )
}
