# TỪ ĐIỂN DỮ LIỆU (DATA DICTIONARY) — STUDYCONNECT (SRS v0.3)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Dự án** | University Learning Community (StudyConnect — MVP) |
| **Mã Task** | `T-11` (Sprint 2) |
| **Người biên soạn** | Trần Nguyễn Thanh Quý (`TV-01` – BA / PM, Squad 1) |
| **Người phê duyệt đối ứng** | Ngô Mỹ Khánh Băng (`TV-02` – UI/UX Designer, Squad 1) |
| **Nguồn chuẩn đối chiếu** | [`docs/SRS_v0.3_StudyConnect.md`](../SRS_v0.3_StudyConnect.md), [`backend/migrations/001_init_schema.sql`](../../backend/migrations/001_init_schema.sql), [`docs/quy_chu_n_l_p_tr_nh_t_ch_c_code.md`](../quy_chu_n_l_p_tr_nh_t_ch_c_code.md) |
| **Hệ quản trị CSDL** | PostgreSQL 15+ (`pgcrypto` UUID v4) |
| **Đối tượng áp dụng** | 4 Squad phát triển (**Squad 2**, **Squad 3**, **Squad 4**, **Squad 5**) — Đồng bộ 100% Database ↔ Backend (FastAPI) ↔ Frontend (React/Vite) |

---

## 1. Quy ước Ánh xạ Dữ liệu Đồng bộ (DB ↔ Backend ↔ Frontend)

Để giải quyết triệt để tình trạng lệch tên trường (`snake_case` và `camelCase`) giữa Backend Python và Frontend React/TypeScript sau Sprint 1, toàn bộ 4 Squad thống nhất quy ước ánh xạ dữ liệu như sau:

| Tầng kỹ thuật | Quy chuẩn đặt tên | Định dạng kiểu dữ liệu chuẩn | Ghi chú đồng bộ bắt buộc |
| :--- | :--- | :--- | :--- |
| **PostgreSQL (SQL)** | `snake_case` (Bảng số nhiều) | `UUID`, `VARCHAR`, `TEXT`, `INT`, `SMALLINT`, `BIGINT`, `NUMERIC(5,2)`, `BOOLEAN`, `TIMESTAMPTZ`, `TIME`, `JSONB`, `ENUM` | Tên cột/bảng khớp tuyệt đối `backend/migrations/001_init_schema.sql`. |
| **Backend Request (Pydantic)** | Chấp nhận **cả `camelCase` và `snake_case`** | Sử dụng `AliasChoices("field_name", "fieldName")` của Pydantic v2 | Đảm bảo không gãy code FE hiện có dù gửi `rejection_reason` hay `rejectionReason`, `student_code` hay `studentCode`. |
| **Backend Response → Frontend** | **`camelCase`** (Mặc định chuẩn dự án) | UUID $\rightarrow$ `string`; `TIMESTAMPTZ` $\rightarrow$ ISO-8601 UTC (`2026-12-16T10:30:00+00:00`); `TIME` $\rightarrow$ `"HH:MM"`; `NUMERIC(5,2)` $\rightarrow$ `number` (ví dụ `4.25`) | Ngoại lệ tương thích ngược duy nhất ở Sprint 1: `POST /api/auth/login` và `GET /api/auth/me` trả song song hoặc giữ key đã chốt (xem chi tiết tại `API_Contract_4_Squads.md`). |
| **Bảo mật Serializer (`NFR-SEC`)** | **Cấm trả ra JSON Response** | `password_hash`, `otp_code_hash`, `invite_code_hash`, `storage_key` (raw internal path), `reviewer_id` (với Member thường) | Lọc ngay tại tầng Service/Serializer của Backend, tuyệt đối không đẩy ra mạng rồi mới ẩn ở UI. |

---

## 2. Đặc tả 10 Kiểu Dữ liệu Liệt kê (`PostgreSQL ENUM`)

> [!IMPORTANT]
> **Cảnh báo lệch tên Vai trò giữa văn bản SRS và mã nguồn DB/RBAC:**  
> Trong văn bản mô tả SRS v0.3 có dùng thuật ngữ khái niệm như `SUPER_ADMIN`, `FACULTY_ADMIN`, `DEPUTY`. Tuy nhiên, trong PostgreSQL Schema (`001_init_schema.sql`) và Middleware phân quyền (`backend/app/middlewares/rbac.py`), giá trị chuỗi thực tế bắt buộc sử dụng là **`SchoolAdmin`**, **`DepartmentAdmin`** và **`ViceLeader`**. Cả BE và FE phải dùng đúng **Giá trị chuẩn trong DB & JSON** ở bảng dưới đây.

| STT | Tên kiểu `ENUM` (SQL) | Tập giá trị chuẩn trong DB & JSON API | Ánh xạ khái niệm SRS v0.3 & Quy tắc nghiệp vụ |
| :---: | :--- | :--- | :--- |
| 1 | `account_status` | `'Pending Verification'`<br>`'Active'`<br>`'Temporarily Suspended'`<br>`'Disabled'` | Trạng thái tài khoản `users.status` (`FR-AUTH-04`, `AC-02`). Chỉ tài khoản `'Active'` mới được cấp/sử dụng JWT để gọi API nghiệp vụ. |
| 2 | `system_role_type` | `'Student'`<br>`'Moderator'`<br>`'DepartmentAdmin'`<br>`'SchoolAdmin'` | Vai trò hệ thống trong `user_role_assignments.role`:<br>- `'Student'` $\leftrightarrow$ Sinh viên (`STUDENT`)<br>- `'Moderator'` $\leftrightarrow$ Người kiểm duyệt (`MODERATOR`)<br>- `'DepartmentAdmin'` $\leftrightarrow$ Admin khoa (`FACULTY_ADMIN`)<br>- `'SchoolAdmin'` $\leftrightarrow$ Admin trường (`SUPER_ADMIN`) |
| 3 | `group_privacy_type` | `'Public'`<br>`'Private'` | Chế độ riêng tư phòng học (`FR-GROUP-08`). Phòng `'Private'` bắt buộc kiểm tra `invite_code` khi xin gia nhập. |
| 4 | `group_status` | `'Pending Approval'`<br>`'Active'`<br>`'Full'`<br>`'Locked'`<br>`'Archived'`<br>`'Rejected'` | Vòng đời phòng học (`study_groups.status`):<br>- `'Pending Approval'`: Mới tạo, chờ Admin khoa/trường duyệt (`BR-04`).<br>- `'Active'`: Đang hoạt động & còn chỗ trống (hiển thị trên tìm kiếm).<br>- `'Full'`: Đủ sĩ số, ẩn khỏi tìm kiếm nhưng mở được qua link trực tiếp để vào Waitlist (`OPEN-03`).<br>- `'Locked'`: Tạm khóa bởi Admin.<br>- `'Archived'`: Lưu trữ tối thiểu 90 ngày; chỉ `SchoolAdmin` được khôi phục (`OPEN-12`).<br>- `'Rejected'`: Bị từ chối duyệt (bắt buộc có `rejection_reason`). |
| 5 | `member_group_role` | `'Member'`<br>`'ViceLeader'`<br>`'Leader'` | Chức vụ nội bộ trong phòng (`group_memberships.group_role`):<br>- `'Leader'` $\leftrightarrow$ Trưởng nhóm (`LEADER`)<br>- `'ViceLeader'` $\leftrightarrow$ Phó nhóm (`DEPUTY` — ưu tiên kế nhiệm số 1 theo `BR-10`)<br>- `'Member'` $\leftrightarrow$ Thành viên thường (`MEMBER`) |
| 6 | `join_request_status` | `'Pending'`<br>`'Approved'`<br>`'Rejected'`<br>`'Cancelled'`<br>`'Waitlisted'`<br>`'Expired'` | Trạng thái yêu cầu tham gia & hàng đợi chờ (`join_requests.status`):<br>- `'Pending'`: Chờ Leader/ViceLeader duyệt (`BR-09`).<br>- `'Waitlisted'`: Đang xếp hàng chờ (tối đa 5 người, `OPEN-02`). **Lưu ý kỹ thuật giữ chỗ 24h:** Khi phòng trống chỗ và mời người đầu hàng đợi, trong schema `001` giữ `status = 'Waitlisted'` kết hợp đặt `slot_offered_at = NOW()` và `offer_expires_at = NOW() + INTERVAL '24 hours'` (JSON API trả thêm cờ dẫn xuất `isInvited: true` hoặc Squad 3/5 có thể thêm migration `ALTER TYPE join_request_status ADD VALUE IF NOT EXISTS 'Invited'`).<br>- `'Expired'`: Quá 24h giữ chỗ không xác nhận (`FR-JOIN-09`). |
| 7 | `download_request_status` | `'Pending'`<br>`'Approved'`<br>`'Rejected'`<br>`'Revoked'`<br>`'Expired'` | Trạng thái xin tải tài liệu gốc (`file_download_requests.status` — `BR-14`, `OPEN-05`). Tự động chuyển `'Revoked'` hoặc chặn quyền ngay khi người yêu cầu rời nhóm (`is_active = FALSE`). |
| 8 | `report_target_type` | `'User'`<br>`'Message'`<br>`'File'`<br>`'Group'`<br>`'Review'` | Loại đối tượng bị báo cáo vi phạm hoặc khiếu nại đánh giá (`reports.target_type` — `FR-REPORT-01`, `FR-RATE-06`). |
| 9 | `report_status` | `'New'`<br>`'In Review'`<br>`'Escalated'`<br>`'Resolved'`<br>`'Rejected'` | Trạng thái xử lý báo cáo (`reports.status` — `OPEN-09`):<br>- `'New'` $\rightarrow$ `'In Review'` (Moderator nhận xử lý)<br>- `'Escalated'` (Chuyển cấp lên `DepartmentAdmin` hoặc `SchoolAdmin`)<br>- `'Resolved'` (Đã xử lý vi phạm) / `'Rejected'` (Không vi phạm). |
| 10 | `meeting_status` | `'Scheduled'`<br>`'In Progress'`<br>`'Ended'` | Trạng thái phiên họp Video Call mô phỏng (`simulated_meetings.status` — `FR-CALL-01..04`). |

