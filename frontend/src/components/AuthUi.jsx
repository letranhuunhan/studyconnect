import { useTheme } from '../context/ThemeContext'

// [T-04] Thành phần dùng chung cho các màn Auth theo Figma (A01–A10)

const MUTED_TEXT = 'text-ulc-secondary dark:text-ulc-dark-secondary'

export function AuthHeader({ eyebrow, title, description }) {
  return (
    <header>
      {eyebrow && (
        <p className="text-xs font-semibold uppercase tracking-wide text-ulc-primary dark:text-ulc-dark-accent">{eyebrow}</p>
      )}
      <h1 className="mt-4 break-words text-3xl font-bold sm:text-[40px] lg:text-[46px] leading-[1.15] tracking-tight text-ulc-text dark:text-ulc-dark-text">{title}</h1>
      {description && <p className={`mt-4 text-base leading-6 ${MUTED_TEXT}`}>{description}</p>}
    </header>
  )
}

export function AuthField({ id, label, required = false, error, helper, className = '', ...inputProps }) {
  const describedBy = error ? `${id}-error` : helper ? `${id}-helper` : undefined
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <label htmlFor={id} className="text-sm font-semibold text-ulc-text dark:text-ulc-dark-text">
        {label}
        {required ? ' *' : ''}
      </label>
      <input
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        className={`ulc-input ${
          error
            ? 'border-ulc-danger-solid bg-ulc-danger-bg text-ulc-danger focus:border-ulc-danger-solid focus:ring-ulc-danger-solid/20 dark:border-ulc-dark-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger'
            : ''
        }`}
        {...inputProps}
      />
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-[13px] leading-5 text-ulc-danger dark:text-ulc-dark-danger">
          {error}
        </p>
      ) : helper ? (
        <p id={`${id}-helper`} className={`text-[13px] leading-5 ${MUTED_TEXT}`}>
          {helper}
        </p>
      ) : null}
    </div>
  )
}

const ALERT_TONES = {
  danger:
    'border-[#F6C9D2] bg-ulc-danger-bg text-ulc-danger dark:border-ulc-dark-danger/30 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger',
  success:
    'border-[#BFE6D3] bg-ulc-success-bg text-ulc-success dark:border-ulc-dark-success/30 dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success',
  info: 'border-transparent bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent',
}

export function AuthAlert({ tone = 'danger', title, children }) {
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={`rounded-ulc-control border px-3.5 py-3 ${ALERT_TONES[tone]}`}>
      {title && <p className="text-sm font-semibold">{title}</p>}
      {children && (
        <div className={`text-[13px] leading-5 ${title ? 'mt-1' : ''} text-ulc-text dark:text-ulc-dark-text`}>{children}</div>
      )}
    </div>
  )
}

export function AuthNote({ children }) {
  return (
    <p className={`rounded-ulc-control bg-ulc-muted px-3.5 py-3 text-[13px] leading-5 dark:bg-ulc-dark-muted ${MUTED_TEXT}`}>
      {children}
    </p>
  )
}

const BADGE_TONES = {
  warning: 'bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning',
  danger: 'bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger',
}

export function AuthBadge({ tone = 'warning', children }) {
  return (
    <span className={`inline-flex rounded-ulc-badge px-3 py-1.5 text-xs font-semibold ${BADGE_TONES[tone]}`}>{children}</span>
  )
}

export function ThemeSegment() {
  const { theme, setTheme } = useTheme()
  const options = [
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ]
  return (
    <div
      role="radiogroup"
      aria-label="Giao diện"
      className="inline-flex gap-1 rounded-ulc-control border border-ulc-border bg-ulc-muted p-1 dark:border-ulc-dark-border dark:bg-ulc-dark-muted"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={theme === option.value}
          onClick={() => setTheme(option.value)}
          className={`rounded-[7px] px-2.5 py-1.5 text-xs font-semibold transition-colors ${
            theme === option.value
              ? 'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
              : `${MUTED_TEXT} hover:text-ulc-text dark:hover:text-ulc-dark-text`
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
