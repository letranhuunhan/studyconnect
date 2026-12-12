# Frontend Nhóm 3 — Task T-04

Nền frontend (React + Vite), Router, Dark Mode và 3 màn hình Đăng ký, OTP, Đăng nhập.
Màu, chữ và spacing lấy từ Figma "ULC · Design System / Sprint 1".

## Chạy thử

```bash
npm install
cp .env.example .env     # Windows: copy .env.example .env
npm run dev
```

Mở http://localhost:5173

Khi `VITE_API_URL` để trống, app chạy ở chế độ giả lập: mã OTP luôn là **123456**, mật khẩu chỉ cần từ 8 ký tự trở lên.

## Nối với backend (T-03)

1. Điền `VITE_API_URL=http://localhost:8000` (hoặc địa chỉ backend) vào `.env`.
2. Đổi đường dẫn endpoint trong `src/api/auth.js` cho khớp Swagger của nhóm:
   `/api/auth/register`, `/api/auth/verify-otp`, `/api/auth/resend-otp` (đã khớp backend). `/api/auth/login` backend chưa có.
3. KHÔNG đặt `DATABASE_URL` ở frontend.

## Cấu trúc

```
src/
  main.jsx                  # khởi động app, bọc Router + Theme
  App.jsx                   # khai báo các route
  styles.css                # biến màu Light/Dark theo Figma
  context/ThemeContext.jsx  # lưu chế độ sáng/tối vào localStorage
  components/Layout.jsx     # thanh trên cùng
  components/ThemeSwitcher.jsx
  api/auth.js               # gọi API (có chế độ giả lập)
  pages/Register.jsx  VerifyOtp.jsx  Login.jsx  Home.jsx
```

## Route

| Đường dẫn | Màn hình |
|---|---|
| /dang-ky | Đăng ký (họ tên, email trường, MSSV, khoa, mật khẩu) |
| /xac-thuc-otp | Nhập OTP 6 số, gửi lại sau 60s |
| /dang-nhap | Đăng nhập |
| /trang-chu | Trang tạm sau khi đăng nhập |
