# Sprint 3 — Nhật ký Kiểm thử (Bug Log), Xác minh Fix Bug & Tài khoản Demo

> **Dự án:** StudyConnect (University Learning Community — MVP)  
> **Phạm vi:** Kiểm thử tích hợp toàn bộ Backend các Squad trên nhánh `develop` + module Báo cáo vi phạm & Chuyển cấp (`T-33`) + Chuẩn bị tài khoản demo.

---

## 1. Kết quả Xác minh Test Toàn Team (Backend)

| Bộ test | Squad / Phạm vi | Số test | Trạng thái | Ghi chú |
| :--- | :--- | :---: | :---: | :--- |
| `tests/test_tv03_auth.py` | Squad 2 — Auth, OTP (2 phút / khóa 5 phút), JWT Login/Me/Logout | 11 | **PASS (11/11)** | Đã xác minh chống User Enumeration & Timing Attack |
| `tests/test_admin_users.py` | Squad 2 — Admin quản lý tài khoản & phân công phạm vi (`T-13`) | 5 | **PASS (5/5)** | Đã xác minh chặn sửa `Pending Verification` & escape `ILIKE` |
| `tests/test_contributions.py` | Squad 2 — Đánh giá đóng góp 50/50, tín hiệu hệ thống, ẩn danh & chống trả đũa (`T-23`) | 3 | **PASS (3/3)** | Khớp `contributionApi.js` (`T-24`), `Decimal` 50/50, chống spam rải đánh giá & phục hồi điểm sau khiếu nại |
| `tests/test_reports_moderation.py` | Squad 2/5 — Báo cáo vi phạm 5 loại, phân quyền đa cấp & chuyển cấp `Escalated` (`T-33`) | 4 | **PASS (4/4)** | Khớp hợp đồng `API_Contract_4_Squads.md` & `reportApi.js` (`T-34`), khóa chặt phân quyền & chống xung đột lợi ích |
| `tests/test_tv05_groups.py` & `test_tv05_join.py` | Squad 3 — Tạo/tìm phòng, Tham gia, Waitlist 24h (`T-05`, `T-15`) | 5 | **PASS (5/5)** | Pass đủ quota 10 nhóm (`BR-03`) & luồng Waitlist |
| `tests/test_tv07_smoke.py` | Squad 4 — Upload Cloudinary, Hồ sơ PG, CORS, Socket.IO (`T-07`) | 13 | **PASS (13/13)** | Chạy chuẩn qua `unittest`; nếu chạy qua `pytest` cần đặt `DB_OPTIONAL_ON_STARTUP=true` cho ca test DB down |
| `tests/test_tv07_leadership.py` & `test_tv07_leadership_pg.py` | Squad 4 — Bổ nhiệm phó nhóm, chuyển trưởng nhóm, kế nhiệm (`T-17`) | 12 | **PASS (12/12)** | Xác minh `OPEN-05` & `BR-10` trên PostgreSQL |
| `tests/test_rbac.py` | Squad 5 — Middleware RBAC & phạm vi Khoa (`T-09`) | 13 | **PASS (13/13)** | Đã xác minh fallback `JWT_SECRET_KEY` khi `JWT_SECRET` rỗng |
| `tests/test_admin_groups.py` | Squad 5 — Admin duyệt/từ chối phòng học (`T-09`) | 14 | **PASS (12 pass, 1 xfail, 1 xpass)** | `test_fastapi_validation_400_returns_details` đã pass (`XPASS`) |
| `tests/test_notifications.py` | Squad 5 — Thông báo cá nhân (`T-18`) | 5 | **PASS (5/5)** | Phân trang, đánh dấu đã đọc |
| `tests/test_waitlist_cron.py` & `test_waitlist_cron_api.py` | Squad 5 — Cron hết hạn Waitlist 24h (`T-19`) | 13 | **PASS (13/13)** | Advisory lock & trigger `SchoolAdmin` |
| `tests/test_base_app.py` | Base BE — Health, Validation, Upload mount, Env guard | 4 | **PASS (4/4)** | Đã fix bug `BUG-S3-01` rò rỉ biến môi trường khi chạy gộp |

---