---

## 3. Sơ đồ Quan hệ Thực thể Tổng quan (ERD — 20 Bảng Vật lý)

Sơ đồ dưới đây phản ánh chính xác 20 bảng trong `001_init_schema.sql` (bao gồm 18 thực thể SRS v0.3 + bảng cấu hình `system_configs` + bảng `email_otps`):

```mermaid
erDiagram
    departments ||--o{ student_profiles : "thuoc_khoa"
    departments ||--o{ user_role_assignments : "pham_vi_quan_ly"
    departments ||--o{ study_groups : "gan_khoa"
    departments ||--o{ reports : "tag_khoa"

    users ||--o{ email_otps : "xac_thuc_otp"
    users ||--o| student_profiles : "ho_so_1_1"
    users ||--o{ user_role_assignments : "phan_quyen"
    users ||--o{ study_groups : "tao_duyet_phong"
    users ||--o{ group_memberships : "tham_gia"
    users ||--o{ join_requests : "xin_vao_waitlist"
    users ||--o{ group_messages : "gui_tin_nhan"
    users ||--o{ group_files : "so_huu_tep"
    users ||--o{ file_download_requests : "xin_tai_tep"
    users ||--o{ availability_slots : "dang_ky_gio_ranh"
    users ||--o{ simulated_meetings : "mo_cuoc_hop"
    users ||--o{ contribution_metrics : "chi_so_dong_gop"
    users ||--o{ member_reviews : "cham_diem_50_50"
    users ||--o{ reports : "gui_xu_ly_bao_cao"
    users ||--o{ moderation_actions : "thuc_thi_kiem_duyet"
    users ||--o{ notifications : "nhan_thong_bao"
    users ||--o{ audit_logs : "ghi_nhat_ky"

    study_groups ||--o{ group_memberships : "danh_sach_thanh_vien"
    study_groups ||--o{ join_requests : "yeu_cau_va_waitlist"
    study_groups ||--o{ group_messages : "lich_su_chat"
    study_groups ||--o{ group_files : "kho_tai_lieu"
    study_groups ||--o{ availability_slots : "lich_ranh_nhom"
    study_groups ||--o{ simulated_meetings : "video_call_demo"
    study_groups ||--o{ contribution_metrics : "bang_diem_nhom"
    study_groups ||--o{ member_reviews : "danh_gia_thanh_vien"

    group_files ||--o{ file_download_requests : "kiem_soat_tai_ve"
    reports ||--o{ moderation_actions : "lich_su_chuyen_cap"
```

---

## 4. Chi tiết Từ điển Dữ liệu Từng Bảng (20 Bảng)

### Nhóm I — Cấu hình Hệ thống, Tổ chức, Người dùng & Phân quyền

#### 4.1. Bảng `system_configs` — Tham số Cấu hình Động Hệ thống
* **Mục đích:** Lưu các ngưỡng nghiệp vụ động đọc từ DB (không hard-code trong code theo Quy chuẩn lập trình mục 1).
* **Squad phụ trách chính:** Squad 5 (`TV-09` BE quản trị cấu hình) — Các Squad 2, 3, 4 đọc (`SELECT`) tham số tương ứng.

| Cột (SQL) | Field JSON (BE↔FE) | Kiểu dữ liệu | Ràng buộc | Mặc định | Mô tả nghiệp vụ & Truy vết |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `config_key` | `configKey` | `VARCHAR(100)` | `PK` | — | Khóa định danh tham số (xem đủ 9 khóa mặc định ở Mục 5.2). |
| `config_value` | `configValue` | `TEXT` | `NOT NULL` | — | Giá trị cấu hình (lưu dạng chuỗi, ép kiểu tại Service). |
| `description` | `description` | `TEXT` | `NULL` | `NULL` | Mô tả ý nghĩa tham số hiển thị trên trang Admin trường. |
| `updated_by` | `updatedBy` | `UUID` | `NULL` | `NULL` | `user_id` của `SchoolAdmin` cập nhật lần cuối. |
| `updated_at` | `updatedAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm cập nhật cấu hình gần nhất. |

---

#### 4.2. Bảng `departments` — Danh mục Khoa / Bộ môn (Thực thể SRS #3)
* **Mục đích:** Chuẩn hóa danh sách Khoa phục vụ hồ sơ sinh viên, phân loại phòng học, gắn tag báo cáo và giới hạn phạm vi `DepartmentAdmin` (`OPEN-08`, `AC-10`).
* **Dữ liệu Seed (`002_seed_departments.sql`):** `CNTT`, `TOAN`, `VL`, `HOA`, `SH`, `DT`, `KHVL`, `MT`.

| Cột (SQL) | Field JSON (BE↔FE) | Kiểu dữ liệu | Ràng buộc | Mặc định | Mô tả nghiệp vụ & Truy vết |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `department_id` | `departmentId` | `UUID` | `PK` | `gen_random_uuid()` | Định danh duy nhất của Khoa. |
| `code` | `code` | `VARCHAR(30)` | `UNIQUE, NOT NULL` | — | Mã viết tắt của Khoa (ví dụ: `'CNTT'`, `'TOAN'`). |
| `name` | `name` | `VARCHAR(150)` | `NOT NULL` | — | Tên hiển thị đầy đủ của Khoa (ví dụ: `'Công nghệ thông tin'`). |
| `created_at` | `createdAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm khởi tạo bản ghi. |

---

#### 4.3. Bảng `users` — Tài khoản Người dùng (Thực thể SRS #1)
* **Mục đích:** Lưu thông tin định danh đăng nhập, mật khẩu băm và trạng thái kích hoạt/khóa tài khoản.
* **Squad phụ trách chính:** Squad 2 (`TV-03` BE, `TV-04` FE); Squad 4 cập nhật `full_name`, `avatar_url`.

| Cột (SQL) | Field JSON (BE↔FE) | Kiểu dữ liệu | Ràng buộc | Mặc định | Mô tả nghiệp vụ & Quy tắc bảo mật |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `user_id` | `userId` *(Auth `/me`: `id`)* | `UUID` | `PK` | `gen_random_uuid()` | Mã định danh người dùng toàn hệ thống (`sub` trong JWT). |
| `email` | `email` | `VARCHAR(255)` | `UNIQUE, NOT NULL` | — | Email trường đã chuẩn hóa chữ thường (`BR-01`: kiểm tra whitelist domain). Ẩn với thành viên thường khi xem hồ sơ người khác (`FR-PROFILE-03`). |
| `password_hash` | *(Không bao giờ trả ra)* | `TEXT` | `NOT NULL` | — | Chuỗi mật khẩu băm `bcrypt` (`NFR-SEC-01`, giới hạn input $\le 72$ UTF-8 bytes). |
| `full_name` | `fullName` *(Auth: `full_name`)* | `VARCHAR(150)` | `NOT NULL` | — | Họ và tên hiển thị của người dùng (`1..150` ký tự). |
| `avatar_url` | `avatarUrl` | `TEXT` | `NULL` | `NULL` | Đường dẫn ảnh đại diện (`http`/`https` từ Cloudinary `/api/upload`). |
| `status` | `status` | `account_status` | `NOT NULL` | `'Pending Verification'` | Trạng thái tài khoản (`BR-02`, `FR-AUTH-04`, `FR-AUTH-06`). |
| `created_at` | `createdAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm đăng ký tài khoản. |
| `updated_at` | `updatedAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm cập nhật gần nhất. |

