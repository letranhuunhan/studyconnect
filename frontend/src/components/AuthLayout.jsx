import { useRef } from 'react'
import { Outlet } from 'react-router-dom'
import campusBg from '../assets/hcmus-campus.jpg'
import hcmusLogo from '../assets/hcmus-logo-transparent.png'
import hcmusLogoWhite from '../assets/hcmus-logo-white.png'

// Khung Liquid Glass đồng bộ cho các màn Auth (Đăng ký, Xác thực OTP, Quên mật khẩu)

function BrandLogo() {
  return (
    <div className="mb-5 flex flex-col items-center justify-center gap-1.5">
      <img
        src={hcmusLogo}
        alt="Logo Trường ĐH Khoa học Tự nhiên"
        className="h-24 w-28 shrink-0 object-contain drop-shadow-[0_0_10px_rgba(255,255,255,0.88)] dark:hidden"
      />
      <img
        src={hcmusLogoWhite}
        alt="Logo Trường ĐH Khoa học Tự nhiên"
        className="hidden h-24 w-28 shrink-0 object-contain drop-shadow-[0_2px_12px_rgba(0,0,0,0.45)] dark:block"
      />
    </div>
  )
}

export default function AuthLayout() {
  const cardRef = useRef(null)

  function handleMouseMove(e) {
    const el = cardRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * 100
    const y = ((e.clientY - rect.top) / rect.height) * 100
    el.style.setProperty('--mouse-x', `${x.toFixed(1)}%`)
    el.style.setProperty('--mouse-y', `${y.toFixed(1)}%`)
  }

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-x-hidden px-4 py-8">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: `url(${campusBg})` }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-gradient-to-b from-white/18 to-slate-900/22 transition-colors duration-200 dark:from-[#060b16]/48 dark:to-[#050914]/65"
      />

      <main
        ref={cardRef}
        onMouseMove={handleMouseMove}
        className="ulc-card relative z-10 w-full max-w-[500px] !rounded-[28px] p-7 sm:p-9"
      >
        <BrandLogo />
        <Outlet />
      </main>
    </div>
  )
}
