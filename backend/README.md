# StudyConnect Backend

## Setup

1. Use Python 3.11, 3.12, or 3.13 (standard Windows/macOS/Linux Python build).
2. Create the PostgreSQL database and apply `backend/migrations/001_init_schema.sql`, `backend/migrations/002_seed_departments.sql`, and `backend/migrations/003_add_otp_lockout.sql` from the repository root.
3. From `backend/`, create a virtual environment and install pinned dependencies with `pip install -r requirements.lock` (or `pip install -r requirements.txt`).
4. Copy `.env.example` to `.env` and configure:
   - `DATABASE_URL` (cho Auth & Hồ sơ sinh viên — có thể đặt `DB_OPTIONAL_ON_STARTUP=true` khi dev local nếu chỉ test Storage/Chat trước).
   - `CORS_ORIGIN` (danh sách origin frontend cách nhau bởi dấu phẩy; không dùng `*` ở production).
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (cho Upload file TV-07).
5. Start the API + Socket.IO server with `uvicorn app.main:app --reload`.
6. Run TV-07 test suite with `python -m unittest tests/test_tv07_smoke.py`.

The local default `OTP_DELIVERY=console` writes the verification code to the backend terminal. For SMTP delivery, set `OTP_DELIVERY=smtp` and configure `SMTP_HOST`, `SMTP_FROM`, and any required SMTP credentials. `SMTP_SECURE=true` uses implicit TLS; otherwise the backend uses STARTTLS.

## Routes

### Auth (TV-03)
- `GET /health` — liveness check.
- `POST /api/auth/register` — JSON body: `{ "email", "full_name", "password" }`. Creates a pending account and sends an email verification code.
- `POST /api/auth/verify-otp` — JSON body: `{ "email", "otp" }`. Verifies the code and activates the account.
- `POST /api/auth/resend-otp` — JSON body: `{ "email" }`. Invalidates old codes and sends a new one, with a per-hour limit and cooldown.
- `POST /api/auth/login` — JSON body: `{ "email", "password" }`. Verifies credentials & `Active` status, returns `access_token`, `token_type`, and basic user info.
- `POST /api/auth/logout` — Stateless JWT logout acknowledgement (`200 OK`). **Lưu ý cho FE**: JWT mặc định có thời hạn ngắn (`JWT_EXPIRE_MINUTES=60`); ngay khi gọi `/api/auth/logout`, FE bắt buộc phải xóa `access_token` khỏi `localStorage` và state ngay lập tức.
- `GET /api/auth/me` — Requires `Authorization: Bearer <access_token>`. Returns the current active user profile (`id`, `email`, `full_name`, `role`, `faculty_id`, `status`).

Email domains are loaded from the `allowed_email_domains` row in `system_configs`. If that setting is missing or empty, the backend uses `ALLOWED_EMAIL_DOMAINS_FALLBACK` from `.env.example` and logs a warning. A database connection/query failure is not hidden by this fallback. OTP lifetime (default `2` minutes), failed-attempt limit (default `5`), lockout duration (default `5` minutes), resend frequency, resend cooldown, and bcrypt work factor are configured with `OTP_TTL_MINUTES`, `OTP_MAX_ATTEMPTS`, `OTP_LOCKOUT_MINUTES`, `OTP_RESEND_MAX_PER_HOUR`, `OTP_RESEND_COOLDOWN_SECONDS`, and `BCRYPT_ROUNDS`.

If registration is retried for an email already in `Pending Verification`, the API responds with `409 EMAIL_VERIFICATION_PENDING`; use `/api/auth/resend-otp` to issue another code. The hourly send cap includes the initial registration OTP.