---

#### 4.4. Bảng `email_otps` — Mã Xác thực Email OTP
* **Mục đích:** Quản lý vòng đời mã OTP 6 chữ số, chống brute-force và giới hạn tần suất gửi lại (`BR-02`, `FR-AUTH-02..03`, `NFR-SEC-01`).
* **Squad phụ trách chính:** Squad 2 (`TV-03` BE) — **Bảng nội bộ Backend, không bao giờ trả trực tiếp ra API**.

| Cột (SQL) | Field JSON | Kiểu dữ liệu | Ràng buộc | Mặc định | Mô tả nghiệp vụ & Truy vết |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `otp_id` | *(Internal)* | `UUID` | `PK` | `gen_random_uuid()` | Khóa chính bản ghi OTP. |
| `user_id` | *(Internal)* | `UUID` | `FK -> users(user_id) ON DELETE CASCADE, NOT NULL` | — | Tài khoản nhận mã OTP. |
| `otp_code_hash` | *(Internal)* | `TEXT` | `NOT NULL` | — | Giá trị băm `bcrypt` của mã OTP 6 chữ số. |
| `expires_at` | *(Internal)* | `TIMESTAMPTZ` | `NOT NULL` | — | Thời điểm hết hạn (`NOW() + OTP_TTL_MINUTES`, mặc định 5 phút). |
| `attempt_count` | *(Internal)* | `INT` | `NOT NULL` | `0` | Số lần nhập sai hiện tại (tối đa `OTP_MAX_ATTEMPTS = 5`). |
| `resend_count` | *(Internal)* | `INT` | `NOT NULL` | `0` | Bộ đếm số lần gửi lại OTP (cooldown 60s, tối đa 5 mã/giờ). |
| `is_used` | *(Internal)* | `BOOLEAN` | `NOT NULL` | `FALSE` | Đánh dấu mã đã sử dụng hoặc đã bị thu hồi khi hết hạn/gửi mã mới. |
| `created_at` | *(Internal)* | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm phát hành mã (dùng tính cooldown 60s & giới hạn theo giờ). |

---

#### 4.5. Bảng `student_profiles` — Hồ sơ Sinh viên & Quyền riêng tư (Thực thể SRS #2)
* **Mục đích:** Lưu thông tin học vụ do sinh viên tự khai báo (`OPEN-10`) và cài đặt ẩn/hiện thông tin cá nhân (`FR-PROFILE-01..04`).
* **Squad phụ trách chính:** Squad 4 (`TV-07` BE, `TV-08` FE); khởi tạo dòng mặc định khi xác thực OTP thành công ở Squad 2.

| Cột (SQL) | Field JSON (BE↔FE) | Kiểu dữ liệu | Ràng buộc | Mặc định | Mô tả nghiệp vụ & Quy tắc bảo mật |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `user_id` | `userId` | `UUID` | `PK, FK -> users(user_id) ON DELETE CASCADE` | — | Quan hệ `1-1` với bảng `users`. |
| `student_code` | `studentCode` | `VARCHAR(30)` | `UNIQUE, NULL` | `NULL` | Mã số sinh viên tự khai báo (`OPEN-10`). Chuỗi rỗng phải chuẩn hóa về `NULL`. Khi người khác xem hồ sơ, nếu `privacy_settings.show_student_code = false` thì Backend ẩn/lọc trường này (`NFR-SEC-04`). |
| `department_id` | `departmentId` | `UUID` | `FK -> departments(department_id) ON DELETE SET NULL, NULL` | `NULL` | Khoa chủ quản của sinh viên. |
| `major` | `major` | `VARCHAR(150)` | `NULL` | `NULL` | Chuyên ngành học (ví dụ: `'Kỹ thuật Phần mềm'`). |
| `cohort_year` | `cohortYear` | `INT` | `NULL` | `NULL` | Năm nhập học / Khóa tuyển sinh (`1990..2100`, ví dụ `2026`). |
| `bio` | `bio` | `TEXT` | `NULL` | `NULL` | Giới thiệu bản thân & môn học quan tâm ($\le 2000$ ký tự). Ẩn với người xem khác nếu `show_bio = false`. |
| `privacy_settings` | `privacySettings` | `JSONB` | `NOT NULL` | `'{"show_student_code": false, "show_bio": true}'` | Object JSON cấu hình quyền riêng tư. Trong DB lưu key `snake_case`, ra JSON API chuẩn hóa `showStudentCode` & `showBio` (nhận cả 2 chiều khi update). |
| `updated_at` | `updatedAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm cập nhật hồ sơ gần nhất. |

---

#### 4.6. Bảng `user_role_assignments` — Phân quyền Hệ thống & Phạm vi Quản trị (Thực thể SRS #4)
* **Mục đích:** Gán vai trò hệ thống và phạm vi Khoa cho `DepartmentAdmin` hoặc tag hàng đợi cho `Moderator` (`FR-AUTH-05`, `FR-ADMIN-01`, `OPEN-08`, `OPEN-09`).
* **Squad phụ trách chính:** Squad 2 (`TV-03` BE quản lý gán quyền) & Squad 5 (`TV-09` BE RBAC Middleware đọc kiểm tra quyền).

| Cột (SQL) | Field JSON (BE↔FE) | Kiểu dữ liệu | Ràng buộc | Mặc định | Mô tả nghiệp vụ & Truy vết |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `assignment_id` | `assignmentId` | `UUID` | `PK` | `gen_random_uuid()` | Định danh bản ghi phân quyền. |
| `user_id` | `userId` | `UUID` | `FK -> users(user_id) ON DELETE CASCADE, NOT NULL` | — | Người dùng được cấp quyền. |
| `role` | `role` | `system_role_type` | `NOT NULL` | — | `'Student'`, `'Moderator'`, `'DepartmentAdmin'`, hoặc `'SchoolAdmin'`. |
| `department_id` | `departmentId` | `UUID` | `FK -> departments(department_id) ON DELETE CASCADE, NULL` | `NULL` | Bắt buộc khác `NULL` đối với `DepartmentAdmin` (`AC-10`); tùy chọn với `Moderator`; `NULL` với `SchoolAdmin` / `Student`. |
| `assigned_category` | `assignedCategory` | `VARCHAR(100)` | `NULL` | `NULL` | Nhãn loại báo cáo / lô hàng đợi phân công cho `Moderator` (`OPEN-09`). |
| `assigned_by` | `assignedBy` | `UUID` | `FK -> users(user_id) ON DELETE SET NULL, NULL` | `NULL` | `SchoolAdmin` thực hiện cấp quyền. |
| `created_at` | `createdAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm cấp quyền (kèm ràng buộc `UNIQUE(user_id, role, department_id)`). |

---

### Nhóm II — Phòng học tập, Thành viên & Danh sách chờ (Waitlist)

#### 4.7. Bảng `study_groups` — Phòng học tập (Thực thể SRS #5)
* **Mục đích:** Thực thể trung tâm lưu thông tin phòng học, chế độ duyệt, mã mời, giới hạn sĩ số và các mốc thời gian vòng đời 14+7 ngày / lưu trữ 90 ngày.
* **Squad phụ trách chính:** Squad 3 (`TV-05` BE, `TV-06` FE) & Squad 5 (`TV-09` BE, `TV-10` FE duyệt/khóa/lưu trữ/khôi phục/cron).

