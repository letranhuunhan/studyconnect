// [T-04] Hằng số và hàm dùng chung cho các màn Auth

export const AUTH_PRIMARY_BUTTON =
  'inline-flex w-full items-center justify-center gap-2 rounded-ulc-control border border-transparent bg-ulc-primary px-[18px] py-3 text-sm font-semibold leading-[19px] text-white transition-colors hover:bg-ulc-primary-hover focus:outline-none focus:ring-2 focus:ring-ulc-primary/40 disabled:cursor-not-allowed disabled:border-ulc-border disabled:bg-ulc-muted disabled:font-medium disabled:text-ulc-secondary dark:focus:ring-ulc-dark-accent/40 dark:disabled:border-ulc-dark-border dark:disabled:bg-ulc-dark-muted dark:disabled:text-ulc-dark-secondary'

export const AUTH_LINK =
  'inline-flex items-center gap-1 text-sm font-semibold text-ulc-primary hover:underline focus:outline-none focus-visible:underline disabled:cursor-not-allowed disabled:text-ulc-secondary disabled:no-underline dark:text-ulc-dark-accent dark:disabled:text-ulc-dark-secondary'

export function formatCountdown(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(safe / 60)
  const seconds = safe % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}
