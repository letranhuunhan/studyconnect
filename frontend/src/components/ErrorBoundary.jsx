import { Component } from 'react'
import { AlertTriangle, Home, RefreshCw } from 'lucide-react'

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, errorMessage: '' }
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'Đã xảy ra lỗi hiển thị ngoài ý muốn.',
    }
  }

  componentDidCatch(error, info) {
    console.error('[ErrorBoundary] Caught render error:', error, info)
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' })
    }
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children
    }

    return (
      <div className="flex min-h-screen w-full items-center justify-center p-6">
        <div className="ulc-card flex w-full max-w-md flex-col items-center gap-4 p-7 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </span>

          <div className="flex flex-col gap-1">
            <h1 className="text-lg font-bold text-ulc-text dark:text-ulc-dark-text">
              Trang gặp sự cố hiển thị
            </h1>
            <p className="text-xs leading-5 text-ulc-secondary dark:text-ulc-dark-secondary">
              Hệ thống đã tự động chặn lỗi để tránh treo trang. Bạn có thể tải
              lại hoặc quay về trang chủ.
            </p>
          </div>

          {this.state.errorMessage && (
            <pre className="max-h-28 w-full overflow-auto rounded-ulc-sm border border-ulc-border bg-ulc-muted/70 px-3 py-2 text-left text-[11px] text-ulc-danger dark:border-ulc-dark-border dark:bg-ulc-dark-muted/70 dark:text-ulc-dark-danger">
              {this.state.errorMessage}
            </pre>
          )}

          <div className="flex w-full items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="ulc-btn-primary flex-1 justify-center py-2 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tải lại trang</span>
            </button>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' })
                window.location.href = '/rooms'
              }}
              className="ulc-btn-secondary flex-1 justify-center py-2 text-xs"
            >
              <Home className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Về trang chủ</span>
            </button>
          </div>
        </div>
      </div>
    )
  }
}