| Cột (SQL) | Field JSON (BE↔FE) | Kiểu dữ liệu | Ràng buộc | Mặc định | Mô tả nghiệp vụ & Truy vết |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `group_id` | `groupId` | `UUID` | `PK` | `gen_random_uuid()` | Mã định danh phòng học. |
| `name` | `name` | `VARCHAR(200)` | `NOT NULL` | — | Tên phòng học (`3..200` ký tự). |
| `description` | `description` | `TEXT` | `NULL` | `NULL` | Mô tả chi tiết nội dung/lịch trình học nhóm ($\le 2000$ ký tự). |
| `subject_name` | `subjectName` | `VARCHAR(150)` | `NOT NULL` | — | Tên môn học / chủ đề chính (`2..150` ký tự). |
| `group_type` | `groupType` | `VARCHAR(50)` | `NOT NULL` | — | Phân loại phòng (ví dụ: `'Ôn thi'`, `'Đồ án'`, `'Nghiên cứu'`, `'Ngoại ngữ'`). |
| `department_id` | `departmentId` | `UUID` | `FK -> departments(department_id) ON DELETE SET NULL, NULL` | `NULL` | Khoa của phòng học — dùng kiểm tra thẩm quyền duyệt của `DepartmentAdmin` (`OPEN-08`). |
| `major` | `major` | `VARCHAR(150)` | `NULL` | `NULL` | Ngành học liên quan. |
| `purpose` | `purpose` | `TEXT` | `NOT NULL` | — | Mục tiêu học tập cụ thể (`10..1000` ký tự — `FR-GROUP-01`). |
| `purpose_committed` | `purposeCommitted` | `BOOLEAN` | `NOT NULL` | `FALSE` | Cờ xác nhận cam kết sử dụng đúng mục đích học tập (`FR-GROUP-02`, bắt buộc `TRUE`). |
| `privacy` | `privacy` | `group_privacy_type` | `NOT NULL` | `'Public'` | `'Public'` hoặc `'Private'` (`FR-GROUP-08`). |
| `invite_code_hash` | *(Không trả mã gốc; dẫn xuất `hasInviteCode: bool`)* | `TEXT` | `NULL` | `NULL` | Mã mời phòng `'Private'` đã băm `bcrypt` (input request nhận trường `inviteCode`/`invite_code` từ `4..50` ký tự). |
| `max_members` | `maxMembers` | `INT` | `NOT NULL, CHECK (5..30)` | — | Sĩ số thành viên tối đa (`FR-GROUP-09`: `5..30`). |
| `waitlist_limit` | `waitlistLimit` | `INT` | `NOT NULL, CHECK (2..5)` | `5` | Sĩ số hàng đợi chờ tối đa (`OPEN-02`: tối đa 5 người). |
| `require_approval` | `requireApproval` | `BOOLEAN` | `NOT NULL` | `TRUE` | `TRUE`: Bật duyệt bởi Leader/ViceLeader; `FALSE`: Tự động duyệt có điều kiện (`BR-09`, `OPEN-04`). |
| `status` | `status` | `group_status` | `NOT NULL` | `'Pending Approval'` | Trạng thái phòng (`BR-04`, `BR-07`, `BR-12`, `BR-13`). |
| `rejection_reason` | `rejectionReason` | `TEXT` | `NULL` | `NULL` | Lý do từ chối phê duyệt (bắt buộc nhập khi Admin từ chối — `OPEN-08`). |
| `expires_at` | `expiresAt` | `TIMESTAMPTZ` | `NULL` | `NULL` | Ngày kết thúc hoạt động dự kiến (`NULL` nếu không giới hạn thời hạn — `FR-GROUP-11`). |
| `created_by` | `createdBy` | `UUID` | `FK -> users(user_id), NOT NULL` | — | Người gửi yêu cầu tạo phòng (mặc định làm `'Leader'` — `BR-06`). |
| `approved_by` | `approvedBy` | `UUID` | `FK -> users(user_id), NULL` | `NULL` | Admin khoa hoặc Admin trường đã phê duyệt phòng. |
| `last_activity_at` | `lastActivityAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Mốc tương tác hợp lệ gần nhất (tương ứng `last_valid_activity_at` trong SRS — chỉ cập nhật bởi 4 hành động thuộc `OPEN-11`). |
| `inactivity_warned_at` | `inactivityWarnedAt` | `TIMESTAMPTZ` | `NULL` | `NULL` | Thời điểm Cron gửi cảnh báo 14 ngày không tương tác (`FR-LIFE-02`). Reset về `NULL` khi có tương tác mới. |
| `archived_at` | `archivedAt` | `TIMESTAMPTZ` | `NULL` | `NULL` | Thời điểm phòng chuyển sang `'Archived'` (dùng tính hạn bảo toàn dữ liệu & khôi phục $\ge 90$ ngày — `OPEN-12`). |
| `created_at` | `createdAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm tạo phòng. |
| `updated_at` | `updatedAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm cập nhật thông tin phòng gần nhất. |

---

#### 4.8. Bảng `group_memberships` — Thành viên & Chức vụ Nội bộ Phòng (Thực thể SRS #6)
* **Mục đích:** Quản lý tư cách thành viên đang hoạt động (`is_active = TRUE`), chức vụ nội bộ (`Leader`, `ViceLeader`, `Member`), kiểm soát trần 10 nhóm (`BR-03`) và thu hồi quyền tức thì khi rời nhóm (`OPEN-05`).
* **Squad phụ trách chính:** Squad 3 (thêm thành viên khi duyệt/join) & Squad 4 (bổ nhiệm Phó nhóm, chuyển Trưởng nhóm, rời phòng & kế nhiệm `BR-10`).

| Cột (SQL) | Field JSON (BE↔FE) | Kiểu dữ liệu | Ràng buộc | Mặc định | Mô tả nghiệp vụ & Truy vết |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `membership_id` | `membershipId` | `UUID` | `PK` | `gen_random_uuid()` | Định danh bản ghi thành viên. |
| `group_id` | `groupId` | `UUID` | `FK -> study_groups(group_id) ON DELETE CASCADE, NOT NULL` | — | Phòng học tương ứng (ràng buộc `UNIQUE(group_id, user_id)`). |
| `user_id` | `userId` | `UUID` | `FK -> users(user_id) ON DELETE CASCADE, NOT NULL` | — | Người dùng tham gia phòng. |
| `group_role` | `groupRole` | `member_group_role` | `NOT NULL` | `'Member'` | Chức vụ nội bộ: `'Leader'`, `'ViceLeader'`, `'Member'`. |
| `is_active` | `isActive` | `BOOLEAN` | `NOT NULL` | `TRUE` | `TRUE`: Đang trong nhóm; `FALSE`: Đã rời nhóm hoặc bị loại (thu hồi ngay quyền xem chat/file — `OPEN-05`). **Quy tắc đếm trần 10 nhóm (`BR-03`):** Khi sinh viên tạo/xin vào nhóm mới, đếm các phòng `sg.status IN ('Pending Approval', 'Active', 'Full', 'Locked')`; khi Admin phê duyệt phòng đang chờ, đếm `sg.status IN ('Active', 'Full', 'Locked')` để không đếm trùng chính phòng đang duyệt. |
| `joined_at` | `joinedAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm gia nhập — dùng làm tiêu chí thâm niên để chọn người kế nhiệm tự động khi không có `ViceLeader` (`BR-10`: `ORDER BY joined_at ASC`). |
| `left_at` | `leftAt` | `TIMESTAMPTZ` | `NULL` | `NULL` | Thời điểm rời nhóm (`NULL` khi `is_active = TRUE`). |

---

#### 4.9. Bảng `join_requests` — Yêu cầu Tham gia & Hàng đợi Waitlist 24h (Thực thể SRS #7)
* **Mục đích:** Lưu yêu cầu xin gia nhập phòng (khi `require_approval = TRUE`) và danh sách chờ FIFO tối đa 5 người kèm cơ chế giữ chỗ 24 giờ (`BR-08`, `OPEN-02`, `FR-JOIN-06..09`).
* **Squad phụ trách chính:** Squad 3 (`TV-05` BE, `TV-06` FE) & Squad 5 (`TV-09` Cron quét hết hạn giữ chỗ 24h).