### Storage, Realtime Chat, Leadership & Student Profile (TV-07)
- `POST /api/upload` — `multipart/form-data` với field `file` (chỉ nhận ảnh `jpg/jpeg/png/webp` hoặc tài liệu `pdf/docx`, tối đa 5MB, kiểm tra magic bytes / cấu trúc `.docx` và đổi tên ngẫu nhiên bằng UUID, đẩy lên Cloudinary với timeout 15s).
- `GET /api/students/profile/{student_id}` — Xem hồ sơ sinh viên từ PostgreSQL (`users` + `student_profiles`, `student_id` dạng UUID; trả đủ `departmentId`, `privacySettings`, `cohortYear`, `studentCode`, `major`, `bio`, `avatarUrl`).
- `PUT /api/students/profile/{student_id}` — Cập nhật hồ sơ sinh viên trong PostgreSQL (hỗ trợ cả `snake_case` và `camelCase`, bắt lỗi trùng `studentCode` -> `409` và `departmentId` không tồn tại -> `400`).
- **Chat nhóm (T-27 Part 1 — `FR-CHAT`, `BR-11`, `BR-12`, `OPEN-01`, `OPEN-05`):**
  - `GET /api/study-groups/{group_id}/messages` — Lịch sử chat phòng học từ PostgreSQL (hỗ trợ `limit` mặc định `30`, cursor `before` cho scrollback và `after` cho polling fallback; tin đã soft-delete trả `content: null` theo Contract C3; chặn người đã rời nhóm).
  - `POST /api/study-groups/{group_id}/messages` — Gửi tin nhắn văn bản, lưu vào `group_messages`, kiểm tra tương tác hợp lệ trong DB transaction (`BR-12`, không dùng RAM cooldown) để cập nhật `study_groups.last_activity_at` (xóa cờ cảnh báo 14 ngày) và phát realtime `receive_message` qua Socket.IO.
  - `DELETE /api/study-groups/{group_id}/messages/{message_id}` — Xóa mềm (soft-delete) tin nhắn chính chủ trong thời hạn `system_configs.message_delete_window_minutes` (mặc định 15 phút; khác tác giả → `403 NOT_MESSAGE_AUTHOR`, quá hạn → `403 MESSAGE_DELETE_WINDOW_EXPIRED`), giữ nguyên nội dung gốc trong DB, ghi `audit_logs` (`entity_type='group_messages'`) và phát realtime `message_deleted` (`content: null`).
  - `GET /api/study-groups/{group_id}/messages/{message_id}/moderation-context` — Truy xuất ngữ cảnh tin nhắn bị báo cáo (kèm `originalContent` kể cả tin đã soft-delete) cho `Moderator` (có báo cáo đang mở `New`/`In Review`/`Escalated`, đúng phạm vi khoa, đúng `assigned_category`, không `CONFLICT_OF_INTEREST`), `DepartmentAdmin` (đúng khoa) và `SchoolAdmin`; ghi `audit_logs`.
- **Dashboard thống kê & Tra cứu `AuditLog` (T-37 — `FR-ADMIN-08`, `FR-ADMIN-09`, `AC-10`):**
  - `GET /api/admin/dashboard/summary` (`SchoolAdmin`, `DepartmentAdmin`) — Tổng hợp KPI & dữ liệu biểu đồ (`totalUsers`, `activeUsers`, `totalGroups`, `activeGroupRate`, `groupsByStatus`, `groupsByDepartment`, `pendingReportsCount`, `activityTrend7Days` 7 ngày UTC liên tiếp). `SchoolAdmin` xem toàn trường hoặc lọc theo `departmentId`/`department_id`; `DepartmentAdmin` tự động giới hạn đúng phạm vi khoa được phân công (`403 DEPARTMENT_SCOPE_FORBIDDEN` nếu vượt phạm vi).
  - `GET /api/admin/audit-logs` (`SchoolAdmin`, `DepartmentAdmin`) — Tra cứu & lọc nhật ký hệ thống theo `actorId`/`actor_id`, `departmentId`/`department_id`, `action` (tìm kiếm không phân biệt hoa thường), `entityType`/`entity_type` (tự nhận cả số ít/số nhiều), `entityId`/`entity_id`, khoảng thời gian `from`/`to` (ISO 8601 hoặc `YYYY-MM-DD`), phân trang `page`/`limit` (mặc định `25`, tối đa `100`), sắp xếp `created_at DESC, log_id DESC`. `DepartmentAdmin` chỉ thấy nhật ký thuộc phạm vi khoa được phân công.
- `Socket.IO` (cùng cổng server tại `/socket.io`, bắt buộc JWT + tài khoản Active) — hỗ trợ các sự kiện: `join_room` (tải lịch sử từ DB), `send_message` (lưu DB & phát `receive_message`), `delete_message` (xóa mềm 15p & phát `message_deleted`), `typing`, `leave_room`, và `room_access_revoked` (thu hồi tức thì khi rời nhóm).

