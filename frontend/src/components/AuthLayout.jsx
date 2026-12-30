import { Outlet } from 'react-router-dom'
import hcmusLogo from '../assets/hcmus-logo.png'

// [T-04] Khung chia đôi cho các màn Auth (Figma NMCNTTLT_TO3 · Page 2 · A01–A10)
// Trái 624/1440: panel thương hiệu xanh đậm; phải: form căn giữa, rộng tối đa 440px (Đăng nhập 400px).
// Mobile: ẩn panel trái, chỉ giữ logo phía trên form.

function BrandLogo({ inverted = false }) {
  return (
    <div className="flex items-center gap-2.5">
      <span
        className={`flex h-9 w-10 shrink-0 items-center justify-center overflow-hidden rounded-ulc-logo ${
          inverted ? 'bg-white p-0.5 shadow-sm' : ''
        }`}
      >
        <img
          src={hcmusLogo}
          alt="Logo Trường ĐH Khoa học Tự nhiên"
          className="h-full w-full object-contain"
        />
      </span>
      <span className="flex flex-col leading-tight">
        <span
          className={`text-[15px] font-bold leading-[21px] ${
            inverted ? 'text-white' : 'text-ulc-text dark:text-ulc-dark-text'
          }`}
        >
          studyconnect
        </span>
        <span
          className={`text-xs font-medium leading-[17px] ${
            inverted
              ? 'text-white/80'
              : 'text-ulc-secondary dark:text-ulc-dark-secondary'
          }`}
        >
          Cộng đồng học tập
        </span>
      </span>
    </div>
  )
}

export default function AuthLayout() {
  return (
    <div className="flex min-h-screen w-full bg-ulc-bg dark:bg-ulc-dark-bg">
      <aside className="relative hidden w-[43.33%] shrink-0 flex-col justify-between bg-ulc-primary px-14 py-14 text-white dark:bg-ulc-primary-dark lg:flex">
        <BrandLogo inverted />

        <div className="max-w-[520px]">
          <p className="text-xs font-semibold uppercase tracking-wide text-white/85">Cộng đồng học tập nội bộ</p>
          <p className="mt-6 text-[44px] font-bold leading-[1.1] tracking-tight xl:text-[52px] min-[1400px]:text-[64px]">
            Học cùng nhau.
            <br />
            Tiến xa hơn.
          </p>
          <p className="mt-6 max-w-[420px] text-sm leading-6 text-white/80">
            Tìm bạn cùng môn, chia sẻ tài liệu và sắp xếp buổi học nhóm trong một không gian dành cho sinh viên HCMUS.
          </p>
        </div>

        <p className="text-[11px] font-semibold uppercase leading-5 tracking-wide text-white/85">
          Trường Đại học Khoa học Tự nhiên,
          <br />
          Đại học Quốc gia Thành phố Hồ Chí Minh
        </p>
      </aside>

      <main className="flex min-h-screen flex-1 flex-col px-6 py-10 sm:px-10">
        <div className="lg:hidden">
          <BrandLogo />
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[440px]">
            <Outlet />
          </div>
        </div>
      </main>
    </div>
  )
}