| Cột (SQL) | Field JSON (BE↔FE) | Kiểu dữ liệu | Ràng buộc | Mặc định | Mô tả nghiệp vụ & Truy vết |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `request_id` | `requestId` | `UUID` | `PK` | `gen_random_uuid()` | Mã yêu cầu tham gia / bản ghi waitlist. |
| `group_id` | `groupId` | `UUID` | `FK -> study_groups(group_id) ON DELETE CASCADE, NOT NULL` | — | Phòng học được xin vào. |
| `user_id` | `userId` | `UUID` | `FK -> users(user_id) ON DELETE CASCADE, NOT NULL` | — | Sinh viên gửi yêu cầu (phải thỏa `< 10` nhóm tại thời điểm gửi và thời điểm nhận chỗ). |
| `status` | `status` | `join_request_status` | `NOT NULL` | `'Pending'` | `'Pending'`, `'Waitlisted'`, `'Approved'`, `'Rejected'`, `'Cancelled'`, `'Expired'`. |
| `waitlist_position` | `waitlistPosition` | `INT` | `NULL` | `NULL` | Thứ tự xếp hàng FIFO (`1..5`) đối với bản ghi `'Waitlisted'`. |
| `slot_offered_at` | `slotOfferedAt` | `TIMESTAMPTZ` | `NULL` | `NULL` | Thời điểm hệ thống bắt đầu gửi lời mời giữ chỗ khi phòng trống 1 slot (`OPEN-02`). |
| `offer_expires_at` | `offerExpiresAt` | `TIMESTAMPTZ` | `NULL` | `NULL` | Hạn chót giữ chỗ (`slot_offered_at + 24 hours`). Quá hạn này Cron chuyển `status -> 'Expired'` và mời người kế tiếp. |
| `reviewed_by` | `reviewedBy` | `UUID` | `FK -> users(user_id) ON DELETE SET NULL, NULL` | `NULL` | `Leader` hoặc `ViceLeader` đã duyệt/từ chối yêu cầu. |
| `created_at` | `createdAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm gửi yêu cầu. |
| `updated_at` | `updatedAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm chuyển trạng thái gần nhất. |

---

### Nhóm III — Không gian Tương tác Nhóm: Chat, Tài liệu, Lịch rảnh & Video Call Demo

#### 4.10. Bảng `group_messages` — Tin nhắn Chat Nhóm (Thực thể SRS #8)
* **Mục đích:** Lưu trữ bền vững lịch sử chat theo phòng, hỗ trợ xóa mềm trong 15 phút (`OPEN-01`) nhưng giữ bản gốc cho Moderator/Admin tra cứu khi có báo cáo (`FR-CHAT-04..05`).
* **Squad phụ trách chính:** Squad 4 (`TV-07` BE, `TV-08` FE).

| Cột (SQL) | Field JSON (BE↔FE) | Kiểu dữ liệu | Ràng buộc | Mặc định | Mô tả nghiệp vụ & Quy tắc bảo mật |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `message_id` | `messageId` | `UUID` | `PK` | `gen_random_uuid()` | Mã định danh tin nhắn. |
| `group_id` | `groupId` *(Socket: `roomId`)* | `UUID` | `FK -> study_groups(group_id) ON DELETE CASCADE, NOT NULL` | — | Phòng học chứa tin nhắn. Gửi tin nhắn mới cập nhật `study_groups.last_activity_at` (`OPEN-11`). |
| `sender_id` | `senderId` | `UUID` | `FK -> users(user_id), NOT NULL` | — | Thành viên gửi tin nhắn. |
| `content` | `content` | `TEXT` | `NOT NULL` | — | Nội dung tin nhắn ($\le 2000$ ký tự). **Quy tắc bảo mật:** Nếu `is_deleted = TRUE`, API trả cho thành viên thường phải thay `content = null` (UI hiện *"Tin nhắn đã được thu hồi"*); chỉ trả nội dung gốc cho API kiểm duyệt của `Moderator`/`Admin` (`FR-CHAT-05`). |
| `is_deleted` | `isDeleted` | `BOOLEAN` | `NOT NULL` | `FALSE` | Cờ xóa mềm (`Soft-delete`). Chỉ người gửi được bật trong $\le 15$ phút từ `created_at` (`BR-11`). |
| `deleted_at` | `deletedAt` | `TIMESTAMPTZ` | `NULL` | `NULL` | Thời điểm thu hồi tin nhắn. |
| `created_at` | `createdAt` *(Socket: `timestamp`)* | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm gửi tin nhắn. |

---

#### 4.11. Bảng `group_files` — Tài liệu Học tập Trong Phòng (Thực thể SRS #9)
* **Mục đích:** Lưu metadata tài liệu chia sẻ trong nhóm, kiểm soát xóa mềm trong 24 giờ (khi chưa duyệt cấp quyền tải) và chặn lộ URL tĩnh công khai (`BR-11`, `BR-14`, `OPEN-01`, `NFR-SEC-03`).
* **Squad phụ trách chính:** Squad 3 (`TV-05` BE, `TV-06` FE) phối hợp module upload bảo mật của `TV-07`.

| Cột (SQL) | Field JSON (BE↔FE) | Kiểu dữ liệu | Ràng buộc | Mặc định | Mô tả nghiệp vụ & Quy tắc bảo mật |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `file_id` | `fileId` | `UUID` | `PK` | `gen_random_uuid()` | Mã định danh tài liệu. |
| `group_id` | `groupId` | `UUID` | `FK -> study_groups(group_id) ON DELETE CASCADE, NOT NULL` | — | Phòng học chứa tài liệu. Tải lên tài liệu mới reset mốc 14 ngày (`OPEN-11`). |
| `owner_id` | `ownerId` | `UUID` | `FK -> users(user_id), NOT NULL` | — | Chủ sở hữu tệp — người duy nhất có quyền duyệt/từ chối/thu hồi `file_download_requests` (`FR-FILE-05`). |
| `file_name` | `fileName` | `VARCHAR(255)` | `NOT NULL` | — | Tên tệp hiển thị gốc (ví dụ: `'De_cuong_CTDL_HK1.pdf'`). |
| `mime_type` | `mimeType` | `VARCHAR(100)` | `NOT NULL` | — | Kiểu MIME đã xác thực magic bytes trong `upload_security.py` (`jpg/jpeg`, `png`, `webp`, `pdf`, `docx`; nếu mở rộng `pptx` ở Sprint 3 phải bổ sung OOXML signature check). |
| `file_size_bytes` | `fileSizeBytes` | `BIGINT` | `NOT NULL` | — | Dung lượng tệp tính bằng byte (giới hạn `MAX_FILE_SIZE_BYTES = 5MB` tại `upload_security.py`; vượt ngưỡng trả `413 FILE_TOO_LARGE`). |
| `storage_key` | *(Không bao giờ trả trực tiếp ra list API)* | `TEXT` | `NOT NULL` | — | Khóa định danh lưu trữ riêng tư (file path ngoài web root hoặc Cloudinary private key). Mọi thao tác xem trước/tải về bắt buộc đi qua endpoint `/preview` và `/download` có kiểm tra JWT & `group_memberships.is_active` (`NFR-SEC-03`). |
| `is_deleted` | `isDeleted` | `BOOLEAN` | `NOT NULL` | `FALSE` | Cờ xóa mềm (`BR-11`: chỉ cho xóa khi `NOW() - created_at <= 24h` VÀ chưa có bản ghi `file_download_requests` nào ở trạng thái `'Approved'`). |
| `deleted_at` | `deletedAt` | `TIMESTAMPTZ` | `NULL` | `NULL` | Thời điểm chủ sở hữu xóa mềm tài liệu. |
| `created_at` | `createdAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm đăng tải tài liệu. |

---

#### 4.12. Bảng `file_download_requests` — Yêu cầu Xin Tải Tài liệu Gốc (Thực thể SRS #10)
* **Mục đích:** Thực thi quy tắc kiểm soát tải tệp gốc phải được chủ sở hữu phê duyệt (`BR-14`, `FR-FILE-04..07`).
* **Squad phụ trách chính:** Squad 3 (`TV-05` BE, `TV-06` FE).

| Cột (SQL) | Field JSON (BE↔FE) | Kiểu dữ liệu | Ràng buộc | Mặc định | Mô tả nghiệp vụ & Truy vết |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `download_req_id` | `downloadReqId` | `UUID` | `PK` | `gen_random_uuid()` | Định danh yêu cầu xin tải tệp. |
| `file_id` | `fileId` | `UUID` | `FK -> group_files(file_id) ON DELETE CASCADE, NOT NULL` | — | Tệp tài liệu được yêu cầu tải. |
| `requester_id` | `requesterId` | `UUID` | `FK -> users(user_id) ON DELETE CASCADE, NOT NULL` | — | Thành viên gửi yêu cầu tải. |
| `status` | `status` | `download_request_status` | `NOT NULL` | `'Pending'` | `'Pending'`, `'Approved'`, `'Rejected'`, `'Revoked'`, `'Expired'`. Khi thành viên rời nhóm, các quyền tải `'Pending'`/`'Approved'` trong phòng bị chuyển sang `'Revoked'` (`OPEN-05`). |
| `decided_by` | `decidedBy` | `UUID` | `FK -> users(user_id) ON DELETE SET NULL, NULL` | `NULL` | Chủ sở hữu tệp (`owner_id`) ra quyết định. |
| `expires_at` | `expiresAt` | `TIMESTAMPTZ` | `NULL` | `NULL` | Thời điểm hết hạn quyền tải (nếu áp dụng cấp quyền có thời hạn). |
| `created_at` | `createdAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm gửi yêu cầu tải. |
| `updated_at` | `updatedAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm duyệt / thu hồi / cập nhật gần nhất. |

---

#### 4.13. Bảng `availability_slots` — Lịch Rảnh Thành viên Trong Nhóm (Thực thể SRS #11)
* **Mục đích:** Lưu các khung giờ rảnh hàng tuần của từng thành viên để tổng hợp và highlight khung giờ học chung tối ưu (`FR-TIME-01..04`).
* **Squad phụ trách chính:** Squad 5 (`TV-09` BE, `TV-10` FE).

| Cột (SQL) | Field JSON (BE↔FE) | Kiểu dữ liệu | Ràng buộc | Mặc định | Mô tả nghiệp vụ & Truy vết |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `slot_id` | `slotId` | `UUID` | `PK` | `gen_random_uuid()` | Định danh khung giờ rảnh. |
| `group_id` | `groupId` | `UUID` | `FK -> study_groups(group_id) ON DELETE CASCADE, NOT NULL` | — | Phòng học tương ứng. Cập nhật có thay đổi thực chất sẽ reset mốc 14 ngày (`OPEN-11`). |
| `user_id` | `userId` | `UUID` | `FK -> users(user_id) ON DELETE CASCADE, NOT NULL` | — | Thành viên đăng ký khung giờ rảnh. |
| `day_of_week` | `dayOfWeek` | `SMALLINT` | `NOT NULL, CHECK (0..6)` | — | Thứ trong tuần: `0` = Chủ nhật, `1` = Thứ Hai, ..., `6` = Thứ Bảy. |
| `start_time` | `startTime` | `TIME` | `NOT NULL` | — | Giờ bắt đầu (định dạng JSON `"HH:MM"`, ví dụ `"08:00"`). |
| `end_time` | `endTime` | `TIME` | `NOT NULL, CHECK (end_time > start_time)` | — | Giờ kết thúc (định dạng JSON `"HH:MM"`, ví dụ `"10:00"`). |
| `updated_at` | `updatedAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm cập nhật lịch rảnh. |