### Admin Users & Role Scope (T-13, chỉ `SchoolAdmin`)
Xem chi tiết đặc tả & mẫu JSON tại `docs/api-t13.md`:
- `GET /api/admin/users` — Danh sách, tìm kiếm & lọc tài khoản (`q`, `status`, `role`, `department_id`, `page`, `limit`).
- `GET /api/admin/users/{user_id}` — Xem chi tiết 1 tài khoản kèm danh sách vai trò/phạm vi.
- `PATCH /api/admin/users/{user_id}/status` — Khóa tạm thời (`Temporarily Suspended`), vô hiệu hóa (`Disabled`), hoặc mở khóa (`Active`) tài khoản (ghi `audit_logs` & `notifications`).
- `POST /api/admin/users/staff` — Tạo mới tài khoản `DepartmentAdmin` / `Moderator` ở trạng thái `Active` kèm phạm vi phân công.
- `PUT /api/admin/users/{user_id}/roles` — Gán hoặc cập nhật phạm vi `DepartmentAdmin` / `Moderator` cho tài khoản đã có.
- `DELETE /api/admin/users/{user_id}/roles/{assignment_id}` — Thu hồi một phân công vai trò/phạm vi cụ thể.

### Contributions 50/50 & Peer Reviews (T-23)
- `GET /api/study-groups/{group_id}/contributions/me` — Thành viên đang `Active` xem chỉ số tín hiệu hệ thống, điểm 50/50 (`systemScore`, `peerScore`, `finalScore`, `contributionLabel`) và nhận xét ẩn danh (`anonymousFeedbacks`, không lộ người chấm; thao tác chỉ đọc `SELECT`, hỗ trợ `REVIEW_MIN_COUNT_TO_SHOW_FEEDBACK` — `OPEN-06`, `OPEN-07`).
- `GET /api/study-groups/{group_id}/contributions` — Bảng tổng quan mức đóng góp cả nhóm (chỉ đọc `SELECT`, chỉ `Leader` của phòng, `DepartmentAdmin` đúng khoa, hoặc `SchoolAdmin`; thành viên thường trả `403 GROUP_ROLE_FORBIDDEN`).
- `POST /api/study-groups/{group_id}/reviews` — Gửi hoặc cập nhật đánh giá đóng góp (1–5 sao kèm `criteriaDetail` gồm 3 khóa chuẩn `participation`, `sharing`, `punctuality` & `comment`), chống tự chấm (`400 SELF_REVIEW_FORBIDDEN`), kiểm tra độ lệch điểm (`400 INCONSISTENT_REVIEW_SCORE`), giới hạn cooldown 7 ngày (`429 REVIEW_COOLDOWN_ACTIVE`), khóa chấm lại trong 7 ngày sau khi đánh giá bị Kiểm duyệt gỡ do vi phạm (`403 REVIEW_BLOCKED_AFTER_MODERATION`), khóa sửa khi đang bị khiếu nại (`409 REVIEW_UNDER_MODERATION`), giới hạn tốc độ (`REVIEW_MAX_PER_MINUTE=5` -> `429 REVIEW_RATE_LIMIT_EXCEEDED`) và gắn cờ rủi ro trả đũa vào `audit_logs` (`FR-RATE-04`, `FR-RATE-06`).
- `POST /api/study-groups/{group_id}/contributions/signals` — Endpoint quản trị (`DepartmentAdmin` đúng khoa / `SchoolAdmin`) ghi nhận tín hiệu hệ thống (`valid_message`, `file_uploaded`, `schedule_updated`); đồng thời hệ thống tự đồng bộ từ DB và ghi nhận tự động tin nhắn hợp lệ từ Socket.IO (`FR-RATE-01`, `OPEN-11`). *(Lưu ý cho MVP demo: bộ nhớ cache tin nhắn và bộ đếm chống spam chat nằm trên RAM tiến trình đơn worker; khi `T-27` lưu tin nhắn trực tiếp vào `group_messages` thì chỉ cần ghi bảng `group_messages`, không tăng thêm counter thủ công để tránh đếm trùng.)*

