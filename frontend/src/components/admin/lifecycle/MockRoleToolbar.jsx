import { Info, RotateCcw } from 'lucide-react'
import {
  MOCK_ROLE_OPTIONS,
  MUTED_TEXT_CLASS,
  SMALL_OUTLINE_BUTTON_CLASS,
  STRONG_TEXT_CLASS,
} from './lifecycleUtils'

/**
 * Thanh giả lập vai trò và đặt lại dữ liệu mẫu cho T-36.
 * CHỈ được render khi cờ VITE_USE_MOCK_API === 'true'.
 */
export default function MockRoleToolbar({
  mockRoleOverride,
  onRoleChange,
  onResetMockData,
}) {
  return (
    <section
      aria-label="Thanh giả lập kiểm thử chế độ Mock"
      className="ulc-card flex flex-col gap-3 border-dashed border-ulc-primary/40 bg-ulc-muted p-4 dark:border-ulc-dark-accent/40 dark:bg-ulc-dark-muted"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-accent-soft px-2.5 py-1 text-xs font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
            <Info className="h-3.5 w-3.5" />
            Chế độ Mock (VITE_USE_MOCK_API=true)
          </span>
          <span className={`text-xs ${MUTED_TEXT_CLASS}`}>
            Dữ liệu vòng đời phòng đang chạy giả lập trên localStorage
          </span>
        </div>
        <button
          type="button"
          onClick={onResetMockData}
          className={SMALL_OUTLINE_BUTTON_CLASS}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Đặt lại dữ liệu mẫu
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className={`text-xs font-semibold ${STRONG_TEXT_CLASS}`}>
          Giả lập vai trò:
        </span>
        <div
          role="group"
          aria-label="Chọn vai trò giả lập"
          className="flex flex-wrap gap-1.5"
        >
          {MOCK_ROLE_OPTIONS.map((option) => {
            const isSelected = mockRoleOverride === option.value
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onRoleChange(option.value)}
                className={[
                  'rounded-ulc-sm px-2.5 py-1.5 text-xs font-semibold transition-colors',
                  isSelected
                    ? 'bg-ulc-primary text-white dark:bg-ulc-dark-accent dark:text-ulc-dark-bg'
                    : 'border border-ulc-border bg-ulc-surface text-ulc-text hover:bg-ulc-accent-soft dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-text dark:hover:bg-ulc-dark-accent-soft',
                ].join(' ')}
              >
                {option.label}
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}