---

#### 4.14. Bảng `simulated_meetings` — Phiên Video Call Mô phỏng (Thực thể SRS #16)
* **Mục đích:** Lưu trạng thái và thời lượng phiên họp trực tuyến mô phỏng trong phòng học (`FR-CALL-01..04`, `BR-16`, `AC-12`).
* **Squad phụ trách chính:** Squad 5 (`TV-09` BE, `TV-10` FE) / tích hợp trong giao diện không gian phòng với Squad 4.

| Cột (SQL) | Field JSON (BE↔FE) | Kiểu dữ liệu | Ràng buộc | Mặc định | Mô tả nghiệp vụ & Truy vết |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `meeting_id` | `meetingId` | `UUID` | `PK` | `gen_random_uuid()` | Mã phiên họp mô phỏng. |
| `group_id` | `groupId` | `UUID` | `FK -> study_groups(group_id) ON DELETE CASCADE, NOT NULL` | — | Phòng học tổ chức phiên họp. |
| `title` | `title` | `VARCHAR(200)` | `NOT NULL` | — | Tiêu đề buổi họp nhóm (ví dụ: `'Ôn tập Đồ thị & Quy hoạch động'`). |
| `created_by` | `createdBy` | `UUID` | `FK -> users(user_id), NOT NULL` | — | Thành viên khởi tạo phiên họp. |
| `status` | `status` | `meeting_status` | `NOT NULL` | `'In Progress'` | `'Scheduled'`, `'In Progress'`, `'Ended'`. |
| `started_at` | `startedAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm bắt đầu (dùng đồng bộ đồng hồ đếm thời lượng trên UI — `FR-CALL-03`). |
| `ended_at` | `endedAt` | `TIMESTAMPTZ` | `NULL` | `NULL` | Thời điểm kết thúc phiên họp. |

---

### Nhóm IV — Đánh giá Đóng góp 50/50, Kiểm duyệt Báo cáo, Thông báo & Nhật ký Hệ thống

#### 4.15. Bảng `contribution_metrics` — Chỉ số Đóng góp Tổng hợp 50/50 (Thực thể SRS #12)
* **Mục đích:** Tổng hợp 3 chỉ số hoạt động hệ thống (chiếm 50% trọng số) và điểm trung bình đánh giá thành viên (50% trọng số) thành `final_score` trên thang `0.00..5.00` (hoặc quy đổi thang 100 kèm nhãn đóng góp) (`BR-15`, `OPEN-06`, `OPEN-07`).
* **Squad phụ trách chính:** Squad 2 (`TV-03` BE, `TV-04` FE).

| Cột (SQL) | Field JSON (BE↔FE) | Kiểu dữ liệu | Ràng buộc | Mặc định | Mô tả nghiệp vụ & Quy tắc hiển thị |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `metric_id` | `metricId` | `UUID` | `PK` | `gen_random_uuid()` | Định danh bản ghi thống kê đóng góp. |
| `group_id` | `groupId` | `UUID` | `FK -> study_groups(group_id) ON DELETE CASCADE, NOT NULL` | — | Phòng học (ràng buộc `UNIQUE(group_id, user_id)`). |
| `user_id` | `userId` | `UUID` | `FK -> users(user_id) ON DELETE CASCADE, NOT NULL` | — | Thành viên được tính điểm. |
| `valid_messages_cnt` | `validMessagesCnt` | `INT` | `NOT NULL` | `0` | Tổng số tin nhắn thảo luận hợp lệ (không tính tin đã xóa mềm). |
| `files_uploaded_cnt` | `filesUploadedCnt` | `INT` | `NOT NULL` | `0` | Tổng số tài liệu học tập chia sẻ hợp lệ. |
| `schedule_updates_cnt` | `scheduleUpdatesCnt` | `INT` | `NOT NULL` | `0` | Số lần tham gia cập nhật lịch rảnh nhóm. |
| `system_score` | `systemScore` | `NUMERIC(5,2)` | `NOT NULL` | `0.00` | Điểm tín hiệu hệ thống quy chuẩn thang `0.00..5.00`. |
| `peer_score` | `peerScore` | `NUMERIC(5,2)` | `NOT NULL` | `0.00` | Điểm trung bình cộng từ bảng `member_reviews` (`0.00..5.00`). |
| `final_score` | `finalScore` | `NUMERIC(5,2)` | `NOT NULL` | `0.00` | Công thức chuẩn `OPEN-06`: $0.5 \times \text{system\_score} + 0.5 \times \text{peer\_score}$ (nếu chưa có đánh giá thành viên thì dùng quy tắc khởi tạo thống nhất và gắn nhãn như `'Tích cực'`, `'Đóng góp tốt'`, `'Cần cố gắng'`). |
| `updated_at` | `updatedAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm tính toán lại điểm gần nhất. |

---

#### 4.16. Bảng `member_reviews` — Đánh giá Đóng góp Giữa Thành viên (Thực thể SRS #13)
* **Mục đích:** Lưu phiếu chấm điểm `1..5` giữa các thành viên cùng nhóm, đảm bảo chống tự chấm bản thân và khóa ẩn danh danh tính người chấm (`BR-15`, `OPEN-07`, `NFR-SEC-04`).
* **Squad phụ trách chính:** Squad 2 (`TV-03` BE, `TV-04` FE).