### Group Documents & Download Requests (T-25, TV-05)
- `GET /api/study-groups/{group_id}/files` — Danh sách tài liệu. Yêu cầu thành viên `Active` của phòng `Active`/`Full` (phòng `Locked`/`Archived` trả `403 GROUP_NOT_ACCESSIBLE`, phòng không tồn tại trả `404 GROUP_NOT_FOUND`). Không bao giờ trả URL hay storage key; `canDelete` chỉ `true` với chủ file còn trong hạn xóa và chưa có lượt duyệt tải.
- `POST /api/study-groups/{group_id}/files` — Upload (`multipart/form-data`, field `file`, dùng `validate_uploaded_file`, tối đa 5MB). Kiểm tra đăng nhập + thành viên phòng **trước** khi đọc file. File lưu Cloudinary private (`type=authenticated`), ghi AuditLog `FILE_UPLOADED`, reset đồng hồ không hoạt động 14 ngày (`OPEN-11`) và tính lại điểm đóng góp. Nếu DB lỗi sau khi upload thì tự dọn file trên Cloudinary.
- `GET /api/study-groups/{group_id}/files/{file_id}/preview` — Xem trước bảo mật: backend tải file bằng URL ký hết hạn 60 giây rồi stream lại (`Content-Disposition: inline`, `Cache-Control: private, no-store`, `nosniff`, `CSP: sandbox`). FE phải gọi kèm Bearer token và hiển thị bằng blob.
- `DELETE /api/study-groups/{group_id}/files/{file_id}` — Xóa mềm (chỉ chủ file). Hạn xóa đọc từ `system_configs.file_delete_window_hours` (mặc định 24 giờ, tính bằng đồng hồ PostgreSQL). Lỗi: `403 NOT_FILE_OWNER`, `403 FILE_DELETE_WINDOW_EXPIRED`, `409 FILE_ALREADY_APPROVED_FOR_DOWNLOAD`. Yêu cầu tải đang `Pending` chuyển `Expired`.
- `POST /api/study-groups/{group_id}/files/{file_id}/download-requests` — Xin tải tệp gốc (body tùy chọn `{ "reason": "..." }`, tối đa 500 ký tự; lý do chỉ nằm trong thông báo và audit log). Tạo yêu cầu `Pending`, gửi thông báo cho chủ file. Lỗi: `409 ALREADY_FILE_OWNER`, `409 DOWNLOAD_REQUEST_ALREADY_EXISTS`.
- `GET /api/study-groups/{group_id}/download-requests?scope=owned|requested` — `owned`: yêu cầu xin file của tôi; `requested`: yêu cầu tôi đã gửi. Thiếu/sai `scope` trả `400`.
- `PATCH /api/study-groups/{group_id}/download-requests/{download_req_id}` — Chủ file đặt `status` thành `Approved`, `Rejected` hoặc `Revoked` (`Pending` → `Approved`/`Rejected`, `Approved` → `Revoked`). Lỗi: `400 INVALID_DOWNLOAD_STATUS`, `403 FORBIDDEN_DECIDE_DOWNLOAD`, `404 DOWNLOAD_REQUEST_NOT_FOUND`, `409 INVALID_STATUS_TRANSITION`. Gửi thông báo cho người xin.
- `GET /api/study-groups/{group_id}/files/{file_id}/download` — Tải tệp gốc (`Content-Disposition: attachment`). Chỉ chủ file hoặc người có yêu cầu `Approved`, nếu không trả `403 DOWNLOAD_NOT_APPROVED`. Ghi AuditLog `FILE_DOWNLOADED`.
- Rời nhóm (`is_active = FALSE`) mất quyền xem/upload/xóa/tải ngay lập tức (`OPEN-05`).

