import { ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'

export default function VerifyOtpPage() {
  return (
    <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
            Xác thực OTP
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Nhập mã OTP 6 chữ số đã gửi về email trường của bạn
          </p>
        </div>
      </div>

      <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
        Khung trang <strong>/verify-otp</strong> đã sẵn sàng. Form xác thực &amp; gửi lại OTP (gọi{' '}
        <code className="rounded bg-slate-200 px-1.5 py-0.5 text-xs dark:bg-slate-700">
          POST /api/auth/verify-otp
        </code>{' '}
        và{' '}
        <code className="rounded bg-slate-200 px-1.5 py-0.5 text-xs dark:bg-slate-700">
          POST /api/auth/resend-otp
        </code>
        ) sẽ được tích hợp ở bước tiếp theo.
      </p>

      <div className="mt-6 flex items-center justify-between text-sm">
        <Link
          to="/register"
          className="font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
        >
          Quay lại Đăng ký
        </Link>
        <Link
          to="/login"
          className="text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
        >
          Về trang Đăng nhập
        </Link>
      </div>
    </section>
  )
}