| Cột (SQL) | Field JSON (BE↔FE) | Kiểu dữ liệu | Ràng buộc | Mặc định | Mô tả nghiệp vụ & Quy tắc bảo mật |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `review_id` | `reviewId` | `UUID` | `PK` | `gen_random_uuid()` | Mã định danh phiếu đánh giá. |
| `group_id` | `groupId` | `UUID` | `FK -> study_groups(group_id) ON DELETE CASCADE, NOT NULL` | — | Phòng học nơi hai thành viên cùng hoạt động (`UNIQUE(group_id, reviewer_id, reviewee_id)`). |
| `reviewer_id` | *(ẨN DANH — Cấm trả ra cho Student/Leader)* | `UUID` | `FK -> users(user_id) ON DELETE CASCADE, NOT NULL` | — | Người chấm điểm (`CHECK (reviewer_id <> reviewee_id)`). **Chỉ `Moderator`/`Admin` mới được truy vết trong luồng điều tra khiếu nại `FR-RATE-06`.** |
| `reviewee_id` | `revieweeId` | `UUID` | `FK -> users(user_id) ON DELETE CASCADE, NOT NULL` | — | Thành viên được chấm điểm. |
| `score` | `score` | `SMALLINT` | `NOT NULL, CHECK (1..5)` | — | Điểm tổng quát từ `1` đến `5` sao. |
| `criteria_detail` | `criteriaDetail` | `JSONB` | `NULL` | `NULL` | Chi tiết điểm theo tiêu chí (ví dụ: `{"participation": 5, "sharing": 4, "punctuality": 5}`). |
| `comment` | `comment` | `TEXT` | `NULL` | `NULL` | Nhận xét góp ý (tùy chọn, ẩn tên người viết). |
| `created_at` | `createdAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm gửi/cập nhật đánh giá (dùng kiểm tra cooldown chống spam — `FR-RATE-04`). |

---

#### 4.17. Bảng `reports` — Báo cáo Vi phạm & Khiếu nại (Thực thể SRS #14)
* **Mục đích:** Lưu báo cáo vi phạm từ người dùng gắn tag Khoa tự động để đẩy vào hàng đợi kiểm duyệt & chuyển cấp (`FR-REPORT-01..06`, `OPEN-09`).
* **Squad phụ trách chính:** Squad 2 (API người dùng gửi báo cáo) & Squad 5 (API hàng đợi kiểm duyệt & chuyển cấp `Escalated`).

| Cột (SQL) | Field JSON (BE↔FE) | Kiểu dữ liệu | Ràng buộc | Mặc định | Mô tả nghiệp vụ & Truy vết |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `report_id` | `reportId` | `UUID` | `PK` | `gen_random_uuid()` | Mã báo cáo vi phạm. |
| `reporter_id` | `reporterId` | `UUID` | `FK -> users(user_id), NOT NULL` | — | Người gửi báo cáo. |
| `target_type` | `targetType` | `report_target_type` | `NOT NULL` | — | `'User'`, `'Message'`, `'File'`, `'Group'`, hoặc `'Review'`. |
| `target_id` | `targetId` | `UUID` | `NOT NULL` | — | UUID của đối tượng bị báo cáo (đa hình theo `target_type`). |
| `department_id` | `departmentId` | `UUID` | `FK -> departments(department_id) ON DELETE SET NULL, NULL` | `NULL` | Tag Khoa tự động suy ra từ phòng/người dùng liên quan (`FR-REPORT-02`, `OPEN-09`). |
| `reason` | `reason` | `VARCHAR(150)` | `NOT NULL` | — | Phân loại lý do vi phạm (ví dụ: `'Spam / Quảng cáo'`, `'Tài liệu sai mục đích'`, `'Ngôn từ không phù hợp'`, `'Khiếu nại điểm đánh giá'`). |
| `description` | `description` | `TEXT` | `NULL` | `NULL` | Mô tả bằng chứng chi tiết từ người báo cáo. |
| `status` | `status` | `report_status` | `NOT NULL` | `'New'` | `'New'`, `'In Review'`, `'Escalated'`, `'Resolved'`, `'Rejected'`. |
| `assigned_to` | `assignedTo` | `UUID` | `FK -> users(user_id) ON DELETE SET NULL, NULL` | `NULL` | Moderator / Admin khoa / Admin trường đang thụ lý báo cáo. |
| `resolution_note` | `resolutionNote` | `TEXT` | `NULL` | `NULL` | Kết luận xử lý cuối cùng. |
| `created_at` | `createdAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm tạo báo cáo. |
| `updated_at` | `updatedAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm cập nhật trạng thái gần nhất. |

---

#### 4.18. Bảng `moderation_actions` — Lịch sử Xử lý Kiểm duyệt & Chuyển cấp (Thực thể SRS #15)
* **Mục đích:** Lưu vết từng bước chuyển trạng thái của một báo cáo (`CLAIM`, `ESCALATE`, `RESOLVE`, `REJECT`) (`FR-REPORT-05..06`, `AC-11`).
* **Squad phụ trách chính:** Squad 5 (`TV-09` BE, `TV-10` FE).

| Cột (SQL) | Field JSON (BE↔FE) | Kiểu dữ liệu | Ràng buộc | Mặc định | Mô tả nghiệp vụ & Truy vết |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `action_id` | `actionId` | `UUID` | `PK` | `gen_random_uuid()` | Định danh bước xử lý kiểm duyệt. |
| `report_id` | `reportId` | `UUID` | `FK -> reports(report_id) ON DELETE CASCADE, NOT NULL` | — | Báo cáo được tác động. |
| `actor_id` | `actorId` | `UUID` | `FK -> users(user_id), NOT NULL` | — | `Moderator`, `DepartmentAdmin` hoặc `SchoolAdmin` thực hiện bước này. |
| `action_type` | `actionType` | `VARCHAR(50)` | `NOT NULL` | — | Mã hành động chuẩn: `'CLAIM'`, `'ESCALATE_TO_DEPARTMENT'`, `'ESCALATE_TO_SCHOOL'`, `'RESOLVE'`, `'REJECT'`. |
| `note` | `note` | `TEXT` | `NULL` | `NULL` | Ghi chú phân tích / lý do chuyển cấp hoặc kết luận. |
| `created_at` | `createdAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm thực hiện hành động. |

---

#### 4.19. Bảng `notifications` — Thông báo Hệ thống Trong Ứng dụng (Thực thể SRS #17)
* **Mục đích:** Gửi thông báo kịp thời cho người dùng khi duyệt/từ chối phòng, mời giữ chỗ Waitlist 24h, có yêu cầu tải file, cảnh báo 14 ngày không tương tác hoặc kết quả báo cáo (`BR-17`).
* **Squad phụ trách chính:** Squad 4 (`TV-07` BE, `TV-08` FE cung cấp API đọc/đánh dấu đã đọc); mọi Squad khác ghi (`INSERT`) thông báo khi phát sinh sự kiện nghiệp vụ.