## 2. Nhật ký Lỗi & Xác minh Sửa Lỗi (Bug Log)

| Mã Bug | Mức độ | Module / File | Mô tả lỗi | Trạng thái | Xác minh |
| :---: | :---: | :--- | :--- | :---: | :--- |
| `BUG-S3-01` | P2 | `tests/test_tv07_leadership.py` ↔ `tests/test_base_app.py` | Khi chạy `pytest` gộp toàn dự án, `test_tv07_leadership.py` gọi `os.environ.setdefault("JWT_SECRET_KEY", ...)` ở mức module làm `test_settings_requires_jwt_secret_key` không ném `ValidationError`. | **Fixed & Verified** | Thêm `monkeypatch.delenv` trong `test_base_app.py`; chạy gộp `test_tv07_leadership.py` + `test_base_app.py` pass 100%. |
| `BUG-S3-02` | P1 | `backend/.env.example`, `app/middlewares/rbac.py`, `app/config/env.py` | Dòng `JWT_SECRET=` trống trong `.env.example` kết hợp `AliasChoices` khiến `rbac.py` báo `401` dù đã có `JWT_SECRET_KEY`. | **Fixed & Verified** | Xóa `JWT_SECRET=` khỏi `.env.example`, tách `AliasChoices`, thêm fallback sang `jwt_secret_key` ở `rbac.py`; pass `test_rbac.py` & `test_tv07_smoke.py`. |
| `BUG-S3-03` | P1 | `app/modules/admin_users/service.py` | Có thể lách `AC-02` bằng cách PATCH `Pending Verification -> Disabled -> Active`. | **Fixed & Verified** | Chặn mọi đổi trạng thái từ `Pending Verification` (`409 CANNOT_MODIFY_PENDING_USER`); pass `test_admin_users.py`. |
| `BUG-S3-04` | P2 | `app/modules/admin_users/repository.py` | Tham số tìm kiếm `q` chưa escape wildcard SQL (`\`, `%`, `_`) trong `ILIKE`. | **Fixed & Verified** | Đã escape ký tự wildcard + thêm `ESCAPE '\'`; pass test tìm `%` và `_`. |
| `BUG-S3-05` | P2 | `frontend/src/services/profileService.ts` ↔ `backend/app/modules/students/` | **Chênh lệch tích hợp FE–BE (Open — Squad 4):** FE gọi `/api/users/me`, `/api/users/me/privacy`, `/api/users/{userId}` trong khi BE hiện mở `/api/students/profile/{student_id}`; `MyProfilePage.tsx` & `MemberProfilePage.tsx` chưa mount trong `App.jsx`. | **Logged (Squad 4)** | Chờ TV-07 & TV-08 đồng bộ theo `docs/api-contract/README.md`. |
| `BUG-S3-06` | P2 | `frontend/src/services/roomApi.js` | **Chênh lệch tích hợp FE–BE (Open — Squad 3):** `roomApi.js` vẫn dùng `MOCK_ROOMS` / `localStorage`, chưa nối sang `/api/study-groups` thật. | **Logged (Squad 3)** | Chờ TV-06 nối API thật của TV-05. |

---

## 3. Tài khoản Demo (Local / Demo Environment)

### Cách khởi tạo nhanh
Chạy script idempotent từ thư mục `backend/` (chỉ dùng cho môi trường dev/demo, tự từ chối chạy khi `APP_ENV=production`; **không** lưu mật khẩu vào Git):

```powershell
cd backend
# Nếu chạy trên DB local:
.\.venv\Scripts\python.exe -m scripts.seed_demo_accounts --password "<MatKhauDemoManh>"

# Nếu chạy trên DB từ xa (Supabase dev/demo), bắt buộc thêm --allow-remote-db để xác nhận chủ đích:
.\.venv\Scripts\python.exe -m scripts.seed_demo_accounts --password "<MatKhauDemoManh>" --allow-remote-db
```

> **Lưu ý an toàn:** Không dùng mật khẩu yếu trên DB Supabase dùng chung của nhóm, và nên vô hiệu hóa/xóa các tài khoản `*.demo@*` sau khi kết thúc buổi bảo vệ.

---

## 4. Ghi chú Phối hợp Liên Squad (Tránh Conflict & Lệch Logic khi Merge)

- **Phối hợp với `TV-07` (Squad 4 — `chat/socket_service.py` & `T-27`):**
  - PR này có bổ sung hàm dọn cache RAM `purge_and_notify_moderated_message` và bộ lọc chống spam tín hiệu chat `_should_record_chat_signal` trong `app/modules/chat/socket_service.py` (lưu trong RAM tiến trình đơn worker cho MVP demo).
  - Khi `TV-07` triển khai `T-27` lưu tin nhắn chat thật vào bảng `group_messages`, hàm `fetch_raw_metric_counters` của `contributions` sẽ tự động đếm trực tiếp từ `group_messages` (`is_deleted = FALSE`, dài `>= 5` ký tự, khử trùng lặp), nên `T-27` **không cần** gọi thêm `record_system_signal("valid_message")` thủ công để tránh đếm đôi.
- **Phối hợp với `TV-09` (Squad 5 — `middlewares/rbac.py`):**
  - PR có gắn thêm `_credentials = Depends(HTTPBearer(auto_error=False))` vào `get_current_user` trong `app/middlewares/rbac.py` để đồng bộ nút `Authorize` 🔒 trên Swagger `/docs` (vẫn giữ nguyên 100% logic xác thực và `X-User-Id` fallback ở môi trường dev/test).
- **Quy ước thiết kế đã chốt:**
  - `SchoolAdmin` là cấp xử lý cao nhất toàn trường nên được miễn trừ kiểm tra `CONFLICT_OF_INTEREST` để đảm bảo không có báo cáo nào rơi vào thế bế tắc không ai xử lý được.

### Danh sách tài khoản được khởi tạo (đều ở trạng thái `Active`)

| Vai trò hệ thống | Email đăng nhập | Phạm vi / Khoa | Mục đích demo |
| :--- | :--- | :--- | :--- |
| **Admin trường** (`SchoolAdmin`) | `schooladmin.demo@hcmus.edu.vn` | Toàn trường | Duyệt mọi phòng, khóa/mở khóa tài khoản, tạo/gán quyền Staff, xử lý báo cáo `Escalated`, trigger Cron |
| **Admin khoa CNTT** (`DepartmentAdmin`) | `deptadmin.cntt.demo@hcmus.edu.vn` | Khoa `CNTT` | Duyệt phòng & xử lý báo cáo Khoa CNTT, kiểm chứng chặn truy cập Khoa Toán (`403`, `AC-10`) |
| **Admin khoa Toán** (`DepartmentAdmin`) | `deptadmin.toan.demo@hcmus.edu.vn` | Khoa `TOAN` | Duyệt phòng & xử lý báo cáo Khoa Toán, chuyển cấp báo cáo lên Admin trường |
| **Người kiểm duyệt chung** (`Moderator`) | `moderator.demo@hcmus.edu.vn` | Hàng đợi chung | Tiếp nhận (`claim`), xử lý (`resolve`/`reject`) hoặc chuyển cấp (`escalate`) báo cáo toàn trường |
| **Người kiểm duyệt Khoa CNTT** (`Moderator`) | `moderator.cntt.demo@hcmus.edu.vn` | Khoa `CNTT` | Demo trực tiếp `AC-11`: xử lý báo cáo Khoa CNTT, bị chặn `403` khi truy cập báo cáo Khoa Toán |
| **Sinh viên 1** (`Student`) | `student1.demo@student.hcmus.edu.vn` | `CNTT` (`23120001`) | Tạo phòng (Trưởng nhóm), duyệt thành viên, chat, gửi báo cáo vi phạm |
| **Sinh viên 2** (`Student`) | `student2.demo@student.hcmus.edu.vn` | `CNTT` (`23120002`) | Xin vào phòng, làm Phó nhóm, test Waitlist 24h & gửi báo cáo |
| **Sinh viên 3** (`Student`) | `student3.demo@student.hcmus.edu.vn` | `TOAN` (`24110003`) | Test phòng khác khoa, khiếu nại đánh giá điểm 50/50 (`Review`) |
