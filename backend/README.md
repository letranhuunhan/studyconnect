# StudyConnect Backend

## Setup

1. Use Python 3.11 or newer.
2. Create the PostgreSQL database and apply `backend/migrations/001_init_schema.sql` from the repository root.
3. From `backend/`, create a virtual environment and install dependencies with `pip install -r requirements.txt`.
4. Copy `.env.example` to `.env` and configure:
   - `DATABASE_URL` (cho Auth — có thể giữ `DB_OPTIONAL_ON_STARTUP=true` ở local nếu chỉ test các API TV-07).
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (cho Upload file TV-07).
5. Start the API + Socket.IO server with `uvicorn app.main:app --reload`.

The migration is idempotent and includes all current tables, enums, indexes, and default system configuration.

The local default `OTP_DELIVERY=console` writes the verification code to the backend terminal. For SMTP delivery, set `OTP_DELIVERY=smtp` and configure `SMTP_HOST`, `SMTP_FROM`, and any required SMTP credentials. `SMTP_SECURE=true` uses implicit TLS; otherwise the backend uses STARTTLS.

## Routes

### Auth (TV-03)
- `GET /health` — liveness check.
- `POST /api/auth/register` — JSON body: `{ "email", "full_name", "password" }`. Creates a pending account and sends an email verification code.
- `POST /api/auth/verify-otp` — JSON body: `{ "email", "otp" }`. Verifies the code and activates the account.
- `POST /api/auth/resend-otp` — JSON body: `{ "email" }`. Invalidates old codes and sends a new one, with a per-hour limit and cooldown.

Email domains are loaded from the `allowed_email_domains` row in `system_configs`. If that setting is missing or empty, the backend uses `ALLOWED_EMAIL_DOMAINS_FALLBACK` from `.env.example` and logs a warning. A database connection/query failure is not hidden by this fallback. OTP lifetime, failed-attempt limit, resend frequency, resend cooldown, and bcrypt work factor are configured with `OTP_TTL_MINUTES`, `OTP_MAX_ATTEMPTS`, `OTP_RESEND_MAX_PER_HOUR`, `OTP_RESEND_COOLDOWN_SECONDS`, and `BCRYPT_ROUNDS`.

If registration is retried for an email already in `Pending Verification`, the API responds with `409 EMAIL_VERIFICATION_PENDING`; use `/api/auth/resend-otp` to issue another code. The hourly send cap includes the initial registration OTP.

### Storage, Realtime Chat & Student Profile (TV-07)
- `POST /api/upload` — `multipart/form-data` với field `file` (chỉ nhận ảnh `jpg/jpeg/png/webp` hoặc tài liệu `pdf/docx`, tối đa 5MB, kiểm tra magic bytes và đổi tên ngẫu nhiên bằng UUID, đẩy lên Cloudinary).
- `GET /api/students/profile/{id}` — Xem hồ sơ sinh viên (lưu tạm in-memory + `app/data/students.json`).
- `PUT /api/students/profile/{id}` — Cập nhật hồ sơ sinh viên (`fullName`, `studentCode`, `major`, `academicYear`, `bio`, `avatarUrl`, `skills`).
- `Socket.IO` (cùng cổng server tại `/socket.io`) — hỗ trợ các sự kiện: `join_room`, `send_message`, `receive_message`, `typing`, `leave_room`.
