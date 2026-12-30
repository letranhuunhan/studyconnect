import { Loader2, LogOut, X } from 'lucide-react'
import { useEffect, useState } from 'react'

export default function LeaveRoomModal({
  isOpen,
  room,
  currentUser,
  membership,
  waitlistCount,
  isLeaving,
  onClose,
  onConfirm,
}) {
  const [successorId, setSuccessorId] = useState('')

  useEffect(() => {
    if (!isOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isLeaving) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, isLeaving, onClose])

  if (!isOpen) return null

  const isLeader = membership?.groupRole === 'Leader'
  const isLastMember = Number(room.currentMembers) <= 1
  const candidates = (Array.isArray(room.members) ? room.members : []).filter(
    (m) => m?.id && String(m.id) !== String(currentUser?.id || ''),
  )

  let extraNotice =
    'Bạn có thể tham gia lại phòng bất kỳ lúc nào khi phòng còn chỗ trống.'
  if (isLeader && isLastMember) {
    extraNotice =
      'Bạn là thành viên cuối cùng của phòng. Khi rời đi, phòng sẽ tự động chuyển sang trạng thái Lưu trữ (Archived).'
  } else if (isLeader) {
    extraNotice =
      'Bạn có thể chỉ định người kế nhiệm bên dưới, hoặc bỏ trống để hệ thống tự chuyển cho Phó nhóm / thành viên lâu năm nhất (BR-10).'
  } else if (waitlistCount > 0) {
    extraNotice =
      'Suất trống sẽ được tự động giữ chỗ 24 giờ cho sinh viên vị trí #1 trong danh sách chờ (OPEN-02).'
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="leave-room-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(17,29,53,0.45)] p-4 backdrop-blur-[1px] dark:bg-[rgba(5,9,18,0.72)]"
      onClick={() => {
        if (!isLeaving) onClose()
      }}
    >
      <div
        className="w-full max-w-[440px] rounded-ulc-md border border-ulc-border bg-ulc-surface p-6 shadow-2xl dark:border-ulc-dark-border dark:bg-ulc-dark-surface"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2
            id="leave-room-modal-title"
            className="text-lg font-bold leading-6 text-ulc-text dark:text-ulc-dark-text"
          >
            Rời phòng học
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isLeaving}
            aria-label="Đóng hộp thoại rời phòng"
            className="rounded-ulc-sm p-1 text-ulc-secondary transition-colors hover:bg-ulc-muted hover:text-ulc-text disabled:cursor-not-allowed disabled:opacity-60 dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted dark:hover:text-ulc-dark-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-sm leading-[21px] text-ulc-secondary dark:text-ulc-dark-secondary">
          Bạn có chắc chắn muốn rời khỏi phòng{' '}
          <strong className="font-semibold text-ulc-text dark:text-ulc-dark-text">
            {room.name}
          </strong>
          ? {extraNotice}
        </p>

        {/* [FR-MEMBER-03, BR-10, AC-07] Cho phép Trưởng nhóm chọn người kế nhiệm trước khi rời phòng */}
        {isLeader && !isLastMember && candidates.length > 0 && (
          <div className="mt-4 flex flex-col gap-1.5">
            <label
              htmlFor="leave-successor-select"
              className="text-xs font-semibold text-ulc-text dark:text-ulc-dark-text"
            >
              Chỉ định Trưởng nhóm kế nhiệm (tùy chọn)
            </label>
            <select
              id="leave-successor-select"
              value={successorId}
              onChange={(event) => setSuccessorId(event.target.value)}
              disabled={isLeaving}
              className="ulc-select py-2 text-xs"
            >
              <option value="">
                Tự động theo quy tắc BR-10 (Phó nhóm → lâu năm nhất)
              </option>
              {candidates.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.fullName} ({member.role})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isLeaving}
            className="ulc-btn-secondary py-2.5 text-xs"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={() => onConfirm(successorId || null)}
            disabled={isLeaving}
            className="inline-flex items-center justify-center gap-1.5 rounded-ulc-control bg-ulc-danger-solid px-4 py-2.5 text-xs font-semibold leading-4 text-white transition-colors hover:bg-ulc-danger focus:outline-none focus:ring-2 focus:ring-ulc-danger/35 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLeaving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <LogOut className="h-3.5 w-3.5" />
            )}
            <span>Xác nhận rời phòng</span>
          </button>
        </div>
      </div>
    </div>
  )
}