| Cột (SQL) | Field JSON (BE↔FE) | Kiểu dữ liệu | Ràng buộc | Mặc định | Mô tả nghiệp vụ & Truy vết |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `notification_id` | `notificationId` | `UUID` | `PK` | `gen_random_uuid()` | Định danh thông báo. |
| `user_id` | `userId` | `UUID` | `FK -> users(user_id) ON DELETE CASCADE, NOT NULL` | — | Người dùng nhận thông báo. |
| `title` | `title` | `VARCHAR(200)` | `NOT NULL` | — | Tiêu đề ngắn gọn của thông báo. |
| `body` | `body` | `TEXT` | `NOT NULL` | — | Nội dung chi tiết thông báo (kèm lý do từ chối/khóa nếu có). |
| `link_url` | `linkUrl` | `TEXT` | `NULL` | `NULL` | Đường dẫn điều hướng nội bộ Frontend. **Lưu ý đồng bộ:** Chuẩn hóa thống nhất về `'/rooms/{groupId}'` khớp React Router `App.jsx` (hiện `admin_groups/service.py` đang sinh `'/groups/{groupId}'`, FE cần hỗ trợ redirect hoặc đồng bộ ở Sprint 2). |
| `is_read` | `isRead` | `BOOLEAN` | `NOT NULL` | `FALSE` | Trạng thái đã đọc (`FALSE` = chưa đọc). |
| `created_at` | `createdAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Thời điểm tạo thông báo. |

---

#### 4.20. Bảng `audit_logs` — Nhật ký Kiểm toán Hệ thống Bất biến (Thực thể SRS #18)
* **Mục đích:** Ghi nhận bất biến (chỉ `INSERT`, cấm `UPDATE`/`DELETE`) 100% thao tác quản trị và thay đổi trạng thái trọng yếu trên toàn hệ thống (`NFR-AUD-01`, `BR-17`, `FR-ADMIN-09`).
* **Squad phụ trách chính:** Squad 4 (`TV-07` BE, `TV-08` FE xây dựng API & UI tra cứu `AuditLog`); cả 4 Squad bắt buộc `INSERT` log khi thực hiện thao tác quản trị.

| Cột (SQL) | Field JSON (BE↔FE) | Kiểu dữ liệu | Ràng buộc | Mặc định | Mô tả nghiệp vụ & Truy vết |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `log_id` | `logId` | `UUID` | `PK` | `gen_random_uuid()` | Định danh bản ghi nhật ký. |
| `actor_id` | `actorId` | `UUID` | `FK -> users(user_id) ON DELETE SET NULL, NULL` | `NULL` | Người thực hiện thao tác (`NULL` nếu do tiến trình tự động `System Cron` thực thi). |
| `action` | `action` | `VARCHAR(100)` | `NOT NULL` | — | Mã hành động chuẩn `UPPER_SNAKE_CASE` (ví dụ: `'GROUP_CREATE_REQUESTED'`, `'APPROVE_GROUP'`, `'REJECT_GROUP'`, `'LOCK_GROUP'`, `'ARCHIVE_GROUP'`, `'RESTORE_GROUP'`, `'SUSPEND_USER'`, `'ASSIGN_ROLE'`, `'ESCALATE_REPORT'`). |
| `entity_type` | `entityType` | `VARCHAR(50)` | `NOT NULL` | — | Loại thực thể bị tác động (`'study_groups'`, `'users'`, `'reports'`, `'system_configs'`, ...). |
| `entity_id` | `entityId` | `UUID` | `NULL` | `NULL` | Khóa chính UUID của bản ghi bị tác động. |
| `reason` | `reason` | `TEXT` | `NULL` | `NULL` | Lý do thực hiện thao tác (bắt buộc với từ chối, khóa, giải tán, khóa tài khoản). |
| `metadata` | `metadata` | `JSONB` | `NULL` | `NULL` | Dữ liệu ngữ cảnh trước/sau thay đổi (ví dụ: `{"previousStatus": "Pending Approval", "newStatus": "Active", "departmentId": "..."}`). |
| `created_at` | `createdAt` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Dấu thời gian ghi nhận sự kiện. |

---

## 5. Danh mục Chỉ mục (`Indexes`) & Dữ liệu Cấu hình Mặc định (`system_configs`)

### 5.1. Danh mục 8 Indexes Tối ưu Truy vấn (Đã khởi tạo trong `001_init_schema.sql`)

| Tên Index | Bảng | Biểu thức Cột | Truy vấn được tối ưu hóa |
| :--- | :--- | :--- | :--- |
| `idx_email_otps_user_id` | `email_otps` | `(user_id, created_at DESC)` | Lấy OTP mới nhất & đếm số lần gửi OTP trong 1 giờ qua (`Squad 2`). |
| `idx_groups_search` | `study_groups` | `(status, department_id, subject_name)` | Tìm kiếm & lọc danh sách phòng `Active` theo Khoa/Môn (`Squad 3`, `Squad 5`). |
| `idx_groups_inactivity` | `study_groups` | `(status, last_activity_at)` | Cron job quét hàng ngày các phòng quá 14 ngày / 21 ngày không tương tác (`Squad 5`). |
| `idx_memberships_user_active` | `group_memberships` | `(user_id, is_active)` | Đếm nhanh số nhóm đang hoạt động của sinh viên để chặn trần 10 nhóm (`BR-03`). |
| `idx_join_requests_group_status` | `join_requests` | `(group_id, status, waitlist_position)` | Lấy danh sách chờ duyệt & lấy người đầu hàng đợi Waitlist FIFO (`Squad 3`, `Squad 5`). |
| `idx_messages_group_time` | `group_messages` | `(group_id, created_at DESC)` | Phân trang lịch sử tin nhắn chat mới nhất theo phòng (`Squad 4`). |
| `idx_reports_queue` | `reports` | `(status, department_id, assigned_to)` | Lọc hàng đợi báo cáo vi phạm theo trạng thái, tag Khoa & người xử lý (`Squad 5`). |
| `idx_notifications_user_unread` | `notifications` | `(user_id, is_read, created_at DESC)` | Hiển thị nhanh danh sách thông báo chưa đọc trên chuông thông báo (`Squad 4`). |

### 5.2. Bảng 9 Tham số Nghiệp vụ Mặc định trong `system_configs`

| `config_key` | Giá trị mặc định | Kiểu ép tại BE | Quy tắc SRS v0.3 tham chiếu |
| :--- | :--- | :---: | :--- |
| `allowed_email_domains` | `student.hcmus.edu.vn,hcmus.edu.vn` | `list[str]` | `BR-01`, `OPEN-10` — Danh sách domain email trường hợp lệ. |
| `max_active_groups_per_student` | `10` | `int` | `BR-03`, `AC-03` — Trần số nhóm hoạt động tối đa mỗi sinh viên. |
| `default_waitlist_limit` | `5` | `int` | `BR-08`, `OPEN-02` — Số lượng tối đa người trong danh sách chờ mỗi phòng. |
| `waitlist_hold_hours` | `24` | `int` | `BR-08`, `OPEN-02` — Thời gian giữ chỗ (giờ) khi gửi lời mời từ Waitlist. |
| `message_delete_window_minutes` | `15` | `int` | `BR-11`, `OPEN-01` — Thời hạn tối đa (phút) cho phép xóa mềm tin nhắn chat. |
| `file_delete_window_hours` | `24` | `int` | `BR-11`, `OPEN-01` — Thời hạn tối đa (giờ) cho phép xóa mềm tài liệu (chưa cấp tải). |
| `inactivity_warning_days` | `14` | `int` | `BR-12`, `OPEN-11` — Số ngày không tương tác hợp lệ trước khi gửi cảnh báo. |
| `inactivity_archive_grace_days` | `7` | `int` | `BR-12`, `AC-09` — Số ngày ân hạn sau cảnh báo trước khi tự động chuyển `Archived`. |
| `archived_retention_days` | `90` | `int` | `BR-13`, `OPEN-12` — Số ngày tối thiểu lưu giữ dữ liệu phòng `Archived` để hỗ trợ khôi phục. |

---

## 6. Ma trận Phân quyền Thao tác Bảng CSDL theo 4 Squad Phát triển

Bảng dưới đây giúp 4 Backend Devs (`TV-03`, `TV-05`, `TV-07`, `TV-09`) phân định rõ quyền `READ` (`R`) và `WRITE` (`W` = `INSERT`/`UPDATE`) trên từng bảng để không giẫm chân logic SQL của nhau:

| Bảng CSDL | Squad 2 (`TV-03` / `TV-04`)<br>*Auth, Users, Rate, Report* | Squad 3 (`TV-05` / `TV-06`)<br>*Groups, Join/Waitlist, Files* | Squad 4 (`TV-07` / `TV-08`)<br>*Profile, Member, Chat, Noti, Audit* | Squad 5 (`TV-09` / `TV-10`)<br>*RBAC, Admin Group, Mod, Schedule, Call, Cron* |
| :--- | :---: | :---: | :---: | :---: |
| `system_configs` | R | R | R | **R / W** |
| `departments` | R | R | R | R |
| `users` | **R / W** | R | **R / W** *(name, avatar)* | R |
| `email_otps` | **R / W** | — | — | — |
| `student_profiles` | W *(init row)* | R | **R / W** | R |
| `user_role_assignments` | **R / W** | — | R | **R** *(RBAC middleware)* |
| `study_groups` | R | **R / W** *(create, edit, full/active, last_activity)* | **R / W** *(archive khi member cuối rời, last_activity)* | **R / W** *(approve, reject, lock, archive, restore, last_activity)* |
| `group_memberships` | R | **R / W** *(join/waitlist accept)* | **R / W** *(role, transfer, leave)* | **R / W** *(RBAC check, approve/reject room)* |
| `join_requests` | — | **R / W** | **R / W** *(mời slot đầu khi có người rời phòng)* | **R / W** *(Cron expire 24h & mời người kế tiếp)* |
| `group_messages` | R *(đếm metric)* | — | **R / W** | R *(xem bằng chứng report)* |
| `group_files` | R *(đếm metric)* | **R / W** | R | R *(xem bằng chứng report)* |
| `file_download_requests` | — | **R / W** | W *(revoke khi rời nhóm)* | — |
| `availability_slots` | R *(đếm metric)* | — | — | **R / W** |
| `simulated_meetings` | — | — | R *(hiển thị banner trong phòng)* | **R / W** |
| `contribution_metrics` | **R / W** | — | R *(nhãn đóng góp trên hồ sơ)* | R |
| `member_reviews` | **R / W** | — | — | R *(điều tra khiếu nại)* |
| `reports` | **R / W** *(tạo & xem của tôi)* | — | R *(KPI Dashboard)* | **R / W** *(xử lý & chuyển cấp)* |
| `moderation_actions` | — | — | — | **R / W** |
| `notifications` | W | W | **R / W** *(API đọc/đánh dấu)* | W |
| `audit_logs` | W | W | **R / W** *(API tra cứu)* | W |