### Reports & Moderation Escalation (T-33)
- `POST /api/reports` — Người dùng `Active` gửi báo cáo vi phạm (`User`, `Message`, `File`, `Group`, `Review`), tự động gắn `department_id` của đối tượng, chặn trùng báo cáo đang mở (`409 DUPLICATE_OPEN_REPORT`) và giới hạn tốc độ gửi (`REPORT_MAX_PER_MINUTE=5` -> `429 REPORT_RATE_LIMIT_EXCEEDED`).
- `GET /api/reports/me` — Danh sách báo cáo do người dùng hiện tại đã gửi.
- `GET /api/moderation/reports` — Hàng đợi kiểm duyệt (`Moderator`, `DepartmentAdmin`, `SchoolAdmin`), tự động lọc theo phạm vi Khoa / `assigned_category` và cấp `Escalated`.
- `GET /api/moderation/reports/{report_id}` — Chi tiết báo cáo kèm `evidenceSnapshot` (ẩn `storageKey` của tệp và tôn trọng `privacy_settings` đối với `studentCode` của người dùng; giữ nội dung đã soft-delete `FR-CHAT-05` và log điểm gốc `FR-RATE-06`) & lịch sử `actions`; kiểm tra chặt cấp `Escalated` đồng bộ với hàng đợi.
- `POST /api/moderation/reports/{report_id}/claim` — Tiếp nhận xử lý (`New -> In Review`). *(Người xử lý không phải `SchoolAdmin` bị chặn `403 CONFLICT_OF_INTEREST` nếu là người gửi hoặc chủ thể bị báo cáo; `SchoolAdmin` là cấp xử lý cao nhất nên được miễn trừ để không có báo cáo nào bị bế tắc.)*
- `POST /api/moderation/reports/{report_id}/escalate` — Chuyển cấp `Escalated` lên `DepartmentAdmin` hoặc `SchoolAdmin` + ghi `audit_logs` & gửi `notifications` (tự động fallback thông báo cho `SchoolAdmin` nếu Khoa chưa có `DepartmentAdmin` đang `Active`).
- `POST /api/moderation/reports/{report_id}/resolve` — Kết luận vi phạm (`Resolved`), hỗ trợ `hideTargetContent`: soft-delete `Message` (đồng bộ dọn cache RAM Socket.IO) / `File` và gỡ đánh giá `Review` vi phạm (lưu snapshot gốc vào `audit_logs` + tính lại ngay điểm 50/50 cho người bị hại).
- `POST /api/moderation/reports/{report_id}/reject` — Bác bỏ báo cáo (`Rejected`).

### Demo Accounts Seed (Sprint 3)
Run from `backend/` (chỉ dùng cho môi trường dev/demo cục bộ; nếu chạy vào DB từ xa phải truyền thêm `--allow-remote-db` và đặt mật khẩu mạnh riêng, xóa hoặc khóa tài khoản demo sau buổi bảo vệ):
```powershell
.\.venv\Scripts\python.exe -m scripts.seed_demo_accounts --password "<DemoPassword>"
```
## Room Lifecycle Cron (T-35, TV-05)

Tác vụ nền tự động quản lý vòng đời phòng học không hoạt động (`BR-12`, `OPEN-11`):

- Phòng `Active`/`Full` không có tương tác hợp lệ ≥ `inactivity_warning_days` (14 ngày): đặt `inactivity_warned_at` và gửi thông báo cho toàn bộ thành viên đang hoạt động.
- Phòng đã cảnh báo ≥ `inactivity_archive_grace_days` (7 ngày) và `last_activity_at` cách hiện tại ≥ 21 ngày: chuyển sang `Archived`, đặt `archived_at`, ghi `audit_logs` (`AUTO_ARCHIVE_INACTIVE_GROUP`), thông báo SchoolAdmin + DepartmentAdmin đúng khoa và thành viên.
- Các ngưỡng đọc từ bảng `system_configs`; mỗi phòng xử lý trong một transaction riêng, dùng advisory lock để nhiều worker không chạy trùng.
- Cấu hình `.env`: `ROOM_LIFECYCLE_CRON_ENABLED` (mặc định `true`), `ROOM_LIFECYCLE_CRON_INTERVAL_SECONDS` (mặc định `3600`).
- Kích hoạt thủ công (chỉ `SchoolAdmin`): `POST /api/internal/cron/check-inactive-groups` → `{ warnedGroupsCount, archivedGroupsCount, failedGroupCount }`. Lưu ý: endpoint quét toàn bộ phòng của DB đang dùng, không gọi trên DB dùng chung khi demo.
- Khôi phục phòng `Archived` (`OPEN-12`, `AC-09`): `POST /api/admin/study-groups/{group_id}/restore` (chỉ `SchoolAdmin`, body `{ "reason": "..." }` bắt buộc). Chỉ khôi phục được phòng đang `Archived` và còn trong `archived_retention_days` (90 ngày): về `Active` (hoặc `Full` nếu đủ sĩ số), xóa `archived_at`/`inactivity_warned_at`, đặt lại `last_activity_at`, ghi `audit_logs` (`RESTORE_GROUP`) và thông báo thành viên. Lỗi: `404 GROUP_NOT_FOUND`, `409 GROUP_NOT_ARCHIVED`, `409 RESTORE_WINDOW_EXPIRED`.
- Khi phòng tự động `Archived`, các yêu cầu tham gia `Pending`/`Waitlisted` bị hủy và phiên họp mô phỏng `In Progress` được kết thúc.