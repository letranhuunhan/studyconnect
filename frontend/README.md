# StudyConnect — Frontend

React 19 + Vite 8 + Tailwind CSS 3 + React Router 7. Màu, chữ và spacing theo Figma "ULC · Design System".

## Chạy thử

```bash
cd frontend
npm install
cp .env.example .env        # Windows: copy .env.example .env
npm run dev
```

Mở http://localhost:5173

### Không có Backend? Dùng chế độ giả lập

Trong `.env`, đặt:

```
VITE_USE_MOCK_API=true
```

Khi đó Đăng ký, OTP, Gửi lại mã và Đăng nhập đều không gọi Backend. **Mã OTP luôn là `123456`**, đăng nhập chỉ cần mật khẩu từ 8 ký tự.

### Nối Backend thật

1. Chạy Backend (cổng 8000, xem `backend/README.md`).
2. Trong `.env`: `VITE_API_BASE_URL=http://localhost:8000` và `VITE_USE_MOCK_API=false`.

## Biến môi trường

| Biến | Ý nghĩa |
|---|---|
| `VITE_API_BASE_URL` | Địa chỉ Backend, mặc định `http://localhost:8000` |
| `VITE_ALLOWED_EMAIL_DOMAINS` | Domain email trường được đăng ký, cách nhau bằng dấu phẩy |
| `VITE_USE_MOCK_API` | `true` = giả lập, OTP `123456` |

Không đặt `DATABASE_URL` hay bất kỳ mật khẩu nào ở frontend. File `.env` đã nằm trong `.gitignore`.

## Route

| Đường dẫn | Màn hình |
|---|---|
| `/login` | Đăng nhập bằng email (MSSV dùng được nếu đã đăng ký trên trình duyệt này) |
| `/register` | Đăng ký: họ tên, email trường, MSSV, khoa, mật khẩu |
| `/verify-otp` | Nhập OTP 6 số; giữ email qua F5 bằng `sessionStorage` |
| `/rooms` | Danh sách & bộ lọc phòng (T-06) |
| `/rooms/create` | Tạo phòng (T-06) |
| `/admin/rooms/approval` | Admin duyệt / từ chối phòng (T-10) |

## API Auth đang dùng (`src/services/authApi.js`)

| Endpoint | Body |
|---|---|
| `POST /api/auth/register` | `{ email, full_name, password }` |
| `POST /api/auth/verify-otp` | `{ email, otp }` |
| `POST /api/auth/resend-otp` | `{ email }` |
| `POST /api/auth/login` | `{ email, password }` → `{ access_token, user }` |

MSSV và Khoa (OPEN-10) đang lưu tạm ở trình duyệt, chờ Backend thêm vào `RegisterRequest`.

## Trước khi tạo PR

```bash
npm run lint
npm run build
```
