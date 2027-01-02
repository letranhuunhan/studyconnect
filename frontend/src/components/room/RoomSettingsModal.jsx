import { Loader2, Save, Settings, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ROOM_PRIVACY } from '../../services/roomApi'

/*
 * [FR-GROUP-06, FR-JOIN-05] Hộp thoại Trưởng nhóm chỉnh sửa thông tin phòng
 * và bật/tắt chế độ duyệt thành viên (PATCH /api/study-groups/{group_id}).
 */
export default function RoomSettingsModal({
  isOpen,
  room,
  isSaving,
  errorMessage,
  onClose,
  onSave,
}) {
  const [description, setDescription] = useState(room?.description || '')
  const [purpose, setPurpose] = useState(room?.purpose || '')
  const [requireApproval, setRequireApproval] = useState(
    Boolean(room?.requireApproval),
  )
  const [inviteCode, setInviteCode] = useState('')
  const [expiresAt, setExpiresAt] = useState(
    room?.expiresAt ? String(room.expiresAt).slice(0, 10) : '',
  )

  useEffect(() => {
    if (!isOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isSaving) onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, isSaving, onClose])

  if (!isOpen || !room) return null

  const isPrivate = room.privacy === ROOM_PRIVACY.PRIVATE

  function handleSubmit(event) {
    event.preventDefault()
    const payload = {
      description: description.trim(),
      purpose: purpose.trim(),
      requireApproval,
    }
    if (isPrivate && inviteCode.trim()) {
      payload.inviteCode = inviteCode.trim()
    }
    if (expiresAt) {
      payload.expiresAt = new Date(`${expiresAt}T23:59:59Z`).toISOString()
    }
    onSave(payload)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="room-settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(17,29,53,0.45)] p-4 backdrop-blur-[1px] dark:bg-[rgba(5,9,18,0.72)]"
      onClick={() => {
        if (!isSaving) onClose()
      }}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-ulc-card border border-ulc-border bg-ulc-surface p-6 shadow-2xl dark:border-ulc-dark-border dark:bg-ulc-dark-surface"
      >
        <div className="flex items-start justify-between gap-3 border-b border-ulc-border pb-3 dark:border-ulc-dark-border">
          <div className="flex items-center gap-2">
            <Settings className="h-5 w-5 text-ulc-primary dark:text-ulc-dark-accent" />
            <h2
              id="room-settings-modal-title"
              className="text-lg font-bold text-ulc-text dark:text-ulc-dark-text"
            >
              Cài đặt phòng học
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Đóng cài đặt phòng"
            className="rounded-ulc-sm p-1 text-ulc-secondary hover:bg-ulc-muted hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted dark:hover:text-ulc-dark-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-3.5 text-xs">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="settings-purpose"
              className="font-semibold text-ulc-text dark:text-ulc-dark-text"
            >
              Mục tiêu học tập
            </label>
            <input
              id="settings-purpose"
              type="text"
              maxLength={300}
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              disabled={isSaving}
              placeholder="VD: Ôn thi cuối kỳ và giải bài tập nhóm hàng tuần"
              className="ulc-input py-2.5 text-xs"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="settings-description"
              className="font-semibold text-ulc-text dark:text-ulc-dark-text"
            >
              Mô tả phòng học
            </label>
            <textarea
              id="settings-description"
              rows={3}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isSaving}
              placeholder="Mô tả nội dung học tập, lịch dự kiến hoặc nội quy nhóm..."
              className="ulc-input resize-none py-2.5 text-xs"
            />
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-ulc-md border border-ulc-border bg-ulc-muted/60 p-3 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/60">
            <input
              type="checkbox"
              checked={requireApproval}
              onChange={(e) => setRequireApproval(e.target.checked)}
              disabled={isSaving}
              className="mt-0.5 h-4 w-4 rounded accent-ulc-primary"
            />
            <span className="flex flex-col gap-0.5">
              <span className="font-semibold text-ulc-text dark:text-ulc-dark-text">
                Bật chế độ duyệt thành viên mới (FR-JOIN-05)
              </span>
              <span className="text-[11px] leading-4 text-ulc-secondary dark:text-ulc-dark-secondary">
                Khi bật, Trưởng/Phó nhóm cần duyệt yêu cầu trước khi sinh viên vào
                phòng. Khi tắt, hệ thống tự động duyệt có điều kiện (OPEN-04).
              </span>
            </span>
          </label>

          {isPrivate && (
            <div className="flex flex-col gap-1">
              <label
                htmlFor="settings-invite-code"
                className="font-semibold text-ulc-text dark:text-ulc-dark-text"
              >
                Đặt lại mật khẩu phòng riêng tư (để trống nếu giữ nguyên)
              </label>
              <input
                id="settings-invite-code"
                type="text"
                maxLength={64}
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                disabled={isSaving}
                placeholder="Nhập mật khẩu mới (4–64 ký tự)..."
                className="ulc-input py-2.5 text-xs"
              />
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label
              htmlFor="settings-expires-at"
              className="font-semibold text-ulc-text dark:text-ulc-dark-text"
            >
              Ngày kết thúc dự kiến (tùy chọn)
            </label>
            <input
              id="settings-expires-at"
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              disabled={isSaving}
              className="ulc-input py-2 text-xs"
            />
          </div>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="rounded-ulc-md border border-ulc-danger/40 bg-ulc-danger-bg px-3 py-2 text-xs font-medium text-ulc-danger dark:border-ulc-dark-danger/40 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger"
          >
            {errorMessage}
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-ulc-border pt-3 dark:border-ulc-dark-border">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="ulc-btn-secondary px-4 py-2 text-xs"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="ulc-btn-primary px-4 py-2 text-xs"
          >
            {isSaving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            <span>Lưu cài đặt</span>
          </button>
        </div>
      </form>
    </div>
  )
}
