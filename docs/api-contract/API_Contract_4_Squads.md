# ĐẶC TẢ API CONTRACT ĐỒNG BỘ BE ↔ FE CHO 4 SQUAD — STUDYCONNECT (SRS v0.3)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Dự án** | University Learning Community (StudyConnect — MVP) |
| **Mã Task** | `T-11` (Sprint 2 — Đồng bộ API Contract toàn dự án) |
| **Người biên soạn** | Trần Nguyễn Thanh Quý (`TV-01` – BA / PM, Squad 1) |
| **Người phê duyệt đối ứng** | Ngô Mỹ Khánh Băng (`TV-02` – UI/UX Designer, Squad 1) |
| **Phạm vi áp dụng** | **4 Squad Phát triển** (`Squad 2`, `Squad 3`, `Squad 4`, `Squad 5`) — 4 Backend Devs & 4 Frontend Devs |
| **Tệp đi kèm** | [`Data_Dictionary.md`](./Data_Dictionary.md) · [`openapi.yaml`](./openapi.yaml) · [`StudyConnect_Postman_Collection.json`](./StudyConnect_Postman_Collection.json) |

---

## 1. Quy chuẩn Giao thức Chung (BE ↔ FE Synchronization Contract)

### 1.1. Địa chỉ Máy chủ & Xác thực Phiên (JWT Bearer)
- **Base URL Local Dev:** `http://localhost:8000` (cấu hình qua biến môi trường Frontend `VITE_API_BASE_URL=http://localhost:8000`).
- **Tiền tố REST API:** `/api/...` (ngoại trừ liveness probe `GET /health` và kênh realtime `Socket.IO` tại `/socket.io`).
- **Cơ chế Xác thực (`NFR-SEC-02`):**
  - Header bắt buộc cho các endpoint cần đăng nhập: `Authorization: Bearer <access_token>`
  - Key lưu trữ thống nhất trên trình duyệt Frontend (`localStorage`):
    - Access Token: `studyconnect_access_token` *(đã đồng bộ giữa `authApi.js`, `adminRoomApi.js` và `profileService.ts`)*
    - Thông tin User tóm tắt: `studyconnect_user`
  - Cấu trúc Payload bên trong JWT (`HS256`, TTL mặc định `60` phút):
    ```json
    {
      "sub": "550e8400-e29b-41d4-a716-446655440000",
      "email": "24120001@student.hcmus.edu.vn",
      "role": "Student",
      "iat": 1797480000,
      "exp": 1797483600
    }
    ```

### 1.2. Cấu trúc JSON Envelope Thống nhất (Khớp 100% `error_handler.py`)

Mọi HTTP Response từ Backend **bắt buộc** bọc trong cấu trúc Envelope chuẩn dưới đây:

1. **Thành công (`200 OK`, `201 Created`):**
   ```json
   {
     "success": true,
     "message": "Mô tả kết quả tiếng Việt thân thiện cho UI Toast",
     "data": {}
   }
   ```
2. **Danh sách có phân trang (`200 OK`):**
   ```json
   {
     "success": true,
     "message": "Lấy danh sách thành công.",
     "data": {
       "items": [],
       "pagination": {
         "page": 1,
         "limit": 12,
         "total": 45
       }
     }
   }
   ```
3. **Lỗi Nghiệp vụ hoặc Xác thực Dữ liệu (`400`, `401`, `403`, `404`, `409`, `413`, `429`, `500`, `502`, `503`):**
   ```json
   {
     "success": false,
     "errorCode": "MAX_GROUPS_REACHED",
     "message": "Bạn đã đạt giới hạn tối đa 10 nhóm đang hoạt động.",
     "details": [
       {
         "field": "body.max_members",
         "message": "Input should be less than or equal to 30",
         "type": "less_than_equal"
       }
     ]
   }
   ```
   *(Trường `details` chỉ xuất hiện khi lỗi `400 INVALID_REQUEST` do Pydantic `RequestValidationError` sinh ra).*

---

## 2. Bảng Đối chiếu & Xử lý Điểm lệch BE ↔ FE & Nội bộ BE sau Sprint 1

> [!WARNING]
> Qua kiểm toán chéo toàn bộ mã nguồn thực tế trên nhánh `develop`, có **8 điểm xung đột / lệch chuẩn giữa Backend và Frontend (cũng như nội bộ giữa các module BE)** phát sinh sau Sprint 1. Toàn bộ 4 Squad thực hiện đồng bộ theo đúng quyết định chuẩn dưới đây ngay đầu Sprint 2:

| STT | Squad liên quan | Hiện trạng Backend (`develop`) | Hiện trạng Frontend / Hệ thống (`develop`) | Quyết định Đồng bộ Chuẩn (`T-11`) |
| :---: | :---: | :--- | :--- | :--- |
| **1** | **Squad 2 ↔ Squad 5**<br>(`TV-03` & `TV-09`) | `auth/service.py` & `auth/dependencies.py` ký/giải mã JWT bằng **`settings.jwt_secret_key`** (`JWT_SECRET_KEY`). | `middlewares/rbac.py` (dùng bởi `/api/admin/study-groups`) lại đọc **`settings.jwt_secret`** (`JWT_SECRET` đang để trống trong `.env.example`) $\rightarrow$ Gọi API Admin bằng Bearer JWT thật sẽ lỗi `401 INVALID_TOKEN`. | **BE (`TV-09`)** cập nhật `rbac.py` dùng `(settings.jwt_secret or settings.jwt_secret_key)` và đồng bộ `.env.example` chỉ dùng chung 1 khóa ký HS256 duy nhất. |
| **2** | **Squad 4**<br>(`TV-08` FE) | `students/schemas.py` giới hạn `student_code` tối đa `30` ký tự (`VARCHAR(30)`). | `MyProfilePage.tsx` (dòng 13 & 105) đang `import { getAllowedEmailDomains } from "../services/profileService"` nhưng `profileService.ts` **chưa export hàm này** (gây gãy build/runtime); `student_code` đang để `maxLength = 32`; `App.jsx` chưa gắn route `/profile` & `/users/:userId`. | **FE (`TV-08`)** bổ sung export `getAllowedEmailDomains` (hoặc tái sử dụng `ALLOWED_EMAIL_DOMAINS` từ `authApi.js`), chỉnh `student_code` về `30` ký tự và đăng ký route hồ sơ vào `App.jsx`. |
| **3** | **Squad 4**<br>(`TV-07` & `TV-08`) | `students/controller.py` mở `GET/PUT /api/students/profile/{student_id}` trả `camelCase`, chưa bắt JWT & chưa ẩn trường theo `privacy_settings`. | `profileService.ts` (PR #19) gọi `GET/PUT /api/users/me`, `PATCH /api/users/me/privacy` và `GET /api/users/{userId}` với `MemberProfilePage.tsx` kiểm tra `hasOwnProperty("student_code" \| "bio")`. | **BE (`TV-07`)** mở router chuẩn `/api/users/me`, `/api/users/me/privacy`, `/api/users/{user_id}` có kiểm tra Bearer JWT & **loại bỏ hoàn toàn key `student_code`/`bio`** khỏi JSON khi bị ẩn (`FR-PROFILE-03`), đồng thời giữ alias `/api/students/profile/{student_id}` để pass `test_tv07_smoke.py`. |
| **4** | **Squad 2**<br>(`TV-03` & `TV-04`) | `POST /api/auth/register` mới nhận `{ email, full_name, password }`, chưa nhận MSSV & Khoa (`OPEN-10`). | `RegisterPage.jsx` đang dùng mảng chuỗi tên Khoa cứng (`'Công nghệ Thông tin'`) và lưu nháp `studentId`, `faculty` vào `localStorage`. | **BE (`TV-03`)** mở rộng `RegisterRequest` nhận thêm `student_code` (alias `studentCode`, `studentId`) và `department_id` (alias `departmentId`) lưu vào `student_profiles`. **FE (`TV-04`)** lấy danh sách Khoa UUID từ `GET /api/study-groups/departments`. |
| **5** | **Squad 2**<br>(`TV-03` & `TV-04`) | `POST /api/auth/login` đã chạy thật, chỉ nhận `{ email: EmailStr, password }` và trả `data: { access_token, token_type, user: { id, email, full_name, role, faculty_id, status } }`. | `LoginPage.jsx` & `authApi.js` vẫn chạy `mockLoginUser()`, cho phép nhập **Email hoặc MSSV** (`identifier`) và đọc `data.accessToken`, `user.fullName`. | **FE (`TV-04`)** tắt mock ở `loginUser()`, gọi thật `POST /api/auth/login` bằng email trường (hoặc BE hỗ trợ tra cứu email từ `student_code`) và đọc `data.access_token \|\| data.accessToken` lưu vào `studyconnect_access_token`. |
| **6** | **Squad 3**<br>(`TV-05` & `TV-06`) | `/api/study-groups` (`POST`) bắt buộc `max_members` trong **`5..30`** (khớp DB `CHECK`), bắt buộc có cả `group_type` & `purpose`, và bắt buộc phòng `Private` phải có `invite_code`. | `CreateRoomPage.jsx` & `roomApi.js` vẫn chạy mock `MOCK_ROOMS`, cho phép `maxMembers` từ **`2..50`**, dùng tên Khoa chuỗi thay vì `department_id`, thiếu ô `group_type`, gộp `purpose` vào `description`, và cho phép phòng `Private` không bật `joinCode`. | **FE (`TV-06`)** nối `roomApi.js` vào `/api/study-groups`, kẹp `maxMembers` đúng `5..30`, nạp `department_id` từ `/api/study-groups/departments`, truyền đủ `group_type` + `purpose`. Nếu giữ tùy chọn phòng `Private` chỉ duyệt tay không mã mời, **BE (`TV-05`)** nới validator cho phép `Private` khi `require_approval = true` mà `invite_code = null`. |
| **7** | **Squad 5 ↔ FE**<br>(`TV-09` & `TV-06`/`TV-08`) | `admin_groups/service.py` (dòng 109) đang tạo `Notification.link_url = "/groups/{groupId}"`. | React Router trong `frontend/src/App.jsx` đặt đường dẫn danh sách/chi tiết phòng theo tiền tố **`/rooms`** (`/rooms/{groupId}`). | Chuẩn hóa `link_url` mới về `/rooms/{groupId}`; đồng thời trên `App.jsx` thêm `<Route path="/groups/:groupId" element={<Navigate ... />} />` để tương thích ngược với `test_admin_groups.py`. |
| **8** | **Squad 3 ↔ Squad 5**<br>(`TV-05` & `TV-09`) | Khi tạo phòng (`study_groups/service.py`), đếm trần 10 nhóm gồm `('Pending Approval', 'Active', 'Full', 'Locked')`; khi Admin duyệt phòng (`admin_groups/repository.py`), đếm `('Active', 'Full', 'Locked')`. | Nếu dùng sai câu đếm ở bước duyệt phòng hoặc nhận chỗ Waitlist sẽ bị lệch 1 đơn vị. | Giữ đúng quy tắc: **Tạo mới / Xin vào nhóm / Vào Waitlist** đếm cả `'Pending Approval'`; **Admin phê duyệt phòng đang chờ** không đếm `'Pending Approval'` để tránh đếm trùng chính phòng đang xét duyệt (`BR-03`). |

---

## 3. SQUAD 2 (`TV-03` BE & `TV-04` FE) — Auth, Tài khoản, Đánh giá 50/50 & Báo cáo

### 3.1. Bảng Tổng hợp Danh mục API — Squad 2

| Method | Endpoint | Quyền truy cập | Sprint / Task | Truy vết SRS | Trạng thái Repo |
| :---: | :--- | :--- | :---: | :--- | :---: |
| `POST` | `/api/auth/register` | Public (`Guest`) | S1 / `T-03`, `T-04` | `FR-AUTH-01`, `BR-01`, `OPEN-10` | Đã có (bổ sung MSSV/Khoa) |
| `POST` | `/api/auth/verify-otp` | Public (`Guest`) | S1 / `T-03`, `T-04` | `FR-AUTH-02..03`, `BR-02` | Đã có & Đã nối FE |
| `POST` | `/api/auth/resend-otp` | Public (`Guest`) | S1 / `T-03`, `T-04` | `FR-AUTH-03`, `BR-02` | Đã có & Đã nối FE |
| `POST` | `/api/auth/login` | Public (`Guest`) | S1 / `T-03`, `T-04` | `FR-AUTH-04`, `AC-02` | BE đã có (FE nối thật S2) |
| `POST` | `/api/auth/logout` | Bearer JWT (Tùy chọn) | S1 / `T-03` | `FR-AUTH-04` | BE đã có |
| `GET` | `/api/auth/me` | Bearer JWT (`Active`) | S1 / `T-03` | `FR-AUTH-04..05` | BE đã có |
| `GET` | `/api/admin/users` | `SchoolAdmin` | S2 / `T-13`, `T-14` | `FR-AUTH-05`, `FR-ADMIN-01` | Sprint 2 |
| `PATCH` | `/api/admin/users/{user_id}/status` | `SchoolAdmin` | S2 / `T-13`, `T-14` | `FR-AUTH-06`, `FR-ADMIN-06` | Sprint 2 |
| `PUT` | `/api/admin/users/{user_id}/roles` | `SchoolAdmin` | S2 / `T-13`, `T-14` | `FR-ADMIN-01`, `OPEN-08..09` | Sprint 2 |
| `POST` | `/api/admin/users/staff` | `SchoolAdmin` | S2 / `T-13`, `T-14` | `FR-ADMIN-01`, `OPEN-08..09` | Sprint 2 |
| `GET` | `/api/admin/users/{user_id}` | `SchoolAdmin` | S2 / `T-13`, `T-14` | `FR-AUTH-05`, `FR-ADMIN-01` | Sprint 2 |
| `DELETE` | `/api/admin/users/{user_id}/roles/{assignment_id}` | `SchoolAdmin` | S2 / `T-13`, `T-14` | `FR-ADMIN-01` | Sprint 2 |
| `GET` | `/api/study-groups/{group_id}/contributions/me` | Group Member (`Active`) | S3 / `T-21`, `T-22` | `FR-RATE-01..05`, `OPEN-06..07` | Sprint 3 |
| `GET` | `/api/study-groups/{group_id}/contributions` | Group `Leader` hoặc `Admin` | S3 / `T-21`, `T-22` | `FR-RATE-05`, `OPEN-07` | Sprint 3 |
| `POST` | `/api/study-groups/{group_id}/reviews` | Group Member (`Active`) | S3 / `T-21`, `T-22` | `FR-RATE-02..04`, `BR-15` | Sprint 3 |
| `POST` | `/api/reports` | Bearer JWT (`Active`) | S4 / `T-31`, `T-32` | `FR-REPORT-01..02`, `FR-RATE-06` | Sprint 4 |
| `GET` | `/api/reports/me` | Bearer JWT (`Active`) | S4 / `T-31`, `T-32` | `FR-REPORT-01` | Sprint 4 |

---

### 3.2. Đặc tả Chi tiết Từng Endpoint — Squad 2

#### A1. Đăng ký Tài khoản Email Trường — `POST /api/auth/register`
- **Mô tả:** Kiểm tra domain email trường trong `system_configs.allowed_email_domains`, tạo `users` (`Pending Verification`), lưu `student_profiles` (nếu có truyền MSSV/Khoa) và gửi mã OTP 6 chữ số (`TTL = 5 phút`).
- **Request Body:** *(Pydantic `AliasChoices` hỗ trợ cả `snake_case` và `camelCase`)*
  ```json
  {
    "email": "24120001@student.hcmus.edu.vn",
    "full_name": "Nguyễn Văn An",
    "password": "Password@123",
    "student_code": "24120001",
    "department_id": "2c19d7b0-63f4-4c68-9b7a-8b9f7f0f1111"
  }
  ```
- **Response `201 Created`:**
  ```json
  {
    "success": true,
    "message": "Đăng ký thành công. Vui lòng kiểm tra email để xác thực tài khoản.",
    "data": {
      "userId": "550e8400-e29b-41d4-a716-446655440000",
      "email": "24120001@student.hcmus.edu.vn",
      "status": "Pending Verification"
    }
  }
  ```
- **Mã lỗi:** `400 EMAIL_DOMAIN_NOT_ALLOWED`, `400 INVALID_DEPARTMENT`, `409 EMAIL_VERIFICATION_PENDING`, `409 EMAIL_ALREADY_REGISTERED`, `409 STUDENT_CODE_ALREADY_EXISTS`, `503 OTP_DELIVERY_FAILED`.

#### A2. Xác thực OTP Kích hoạt Tài khoản — `POST /api/auth/verify-otp`
- **Request Body:** `{ "email": "24120001@student.hcmus.edu.vn", "otp": "482910" }` *(chấp nhận alias `otp_code`)*.
- **Response `200 OK`:**
  ```json
  {
    "success": true,
    "message": "Xác thực email thành công.",
    "data": {
      "userId": "550e8400-e29b-41d4-a716-446655440000",
      "email": "24120001@student.hcmus.edu.vn",
      "status": "Active"
    }
  }
  ```
- **Mã lỗi:** `400 OTP_INVALID`, `400 OTP_EXPIRED`, `400 OTP_INVALID_OR_EXPIRED`, `404 USER_NOT_FOUND`, `409 EMAIL_ALREADY_VERIFIED`, `429 OTP_ATTEMPTS_EXCEEDED` (quá 5 lần sai).

#### A3. Gửi lại Mã OTP — `POST /api/auth/resend-otp`
- **Request Body:** `{ "email": "24120001@student.hcmus.edu.vn" }`
- **Response `200 OK`:** `{ "success": true, "message": "Đã gửi lại mã xác thực.", "data": { "email": "24120001@student.hcmus.edu.vn" } }`
- **Mã lỗi:** `404 USER_NOT_FOUND`, `409 EMAIL_ALREADY_VERIFIED`, `429 OTP_RESEND_COOLDOWN` (chưa đủ 60s), `429 OTP_RESEND_LIMIT_REACHED` (quá 5 lần/giờ).

#### A4. Đăng nhập & Thông tin Phiên — `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- **`POST /api/auth/login` Request Body:** `{ "email": "24120001@student.hcmus.edu.vn", "password": "Password@123" }`
- **`POST /api/auth/login` Response `200 OK`:** *(Khớp chính xác `backend/app/modules/auth/service.py`)*
  ```json
  {
    "success": true,
    "message": "Đăng nhập thành công.",
    "data": {
      "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
      "token_type": "bearer",
      "user": {
        "id": "550e8400-e29b-41d4-a716-446655440000",
        "email": "24120001@student.hcmus.edu.vn",
        "full_name": "Nguyễn Văn An",
        "role": "Student",
        "faculty_id": "2c19d7b0-63f4-4c68-9b7a-8b9f7f0f1111",
        "status": "Active"
      }
    }
  }
  ```
- **Mã lỗi Login & `/me`:** `401 INVALID_CREDENTIALS`, `401 INVALID_TOKEN`, `401 TOKEN_EXPIRED`, `403 ACCOUNT_NOT_VERIFIED`, `403 ACCOUNT_LOCKED`.
- **`GET /api/auth/me` Response `200 OK`:** Trả `data` giống hệt object `user` ở trên.
- **`POST /api/auth/logout` Response `200 OK`:** `{ "success": true, "message": "Đăng xuất thành công.", "data": null }` *(FE bắt buộc gọi `clearAuthSession()` xóa ngay `studyconnect_access_token`)*.

#### A5. Quản trị Tài khoản & Phân công Phạm vi (`SchoolAdmin`) — Sprint 2 (`T-13`, `T-14`)
1. **`GET /api/admin/users?q=&role=&status=&department_id=&page=1&limit=20`** *(chấp nhận cả `department_id` lẫn `departmentId`; nếu truyền cả hai mà khác nhau → `400 INVALID_REQUEST`)*
   - Trả danh sách người dùng kèm mảng `assignments: [{ assignmentId, role, departmentId, departmentName, assignedCategory }]` và `pagination`.
2. **`PATCH /api/admin/users/{user_id}/status`** (`FR-AUTH-06`, ghi `AuditLog` + `Notification`)
   - **Request Body:**
     ```json
     {
       "status": "Temporarily Suspended",
       "reason": "Vi phạm quy chế chia sẻ tài liệu không phù hợp (Báo cáo #R-102)."
     }
     ```
   - **Quy tắc:** `status` chỉ nhận `'Active'`, `'Temporarily Suspended'`, `'Disabled'`. `reason` (tối đa 1000 ký tự, chấp nhận bí danh `note`) **chỉ bắt buộc khi khóa / vô hiệu hóa** (`400 LOCK_REASON_REQUIRED`), tùy chọn khi mở khóa. Không cho tự đổi trạng thái chính mình (`400 CANNOT_MODIFY_OWN_STATUS`); không khóa được `SchoolAdmin` (`403 CANNOT_LOCK_SCHOOL_ADMIN`); trạng thái không đổi (`409 USER_STATUS_UNCHANGED`); tài khoản chưa xác thực OTP (`409 CANNOT_MODIFY_PENDING_USER`).
3. **`PUT /api/admin/users/{user_id}/roles`** & **`DELETE /api/admin/users/{user_id}/roles/{assignment_id}?reason=`** (`FR-ADMIN-01`)
   - **Request Body (`PUT`):**
     ```json
     {
       "role": "DepartmentAdmin",
       "department_ids": ["2c19d7b0-63f4-4c68-9b7a-8b9f7f0f1111"],
       "assigned_category": null,
       "reason": "Phân công Admin khoa học kỳ 1."
     }
     ```
   - **Quy tắc:** `role` chỉ nhận `'DepartmentAdmin'` hoặc `'Moderator'`; `department_ids` chấp nhận cả `departmentIds`, `assigned_category` chấp nhận cả `assignedCategory`. Nếu `role == "DepartmentAdmin"` mà thiếu khoa $\rightarrow$ `400 DEPARTMENT_REQUIRED`; khoa không tồn tại $\rightarrow$ `400 DEPARTMENT_NOT_FOUND`. `Moderator` có thể không gắn khoa (hàng đợi chung). Trả `200 OK` với tài khoản đã cập nhật. Mọi thao tác gán/thu hồi vai trò bắt buộc ghi `audit_logs` (`action = 'ASSIGN_ROLE'` / `'REVOKE_ROLE'`).
4. **`POST /api/admin/users/staff`** (`FR-ADMIN-01`) — Tạo tài khoản Admin khoa / Moderator
   - **Request Body:** `{ "email": "...", "full_name": "...", "password": "...", "role": "DepartmentAdmin", "department_ids": ["..."], "assigned_category": null }` *(`full_name`, `department_ids`, `assigned_category` chấp nhận thêm dạng camelCase)*.
   - **Quy tắc:** email phải thuộc domain trường (`400 EMAIL_DOMAIN_NOT_ALLOWED`), chưa tồn tại (`409 EMAIL_ALREADY_REGISTERED`); `password` 8–72 byte UTF-8. Trả `201 Created`.
5. **`GET /api/admin/users/{user_id}`** — Chi tiết tài khoản kèm `assignments`; không tồn tại $\rightarrow$ `404 USER_NOT_FOUND`.

#### A6. Đánh giá Đóng góp 50/50 Ẩn danh — Sprint 3 (`T-21`, `T-22`)
1. **`GET /api/study-groups/{group_id}/contributions/me`** (Dành cho mọi thành viên `ACTIVE` xem điểm cá nhân — `OPEN-06`, `OPEN-07`)
   - **Response `200 OK`:** *(Tuyệt đối không có `reviewerId` hay tên người chấm!)*
     ```json
     {
       "success": true,
       "message": "Lấy chỉ số đóng góp cá nhân thành công.",
       "data": {
         "groupId": "a1b2c3d4-0000-4000-8000-000000000001",
         "userId": "550e8400-e29b-41d4-a716-446655440000",
         "validMessagesCnt": 28,
         "filesUploadedCnt": 3,
         "scheduleUpdatesCnt": 2,
         "systemScore": 4.50,
         "peerScore": 4.20,
         "finalScore": 4.35,
         "contributionLabel": "Tích cực",
         "reviewCount": 4,
         "anonymousFeedbacks": [
           {
             "score": 5,
             "criteriaDetail": { "participation": 5, "sharing": 4, "punctuality": 5 },
             "comment": "Chuẩn bị bài tập rất kỹ trước buổi thảo luận.",
             "createdAt": "2026-12-20T09:00:00+00:00"
           }
         ]
       }
     }
     ```
   - **Quy ước nhãn đóng góp (`contributionLabel`):** `finalScore >= 4.0` $\rightarrow$ `"Tích cực"`; `2.5 <= finalScore < 4.0` $\rightarrow$ `"Đóng góp tốt"`; `< 2.5` (khi đã có dữ liệu) $\rightarrow$ `"Cần cố gắng"`; chưa đủ hoạt động $\rightarrow$ `"Thành viên mới"`.
2. **`GET /api/study-groups/{group_id}/contributions`** (Chỉ `Leader` của phòng, `DepartmentAdmin` đúng khoa, hoặc `SchoolAdmin` — `OPEN-07`)
   - Trả bảng tổng quan điểm của các thành viên trong nhóm (`items: [{ userId, fullName, groupRole, systemScore, peerScore, finalScore, contributionLabel }]`), không lộ ai chấm điểm cho ai. Thành viên thường gọi vào trả `403 GROUP_ROLE_FORBIDDEN`.
3. **`POST /api/study-groups/{group_id}/reviews`** (`FR-RATE-02..04`)
   - **Request Body:**
     ```json
     {
       "revieweeId": "660e8400-e29b-41d4-a716-446655440099",
       "score": 5,
       "criteriaDetail": {
         "participation": 5,
         "sharing": 4,
         "punctuality": 5
       },
       "comment": "Hỗ trợ giải thích phần cây đỏ đen rất dễ hiểu."
     }
     ```
   - **Mã lỗi:** `400 SELF_REVIEW_FORBIDDEN` (tự chấm mình), `403 NOT_GROUP_MEMBER`, `404 REVIEWEE_NOT_IN_GROUP`, `429 REVIEW_COOLDOWN_ACTIVE` (chưa hết chu kỳ 7 ngày để cập nhật lại điểm cho cùng 1 người — `FR-RATE-04`).

#### A7. Gửi Báo cáo Vi phạm / Khiếu nại — Sprint 4 (`T-31`, `T-32`)
- **`POST /api/reports` Request Body:**
  ```json
  {
    "targetType": "Message",
    "targetId": "990e8400-e29b-41d4-a716-446655440111",
    "reason": "Spam / Quảng cáo sai mục đích học tập",
    "description": "Tài khoản liên tục gửi link quảng cáo khóa học bên ngoài vào phòng ôn thi."
  }
  ```
- **Response `201 Created`:** Backend tự động truy vết `department_id` từ phòng/người dùng liên quan để gắn tag Khoa (`FR-REPORT-02`) và trả về `{ reportId, targetType, targetId, departmentId, status: "New", createdAt }`.
- **`GET /api/reports/me`:** Trả danh sách các báo cáo do chính người dùng hiện tại đã gửi kèm trạng thái xử lý (`New`, `In Review`, `Escalated`, `Resolved`, `Rejected`) và `resolutionNote`.

---

## 4. SQUAD 3 (`TV-05` BE & `TV-06` FE) — Phòng học, Tham gia, Waitlist 24h & Tài liệu

### 4.1. Bảng Tổng hợp Danh mục API — Squad 3

| Method | Endpoint | Quyền truy cập | Sprint / Task | Truy vết SRS | Trạng thái Repo |
| :---: | :--- | :--- | :---: | :--- | :---: |
| `GET` | `/api/study-groups/departments` | Public / Optional JWT | S1 / `T-05` | `FR-GROUP-01`, `FR-JOIN-01` | BE đã có |
| `GET` | `/api/study-groups` | Public / Optional JWT | S1 / `T-05`, `T-06` | `FR-JOIN-01`, `BR-07` | BE đã có (FE nối S2) |
| `POST` | `/api/study-groups` | Bearer JWT (`Active`) | S1 / `T-05`, `T-06` | `FR-GROUP-01..03`, `BR-03..06` | BE đã có (FE nối S2) |
| `GET` | `/api/study-groups/me` | Bearer JWT (`Active`) | S2 / `T-15`, `T-16` | `BR-03`, `FR-GROUP-03` | Sprint 2 |
| `GET` | `/api/study-groups/{group_id}` | Optional JWT *(Link trực tiếp)* | S1 / `T-05`, `T-12` | `FR-JOIN-02`, `OPEN-03` | BE đã có |
| `PATCH` | `/api/study-groups/{group_id}` | Group `Leader` | S2 / `T-15`, `T-16` | `FR-GROUP-06`, `FR-JOIN-05` | Sprint 2 |
| `POST` | `/api/study-groups/{group_id}/join-requests` | Bearer JWT (`Active`) | S2 / `T-15`, `T-16` | `FR-JOIN-03..07`, `OPEN-04` | Sprint 2 |
| `POST` | `/api/study-groups/{group_id}/join` | Bearer JWT (`Active`) | S2 / `T-15`, `T-16` | `FR-JOIN-03..08`, `OPEN-04` | Sprint 2 |
| `GET` | `/api/study-groups/{group_id}/join-requests` | Group `Leader`, `ViceLeader` | S2 / `T-15`, `T-16` | `FR-JOIN-06`, `AC-06` | Sprint 2 |
| `POST` | `/api/study-groups/{group_id}/join-requests/{request_id}/approve` | Group `Leader`, `ViceLeader` | S2 / `T-15`, `T-16` | `FR-JOIN-06`, `OPEN-11` | Sprint 2 |
| `POST` | `/api/study-groups/{group_id}/join-requests/{request_id}/reject` | Group `Leader`, `ViceLeader` | S2 / `T-15`, `T-16` | `FR-JOIN-06` | Sprint 2 |
| `DELETE` | `/api/study-groups/{group_id}/join-requests/me` | Bearer JWT (`Active`) | S2 / `T-15`, `T-16` | `FR-JOIN-06..08` | Sprint 2 |
| `POST` | `/api/study-groups/{group_id}/waitlist` | Bearer JWT (`Active`) | S2 / `T-17`, `T-18` | `FR-JOIN-08`, `BR-07..08`, `OPEN-02..03` | Sprint 2 |
| `GET` | `/api/study-groups/{group_id}/waitlist` | Group Member / Người đang chờ | S2 / `T-17`, `T-18` | `FR-JOIN-08..09` | Sprint 2 |
| `POST` | `/api/study-groups/{group_id}/waitlist/accept` | Người đang được giữ chỗ 24h | S2 / `T-17`, `T-18` | `FR-JOIN-09`, `OPEN-02` | Sprint 2 |
| `POST` | `/api/study-groups/{group_id}/waitlist/decline` | Người đang được giữ chỗ 24h | S2 / `T-17`, `T-18` | `FR-JOIN-09`, `OPEN-02` | Sprint 2 |
| `GET` | `/api/study-groups/{group_id}/files` | Group Member (`Active`) | S3 / `T-23`, `T-24` | `FR-FILE-02`, `OPEN-05` | Sprint 3 |
| `POST` | `/api/study-groups/{group_id}/files` | Group Member (`Active`) | S3 / `T-23`, `T-24` | `FR-FILE-01`, `OPEN-11` | Sprint 3 |
| `GET` | `/api/study-groups/{group_id}/files/{file_id}/preview` | Group Member (`Active`) | S3 / `T-23`, `T-24` | `FR-FILE-03`, `BR-14`, `NFR-SEC-03` | Sprint 3 |
| `DELETE` | `/api/study-groups/{group_id}/files/{file_id}` | File `Owner` (trong 24h) | S3 / `T-23`, `T-24` | `FR-FILE-02`, `BR-11`, `OPEN-01` | Sprint 3 |
| `POST` | `/api/study-groups/{group_id}/files/{file_id}/download-requests` | Group Member (`Active`) | S3 / `T-23`, `T-24` | `FR-FILE-04`, `BR-14` | Sprint 3 |
| `GET` | `/api/study-groups/{group_id}/download-requests` | File `Owner` / Requester | S3 / `T-23`, `T-24` | `FR-FILE-05..06` | Sprint 3 |
| `PATCH` | `/api/study-groups/{group_id}/download-requests/{download_req_id}` | File `Owner` | S3 / `T-23`, `T-24` | `FR-FILE-05`, `BR-14` | Sprint 3 |
| `GET` | `/api/study-groups/{group_id}/files/{file_id}/download` | File `Owner` / Người đã `Approved` | S3 / `T-23`, `T-24` | `FR-FILE-06..07`, `OPEN-05` | Sprint 3 |

---

### 4.2. Đặc tả Chi tiết Từng Endpoint — Squad 3

#### B1. Danh mục Khoa, Tạo Phòng, Tìm kiếm & Chi tiết Phòng (Đã có BE tại `study_groups/controller.py`)
1. **`GET /api/study-groups/departments`**
   - **Response `200 OK`:** `data: [{ "departmentId": "...", "code": "CNTT", "name": "Công nghệ thông tin" }]`
2. **`POST /api/study-groups`** (`201 Created`)
   - **Request Body:** *(Hỗ trợ alias `camelCase` cho FE `roomApi.js`)*
     ```json
     {
       "name": "Ôn thi Cấu trúc Dữ liệu & Giải thuật HK1",
       "description": "Chữa bài tập Đồ thị, Cây AVL và Quy hoạch động tối T3 & T5.",
       "subject_name": "Cấu trúc Dữ liệu & Giải thuật",
       "group_type": "Ôn thi",
       "department_id": "2c19d7b0-63f4-4c68-9b7a-8b9f7f0f1111",
       "major": "Khoa học Máy tính",
       "purpose": "Hệ thống hóa kiến thức trọng tâm và giải đề cuối kỳ 3 năm gần nhất.",
       "purpose_committed": true,
       "privacy": "Private",
       "invite_code": "CTDL2026",
       "max_members": 10,
       "waitlist_limit": 5,
       "require_approval": true,
       "expires_at": "2027-01-31T17:00:00Z"
     }
     ```
   - **Response `201 Created`:**
     ```json
     {
       "success": true,
       "message": "Tạo yêu cầu mở phòng thành công. Phòng đang chờ phê duyệt.",
       "data": {
         "groupId": "a1b2c3d4-0000-4000-8000-000000000001",
         "name": "Ôn thi Cấu trúc Dữ liệu & Giải thuật HK1",
         "status": "Pending Approval",
         "privacy": "Private",
         "maxMembers": 10,
         "waitlistLimit": 5,
         "createdAt": "2026-12-16T10:00:00+00:00"
       }
     }
     ```
   - **Mã lỗi:** `400 PURPOSE_COMMITMENT_REQUIRED`, `403 ACCOUNT_NOT_ACTIVE`, `404 DEPARTMENT_NOT_FOUND`, `409 MAX_GROUPS_REACHED`.
3. **`GET /api/study-groups?q=&subject_name=&department_id=&major=&group_type=&privacy=&page=1&limit=12`**
   - **Quy tắc (`BR-07`, `AC-04`):** Chỉ trả các phòng có `status = 'Active'` (tự động ẩn `Pending Approval`, `Full`, `Locked`, `Archived`, `Rejected`).
   - **Response `200 OK`:** `data: { items: [StudyGroupItem], pagination: { page, limit, total } }`.
4. **`GET /api/study-groups/{group_id}`** (`OPEN-03`)
   - Mở được qua link trực tiếp cho cả phòng `'Active'` và phòng `'Full'` (để hiển thị nút **Đăng ký Danh sách chờ (Waitlist)**). Nếu có gửi kèm Bearer JWT, trả thêm trường dẫn xuất `viewerContext`:
     ```json
     "viewerContext": {
       "isMember": false,
       "groupRole": null,
       "joinRequestStatus": "Waitlisted",
       "waitlistPosition": 2,
       "isInvited": false,
       "offerExpiresAt": null
     }
     ```
5. **`GET /api/study-groups/me`**
   - Trả danh sách các nhóm người dùng hiện đang tham gia (`is_active = TRUE`), kèm `activeGroupCount` (trên trần `10`) và các phòng do người đó tạo đang `Pending Approval` / `Rejected` (kèm `rejectionReason`).
6. **`PATCH /api/study-groups/{group_id}`** (Chỉ `Leader` — `FR-GROUP-06`, `FR-JOIN-05`)
   - Cho phép chỉnh sửa `description`, `purpose`, `requireApproval` (bật/tắt chế độ duyệt thành viên bất kỳ lúc nào), `inviteCode` (đặt lại mã mời phòng `Private`), `expiresAt`. Ghi `audit_logs` (`action = 'UPDATE_GROUP_SETTINGS'`).

#### B2. Xin Tham gia Phòng & Tự động Duyệt Có Điều kiện — Sprint 2 (`T-15`, `T-16`)
- **`POST /api/study-groups/{group_id}/join-requests`**
  - **Request Body:** `{ "inviteCode": "CTDL2026" }` *(chỉ bắt buộc khi `privacy == "Private"`, phòng `Public` gửi `{}`)*.
  - **Logic Backend trong 1 Database Transaction (`FOR UPDATE` khóa dòng `study_groups` & `users` — `NFR-REL-01`):**
    1. Kiểm tra người xin chưa phải thành viên `ACTIVE` (`409 ALREADY_GROUP_MEMBER`) và chưa có yêu cầu đang chờ (`409 JOIN_REQUEST_ALREADY_EXISTS`).
    2. Kiểm tra số nhóm đang hoạt động của user `< 10` (`409 MAX_GROUPS_REACHED` — `BR-03`, `AC-03`).
    3. Kiểm tra phòng đang `'Active'` và còn chỗ trống (nếu phòng `'Full'` trả `409 GROUP_FULL_USE_WAITLIST` hướng dẫn FE gọi sang API Waitlist).
    4. Nếu phòng `'Private'`, kiểm tra `bcrypt.checkpw(inviteCode, invite_code_hash)` (`403 INVALID_INVITE_CODE`).
    5. **Nhánh 1 — `require_approval == false` (`OPEN-04` Tự động duyệt có điều kiện):**
       - Thêm ngay vào `group_memberships` (`group_role = 'Member', is_active = TRUE`).
       - Lưu bản ghi `join_requests` (`status = 'Approved'`).
       - Cập nhật `study_groups.last_activity_at = NOW(), inactivity_warned_at = NULL` (`OPEN-11`).
       - Nếu sĩ số mới chạm `max_members`, chuyển `study_groups.status = 'Full'` (`BR-07`).
       - Trả `200 OK` với `data: { joinOutcome: "JOINED_IMMEDIATELY", groupStatus: "Active" | "Full" }`.
    6. **Nhánh 2 — `require_approval == true` (`FR-JOIN-06`):**
       - Tạo `join_requests` (`status = 'Pending'`), gửi `Notification` cho `Leader` & `ViceLeader`.
       - Trả `201 Created` với `data: { requestId: "...", joinOutcome: "PENDING_APPROVAL", status: "Pending" }`.
- **Duyệt / Từ chối bởi `Leader` hoặc `ViceLeader` (`AC-06`):**
  - `POST /api/study-groups/{group_id}/join-requests/{request_id}/approve` *(kiểm tra lại ứng viên vẫn `< 10` nhóm và phòng còn chỗ trong transaction, cập nhật `last_activity_at = NOW()`)*.
  - `POST /api/study-groups/{group_id}/join-requests/{request_id}/reject` Body: `{ "reason": "..." }`.
- **`POST /api/study-groups/{group_id}/join`** *(endpoint tương đương `/join-requests`, cùng nghiệp vụ & cùng body `{ "inviteCode": "..." }` — chấp nhận cả `invite_code`)*: luôn trả `201 Created` với `data: { result: "Joined" | "Pending" | "Waitlisted", joinOutcome: "JOINED_IMMEDIATELY" | "PENDING_APPROVAL" | "WAITLISTED", waitlistPosition: <số> | null, ... }`. Khác `/join-requests` ở chỗ nhánh vào ngay trả `201` thay vì `200`.

#### B3. Danh sách Chờ (`Waitlist` tối đa 5 người & Giữ chỗ 24h) — Sprint 2 (`T-17`, `T-18`)
1. **`POST /api/study-groups/{group_id}/waitlist`** (`OPEN-02`, `OPEN-03`, `AC-05`)
   - **Điều kiện:** Phòng đang ở trạng thái `'Full'`; user hiện có `< 10` nhóm hoạt động; nếu phòng `'Private'` phải truyền đúng `{ "inviteCode": "..." }`; tổng số bản ghi `'Waitlisted'` hiện tại của phòng `< waitlist_limit` (tối đa `5`).
   - **Response `201 Created`:**
     ```json
     {
       "success": true,
       "message": "Đăng ký vào danh sách chờ thành công.",
       "data": {
         "requestId": "770e8400-e29b-41d4-a716-446655440222",
         "groupId": "a1b2c3d4-0000-4000-8000-000000000001",
         "status": "Waitlisted",
         "waitlistPosition": 2,
         "waitlistLimit": 5
       }
     }
     ```
   - **Mã lỗi:** `409 GROUP_NOT_FULL`, `409 WAITLIST_FULL` (đã đủ 5 người chờ), `409 MAX_GROUPS_REACHED`, `403 INVALID_INVITE_CODE`.
2. **`POST /api/study-groups/{group_id}/waitlist/accept`** (`FR-JOIN-09`)
   - Dành cho người đứng đầu hàng đợi đang trong thời gian giữ chỗ 24h (`status = 'Waitlisted' AND slot_offered_at IS NOT NULL AND offer_expires_at > NOW()`).
   - Kiểm tra lại user vẫn `< 10` nhóm (`BR-03`) $\rightarrow$ thêm vào `group_memberships`, chuyển `join_requests.status = 'Approved'`, đôn thứ tự `waitlist_position` của những người phía sau lên `-1`, cập nhật `last_activity_at = NOW()`.
   - **Mã lỗi:** `400 WAITLIST_OFFER_EXPIRED` (quá 24h), `403 NO_ACTIVE_WAITLIST_OFFER`, `409 MAX_GROUPS_REACHED`.
3. **`POST /api/study-groups/{group_id}/waitlist/decline`**
   - Từ chối nhận chỗ $\rightarrow$ chuyển bản ghi sang `'Cancelled'`, lập tức gọi hàm mời người tiếp theo trong `Waitlist` (`offer_expires_at = NOW() + 24h`); nếu `Waitlist` trống và phòng còn chỗ thì mở lại `study_groups.status = 'Active'`.

#### B4. Tài liệu Học tập (Preview Bảo mật, Duyệt Tải Gốc & Xóa Mềm 24h) — Sprint 3 (`T-23`, `T-24`)
1. **`POST /api/study-groups/{group_id}/files`** (`multipart/form-data`, field `file`)
   - Xác thực thành viên `ACTIVE`, tái sử dụng middleware `validate_uploaded_file` (`upload_security.py`: kiểm tra đuôi & magic bytes cho `pdf`, `docx`, `png`, `jpg`, `jpeg`, `webp` — nếu bổ sung `pptx` cần mở rộng `ALLOWED_MIME_BY_EXT` & OOXML check; giới hạn kích thước $\le 5\text{ MB}$, vượt quá trả `413 FILE_TOO_LARGE` theo `NFR-SEC-03`), lưu private storage key (không trả raw public URL), tạo dòng `group_files`, cập nhật `study_groups.last_activity_at = NOW()` (`OPEN-11`), cộng chỉ số `files_uploaded_cnt` trong `contribution_metrics`.
2. **`GET /api/study-groups/{group_id}/files`**
   - Chỉ trả các tệp `is_deleted = FALSE` cho thành viên `ACTIVE` của phòng (`403 NOT_GROUP_MEMBER` ngay nếu đã rời phòng — `OPEN-05`).
   - Mỗi item trả kèm cờ tiện lợi cho UI FE:
     ```json
     {
       "fileId": "f1000000-0000-4000-8000-000000000001",
       "fileName": "Slide_Quy_Hoach_Dong.pdf",
       "mimeType": "application/pdf",
       "fileSizeBytes": 1458200,
       "ownerId": "550e8400-e29b-41d4-a716-446655440000",
       "ownerName": "Nguyễn Văn An",
       "canDelete": true,
       "myDownloadStatus": "None",
       "createdAt": "2026-12-20T08:00:00+00:00"
     }
     ```
     *(Trong đó `canDelete = (viewer == owner) && (age <= 24h) && (approvedDownloadCount == 0)`; `myDownloadStatus` nhận `"Owner" | "None" | "Pending" | "Approved" | "Rejected" | "Revoked"`).*
3. **`GET /api/study-groups/{group_id}/files/{file_id}/preview`** (`FR-FILE-03`, `BR-14`)
   - Kiểm tra JWT + thành viên đang `ACTIVE` trong phòng $\rightarrow$ stream dữ liệu xem trước (`Content-Disposition: inline`) hoặc trả signed preview token ngắn hạn (TTL $\le 5$ phút). Người đã rời nhóm gọi vào bị chặn `403 NOT_GROUP_MEMBER` ngay lập tức (`AC-08`).
4. **`DELETE /api/study-groups/{group_id}/files/{file_id}`** (`OPEN-01`, `BR-11`)
   - Chỉ `owner_id` được gọi. Nếu quá `24 giờ` từ `created_at` $\rightarrow$ trả `403 FILE_DELETE_WINDOW_EXPIRED`. Nếu đã có ít nhất 1 `file_download_requests` ở trạng thái `'Approved'` $\rightarrow$ trả `409 FILE_ALREADY_APPROVED_FOR_DOWNLOAD`. Hợp lệ $\rightarrow$ đặt `is_deleted = TRUE, deleted_at = NOW()`.
5. **Luồng Yêu cầu & Duyệt Tải Tệp Gốc (`FR-FILE-04..07`):**
   - `POST /api/study-groups/{group_id}/files/{file_id}/download-requests` $\rightarrow$ Tạo yêu cầu `'Pending'`, bắn `Notification` cho `owner_id`.
   - `GET /api/study-groups/{group_id}/download-requests?scope=owned|requested` $\rightarrow$ Chủ tệp xem danh sách người xin tải tệp của mình (`scope=owned`), hoặc thành viên xem yêu cầu mình đã gửi (`scope=requested`).
   - `PATCH /api/study-groups/{group_id}/download-requests/{download_req_id}` Body: `{ "status": "Approved" | "Rejected" | "Revoked" }` (Chỉ chủ sở hữu tệp).
   - `GET /api/study-groups/{group_id}/files/{file_id}/download` $\rightarrow$ Kiểm tra người gọi đang là thành viên `ACTIVE` của phòng **VÀ** (là `owner_id` hoặc có `file_download_requests.status == 'Approved'`) $\rightarrow$ stream tệp gốc (`Content-Disposition: attachment`). Nếu chưa được duyệt trả `403 DOWNLOAD_NOT_APPROVED`.

---

## 5. SQUAD 4 (`TV-07` BE & `TV-08` FE) — Hồ sơ, Kế nhiệm Nhóm, Chat 15p, Thông báo & Dashboard

### 5.1. Bảng Tổng hợp Danh mục API & Socket — Squad 4

| Method / Giao thức | Endpoint / Event | Quyền truy cập | Sprint / Task | Truy vết SRS | Trạng thái Repo |
| :---: | :--- | :--- | :---: | :--- | :---: |
| `POST` | `/api/upload` | Bearer JWT (`Active`) | S1 / `T-07` | `NFR-SEC-03` | BE đã có (Cloudinary) |
| `GET` | `/api/users/me` *(alias `/api/students/profile/{id}`)* | Bearer JWT (`Active`) | S1–S2 / `T-07`, `T-08` | `FR-PROFILE-01` | FE đã có, BE thêm alias |
| `PUT` | `/api/users/me` *(alias `/api/students/profile/{id}`)* | Bearer JWT (`Active`) | S1–S2 / `T-07`, `T-08` | `FR-PROFILE-02`, `OPEN-10` | FE đã có, BE thêm alias |
| `PATCH` | `/api/users/me/privacy` | Bearer JWT (`Active`) | S1–S2 / `T-07`, `T-08` | `FR-PROFILE-03` | FE đã có, BE thêm route |
| `GET` | `/api/users/{user_id}` | Bearer JWT (`Active`) | S1–S2 / `T-07`, `T-08` | `FR-PROFILE-03..04` | FE đã có, BE lọc privacy |
| `GET` | `/api/study-groups/{group_id}/members` | Group Member (`Active`) / Admin | S2 / `T-19`, `T-20` | `FR-MEMBER-01..04` | Sprint 2 |
| `PATCH` | `/api/study-groups/{group_id}/members/{user_id}/role` | Group `Leader` | S2 / `T-19`, `T-20` | `FR-MEMBER-01` | Sprint 2 |
| `POST` | `/api/study-groups/{group_id}/transfer-leadership` | Group `Leader` | S2 / `T-19`, `T-20` | `FR-MEMBER-02` | Sprint 2 |
| `POST` | `/api/study-groups/{group_id}/leave` | Group Member (`Active`) | S2 / `T-19`, `T-20` | `FR-MEMBER-03..05`, `BR-10`, `OPEN-05` | Sprint 2 |
| `GET` | `/api/study-groups/{group_id}/messages` | Group Member (`Active`) | S3 / `T-25`, `T-26` | `FR-CHAT-01..03`, `OPEN-05` | Sprint 3 |
| `POST` | `/api/study-groups/{group_id}/messages` | Group Member (`Active`) | S3 / `T-25`, `T-26` | `FR-CHAT-01`, `OPEN-11` | Sprint 3 |
| `DELETE` | `/api/study-groups/{group_id}/messages/{message_id}` | Message `Sender` ($\le 15$p) | S3 / `T-25`, `T-26` | `FR-CHAT-04`, `BR-11`, `OPEN-01` | Sprint 3 |
| `Socket.IO` | `/socket.io` (`join_room`, `send_message`, `typing`, `delete_message`...) | Group Member (`Active`) | S1 & S3 / `T-07`, `T-25` | `FR-CHAT-01..04` | BE đã có base Socket |
| `GET` | `/api/notifications` | Bearer JWT (`Active`) | S2 / `T-19`, `T-20` | `BR-17` | Sprint 2 |
| `PATCH` | `/api/notifications/{notification_id}/read` | Notification Owner | S2 / `T-19`, `T-20` | `BR-17` | Sprint 2 |
| `GET` | `/api/notifications/unread-count` | Bearer JWT (`Active`) | S2 / `T-19`, `T-20` | `BR-17` | Sprint 2 |
| `PATCH` | `/api/notifications/read-all` | Bearer JWT (`Active`) | S2 / `T-19`, `T-20` | `BR-17` | Sprint 2 |
| `GET` | `/api/admin/dashboard/summary` | `SchoolAdmin`, `DepartmentAdmin` | S4 / `T-35`, `T-36` | `FR-ADMIN-08` | Sprint 4 |
| `GET` | `/api/admin/audit-logs` | `SchoolAdmin` *(và `DepartmentAdmin` phạm vi khoa)* | S4 / `T-35`, `T-36` | `FR-ADMIN-09`, `NFR-AUD-01` | Sprint 4 |

---

### 5.2. Đặc tả Chi tiết Từng Endpoint & WebSocket — Squad 4

#### C1. Hồ sơ Cá nhân & Bảo vệ Quyền riêng tư (Đồng bộ `profileService.ts` ↔ `students/controller.py`)
1. **`GET /api/users/me`** (Lấy hồ sơ đầy đủ của chính người đang đăng nhập — `FR-PROFILE-01`)
   - **Response `200 OK`:** *(Đồng bộ trực tiếp với interface `MyProfileData` trong `frontend/src/services/profileService.ts`, kèm alias camelCase để cả 2 bên đọc an toàn)*
     ```json
     {
       "success": true,
       "message": "Lấy thông tin hồ sơ cá nhân thành công.",
       "data": {
         "id": "550e8400-e29b-41d4-a716-446655440000",
         "userId": "550e8400-e29b-41d4-a716-446655440000",
         "full_name": "Nguyễn Văn An",
         "fullName": "Nguyễn Văn An",
         "email": "24120001@student.hcmus.edu.vn",
         "avatar_url": "https://res.cloudinary.com/demo/image/upload/v1/avatar.png",
         "avatarUrl": "https://res.cloudinary.com/demo/image/upload/v1/avatar.png",
         "student_code": "24120001",
         "studentCode": "24120001",
         "department_id": "2c19d7b0-63f4-4c68-9b7a-8b9f7f0f1111",
         "departmentId": "2c19d7b0-63f4-4c68-9b7a-8b9f7f0f1111",
         "department_name": "Công nghệ thông tin",
         "departmentName": "Công nghệ thông tin",
         "major": "Kỹ thuật Phần mềm",
         "cohort_year": 2024,
         "cohortYear": 2024,
         "bio": "Quan tâm Cấu trúc dữ liệu, Thiết kế hệ thống và AI.",
         "contributionLabel": "Tích cực",
         "privacy_settings": {
           "show_student_code": false,
           "show_bio": true
         },
         "privacySettings": {
           "showStudentCode": false,
           "showBio": true
         },
         "departments": [
           { "department_id": "2c19d7b0-63f4-4c68-9b7a-8b9f7f0f1111", "name": "Công nghệ thông tin" }
         ]
       }
     }
     ```
2. **`PUT /api/users/me`** (`FR-PROFILE-02`)
   - Nhận body theo `StudentProfileUpdateRequest` (đã có sẵn `AliasChoices` nhận cả `snake_case` lẫn `camelCase`: `full_name`/`fullName`, `student_code`/`studentCode`, `department_id`/`departmentId`, `major`, `cohort_year`/`cohortYear`, `bio`, `avatar_url`/`avatarUrl`).
   - **Mã lỗi:** `400 INVALID_DEPARTMENT`, `409 STUDENT_CODE_ALREADY_EXISTS`.
3. **`PATCH /api/users/me/privacy`** (`FR-PROFILE-03`)
   - **Request Body:** `{ "privacy_settings": { "show_student_code": false, "show_bio": true } }` *(hoặc `camelCase` `privacySettings`)*.
4. **`GET /api/users/{user_id}`** (Xem hồ sơ tóm tắt của thành viên khác — `FR-PROFILE-03..04`, `NFR-SEC-04`)
   - **Quy tắc Lọc Bảo mật trên Server:**
     - Nếu người xem không phải chủ tài khoản và không phải `Admin`:
       - Không trả `email`.
       - Nếu `show_student_code == false` $\rightarrow$ **loại bỏ hoàn toàn key `student_code`/`studentCode`** khỏi object JSON trả về (đúng như comment thiết kế ở dòng 39 file `frontend/src/services/profileService.ts`!).
       - Nếu `show_bio == false` $\rightarrow$ loại bỏ key `bio`.
     - Luôn trả `id`, `full_name`, `avatar_url`, `department_name`, `major`, `cohort_year`, `contributionLabel`.

#### C2. Quản lý Thành viên, Chức vụ & Rời Nhóm Kế nhiệm (`BR-10`, `OPEN-05`) — Sprint 2 (`T-19`, `T-20`)
1. **`GET /api/study-groups/{group_id}/members`**
   - Chỉ thành viên đang `ACTIVE` của phòng (hoặc Admin có thẩm quyền) mới xem được (`403 NOT_GROUP_MEMBER`).
   - Trả danh sách `items: [{ userId, fullName, avatarUrl, groupRole, departmentName, major, joinedAt }]` sắp xếp theo thứ tự `Leader` $\rightarrow$ `ViceLeader` $\rightarrow$ `Member`, rồi `joined_at ASC`.
2. **`PATCH /api/study-groups/{group_id}/members/{user_id}/role`** (Chỉ `Leader` — `FR-MEMBER-01`)
   - **Request Body:** `{ "groupRole": "ViceLeader" }` hoặc `{ "groupRole": "Member" }` (bổ nhiệm hoặc bãi nhiệm Phó nhóm).
3. **`POST /api/study-groups/{group_id}/transfer-leadership`** (Chỉ `Leader` — `FR-MEMBER-02`)
   - **Request Body:** `{ "newLeaderId": "660e8400-e29b-41d4-a716-446655440099" }`
   - Trong 1 transaction: hạ `Leader` hiện tại xuống `'Member'` (hoặc `'ViceLeader'`), nâng `newLeaderId` (phải đang `is_active = TRUE` trong nhóm) lên `'Leader'`, ghi `audit_logs` (`TRANSFER_LEADERSHIP`) & gửi `Notification`.
4. **`POST /api/study-groups/{group_id}/leave`** (`FR-MEMBER-03..05`, `BR-10`, `OPEN-05`, `AC-07`)
   - **Request Body (tùy chọn cho `Leader`):** `{ "successorId": "660e8400-e29b-41d4-a716-446655440099" }` *(có thể gửi `{}` hoặc `successorId: null` nếu bỏ qua chỉ định)*.
   - **Thuật toán Kế nhiệm & Thu hồi quyền Bắt buộc trong 1 Transaction:**
     1. Đặt `group_memberships.is_active = FALSE, left_at = NOW()` cho người rời nhóm.
     2. **Thu hồi quyền tức thì (`OPEN-05`):** Chuyển toàn bộ `file_download_requests` (`Pending`/`Approved`) của người đó đối với các tệp thuộc phòng này sang `'Revoked'`; ngắt phiên room trên Socket.IO.
     3. Nếu người rời nhóm là **`Leader`**:
        - Nếu phòng **không còn thành viên `ACTIVE` nào khác**: Chuyển `study_groups.status = 'Archived', archived_at = NOW()`, ghi `audit_logs` (`GROUP_AUTO_ARCHIVED_EMPTY`).
        - Nếu phòng **vẫn còn thành viên `ACTIVE`**:
          - Ưu tiên 1: `successorId` hợp lệ đang `ACTIVE` trong phòng.
          - Ưu tiên 2 (nếu `successorId` trống): Thành viên có `group_role = 'ViceLeader'` và `joined_at ASC` sớm nhất.
          - Ưu tiên 3 (nếu không có `ViceLeader`): Thành viên `ACTIVE` có `joined_at ASC` lâu nhất.
          - Cập nhật người được chọn lên `group_role = 'Leader'`, gửi `Notification` kế nhiệm & ghi `audit_logs`.
     4. **Kích hoạt Waitlist 24h (`FR-MEMBER-05`, `OPEN-02`):** Nếu phòng trước khi rời đang `'Full'` (hoặc nay còn chỗ trống):
        - Kiểm tra hàng đợi `join_requests` có ai đang `'Waitlisted'` (`slot_offered_at IS NULL`) theo `waitlist_position ASC` không:
          - Nếu **CÓ**: Đặt `slot_offered_at = NOW(), offer_expires_at = NOW() + INTERVAL '24 hours'`, gửi `Notification` mời giữ chỗ 24h (giữ nguyên phòng `'Full'` để không người ngoài nào tranh mất slot đang giữ!).
          - Nếu **KHÔNG** (Waitlist trống): Mở lại `study_groups.status = 'Active'` để hiển thị lại trên trang tìm kiếm.

#### C3. Chat Nhóm (REST Lịch sử + Xóa Mềm 15 Phút + WebSocket `Socket.IO`) — Sprint 1 & 3
1. **REST API Chat bền vững trên PostgreSQL (`group_messages`):**
   - `GET /api/study-groups/{group_id}/messages?before=&limit=30` (Chỉ thành viên `ACTIVE` — `OPEN-05`):
     - Nếu `is_deleted == true`, trả `{ "messageId": "...", "senderId": "...", "senderName": "...", "groupRole": "Member", "content": null, "isDeleted": true, "deletedAt": "...", "createdAt": "..." }` để FE hiển thị *"Tin nhắn đã được thu hồi"*.
   - `POST /api/study-groups/{group_id}/messages` Body: `{ "content": "Tối nay 20h mình ôn quy hoạch động nhé!" }` $\rightarrow$ Lưu `group_messages`, cập nhật `study_groups.last_activity_at = NOW()` (`OPEN-11`), tăng `valid_messages_cnt`, và phát sự kiện `receive_message` qua Socket.IO.
   - `DELETE /api/study-groups/{group_id}/messages/{message_id}` (`OPEN-01`, `BR-11`):
     - Kiểm tra `sender_id == current_user.id` (`403 NOT_MESSAGE_AUTHOR`) và `NOW() - created_at <= 15 minutes` (đọc từ `system_configs.message_delete_window_minutes`; nếu quá hạn trả `403 MESSAGE_DELETE_WINDOW_EXPIRED`).
     - Cập nhật `is_deleted = TRUE, deleted_at = NOW()` (giữ nguyên `content` gốc trong CSDL phục vụ `Moderator`/`Admin` tra cứu khi có báo cáo `FR-CHAT-05`), phát sự kiện Socket `message_deleted`.
2. **Hợp đồng Sự kiện Realtime `Socket.IO` (`/socket.io` — Khớp `socket_service.py`):**

| Chiều | Tên Event | Payload JSON Chuẩn | Mô tả đồng bộ BE ↔ FE |
| :---: | :--- | :--- | :--- |
| FE $\rightarrow$ BE | `join_room` | `{ "roomId": "<groupId>", "senderId": "<userId>", "senderName": "Nguyễn Văn An" }` | Tham gia kênh realtime của phòng học (BE tự gắn prefix `chat:<groupId>`). |
| BE $\rightarrow$ FE | `joined_room` | `{ "roomId": "<groupId>", "history": [MessageDto] }` | Xác nhận đã vào kênh phòng kèm tin nhắn gần nhất. |
| BE $\rightarrow$ FE | `user_joined` | `{ "roomId": "<groupId>", "senderId": "<userId>", "senderName": "...", "timestamp": "..." }` | Thông báo cho các thành viên khác trong phòng. |
| FE $\rightarrow$ BE | `send_message` | `{ "roomId": "<groupId>", "senderId": "<userId>", "senderName": "...", "content": "...", "fileUrl": null }` | Gửi tin nhắn realtime ($\le 2000$ ký tự, `fileUrl` chỉ nhận `http/https`). |
| BE $\rightarrow$ FE | `receive_message` | `{ "messageId": "<uuid>", "roomId": "<groupId>", "senderId": "<userId>", "senderName": "...", "content": "...", "fileUrl": null, "isDeleted": false, "timestamp": "..." }` | Broadcast tin nhắn mới cho toàn bộ socket trong phòng. |
| FE $\leftrightarrow$ BE | `typing` | `{ "roomId": "<groupId>", "senderId": "<userId>", "senderName": "...", "isTyping": true }` | Hiển thị trạng thái *"An đang nhập..."* (bỏ qua `sid` người gửi). |
| BE $\rightarrow$ FE | `message_deleted` | `{ "roomId": "<groupId>", "messageId": "<uuid>", "deletedAt": "..." }` | Cập nhật tức thì dòng tin nhắn thành *"Tin nhắn đã được thu hồi"* trên UI mọi thành viên. |
| FE $\rightarrow$ BE | `leave_room` | `{ "roomId": "<groupId>" }` | Ngắt nhận sự kiện khi chuyển trang hoặc rời nhóm. |
| BE $\rightarrow$ FE | `chat_error` | `{ "message": "Bạn chưa tham gia phòng học này." }` | Báo lỗi validate hoặc chưa `join_room`. |

#### C4. Thông báo (`Notification`) & Dashboard / `AuditLog` — Sprint 2 & 4
1. **`GET /api/notifications?is_read=false&page=1&limit=20`** *(`is_read` hoặc `isRead`; bỏ trống = tất cả; `limit` tối đa 50)* $\rightarrow$ Trả `{ items: [NotificationDto], unreadCount: 3, pagination: { page, limit, total } }`, với `NotificationDto = { notificationId, userId, title, body, linkUrl, isRead, createdAt }`.
2. **`PATCH /api/notifications/{notification_id}/read`** & **`PATCH /api/notifications/read-all`** $\rightarrow$ Đánh dấu đã đọc 1 hoặc toàn bộ thông báo của người dùng hiện tại. `read-all` trả `{ updatedCount, unreadCount: 0 }`; thông báo không thuộc người dùng $\rightarrow$ `404 NOTIFICATION_NOT_FOUND`.
   - **`GET /api/notifications/unread-count`** $\rightarrow$ `{ unreadCount }` (dùng cho huy hiệu chuông).
3. **`GET /api/admin/dashboard/summary?departmentId=`** (`FR-ADMIN-08`):
   - `SchoolAdmin` xem toàn trường (hoặc lọc theo khoa); `DepartmentAdmin` tự động giới hạn trong khoa được giao (`AC-10`).
   - **Response `data`:**
     ```json
     {
       "totalUsers": 320,
       "activeUsers": 295,
       "groupsByStatus": {
         "Pending Approval": 6,
         "Active": 42,
         "Full": 8,
         "Locked": 2,
         "Archived": 5,
         "Rejected": 4
       },
       "groupsByDepartment": [
         { "departmentCode": "CNTT", "departmentName": "Công nghệ thông tin", "count": 28 },
         { "departmentCode": "TOAN", "departmentName": "Toán - Tin học", "count": 14 }
       ],
       "pendingReportsCount": 3,
       "activityTrend7Days": [
         { "date": "2026-12-10", "messages": 145, "files": 18, "newMembers": 22 }
       ]
     }
     ```
4. **`GET /api/admin/audit-logs?actorId=&action=&entityType=&from=&to=&page=1&limit=25`** (`FR-ADMIN-09`):
   - Trả danh sách nhật ký hệ thống sắp xếp `created_at DESC` kèm `actorName`, `actorEmail`, `action`, `entityType`, `entityId`, `reason`, `metadata`, `createdAt`.

---

## 6. SQUAD 5 (`TV-09` BE & `TV-10` FE/QA) — Duyệt/Khóa/Khôi phục Phòng, Kiểm duyệt Chuyển cấp, Lịch rảnh, Video Call Demo & Cron

### 6.1. Bảng Tổng hợp Danh mục API — Squad 5

| Method | Endpoint | Quyền truy cập | Sprint / Task | Truy vết SRS | Trạng thái Repo |
| :---: | :--- | :--- | :---: | :--- | :---: |
| `GET` | `/api/admin/study-groups` | `SchoolAdmin`, `DepartmentAdmin` | S1 / `T-09`, `T-10` | `FR-ADMIN-02`, `FR-ADMIN-04` | Đã đồng bộ BE & FE |
| `POST` | `/api/admin/study-groups` | `SchoolAdmin` | S2 / `T-13` | `FR-GROUP-05`, `BR-05` | Sprint 2 |
| `POST` | `/api/admin/study-groups/{group_id}/approve` | `SchoolAdmin`, `DepartmentAdmin` *(đúng khoa)* | S1 / `T-09`, `T-10` | `FR-GROUP-04`, `OPEN-08`, `AC-04`, `AC-10` | Đã đồng bộ BE & FE |
| `POST` | `/api/admin/study-groups/{group_id}/reject` | `SchoolAdmin`, `DepartmentAdmin` *(đúng khoa)* | S1 / `T-09`, `T-10` | `FR-GROUP-04`, `OPEN-08` | Đã đồng bộ BE & FE |
| `POST` | `/api/admin/study-groups/{group_id}/lock` | `SchoolAdmin`, `DepartmentAdmin` *(đúng khoa)* | S2 / `T-13`, `T-33` | `FR-GROUP-07`, `FR-ADMIN-05` | Sprint 2 / 4 |
| `POST` | `/api/admin/study-groups/{group_id}/unlock` | `SchoolAdmin`, `DepartmentAdmin` *(đúng khoa)* | S2 / `T-13`, `T-33` | `FR-GROUP-07`, `FR-ADMIN-05` | Sprint 2 / 4 |
| `POST` | `/api/admin/study-groups/{group_id}/archive` | `SchoolAdmin`, `DepartmentAdmin` *(đúng khoa)* | S4 / `T-33`, `T-34` | `FR-GROUP-07`, `BR-13` | Sprint 4 |
| `POST` | `/api/admin/study-groups/{group_id}/restore` | **Chỉ `SchoolAdmin`** | S4 / `T-33`, `T-34` | `FR-GROUP-07`, `BR-13`, `OPEN-12`, `AC-09` | Sprint 4 |
| `GET` | `/api/admin/configs` | `SchoolAdmin` | S4 / `T-35` | `FR-GROUP-09` | Sprint 4 |
| `PATCH` | `/api/admin/configs/{config_key}` | `SchoolAdmin` | S4 / `T-35` | `FR-GROUP-09`, `BR-17` | Sprint 4 |
| `GET` | `/api/moderation/reports` | `Moderator`, `DepartmentAdmin`, `SchoolAdmin` | S4 / `T-31`, `T-32` | `FR-REPORT-03`, `OPEN-09`, `AC-11` | Sprint 4 |
| `GET` | `/api/moderation/reports/{report_id}` | `Moderator`, `DepartmentAdmin`, `SchoolAdmin` | S4 / `T-31`, `T-32` | `FR-REPORT-04`, `FR-CHAT-05` | Sprint 4 |
| `POST` | `/api/moderation/reports/{report_id}/claim` | `Moderator`, `DepartmentAdmin`, `SchoolAdmin` | S4 / `T-31`, `T-32` | `FR-REPORT-04` | Sprint 4 |
| `POST` | `/api/moderation/reports/{report_id}/escalate` | `Moderator`, `DepartmentAdmin` | S4 / `T-31`, `T-32` | `FR-REPORT-05`, `OPEN-09`, `AC-11` | Sprint 4 |
| `POST` | `/api/moderation/reports/{report_id}/resolve` | `Moderator`, `DepartmentAdmin`, `SchoolAdmin` | S4 / `T-31`, `T-32` | `FR-REPORT-04..06` | Sprint 4 |
| `POST` | `/api/moderation/reports/{report_id}/reject` | `Moderator`, `DepartmentAdmin`, `SchoolAdmin` | S4 / `T-31`, `T-32` | `FR-REPORT-04..06` | Sprint 4 |
| `GET` | `/api/study-groups/{group_id}/availability` | Group Member (`Active`) | S3 / `T-27`, `T-28` | `FR-TIME-01..03` | Sprint 3 |
| `PUT` | `/api/study-groups/{group_id}/availability/me` | Group Member (`Active`) | S3 / `T-27`, `T-28` | `FR-TIME-01`, `FR-TIME-04`, `OPEN-11` | Sprint 3 |
| `GET` | `/api/study-groups/{group_id}/meetings/active` | Group Member (`Active`) | S3 / `T-29`, `T-30` | `FR-CALL-01..03`, `AC-12` | Sprint 3 |
| `POST` | `/api/study-groups/{group_id}/meetings` | Group Member (`Active`) | S3 / `T-29`, `T-30` | `FR-CALL-01..04`, `BR-16` | Sprint 3 |
| `POST` | `/api/study-groups/{group_id}/meetings/{meeting_id}/end` | Meeting Creator / Group `Leader` | S3 / `T-29`, `T-30` | `FR-CALL-02..03` | Sprint 3 |
| `POST` | `/api/internal/cron/expire-waitlist-invites` | `SchoolAdmin` (Bearer JWT) | S2 / `T-19` | `FR-JOIN-09`, `BR-08`, `OPEN-02` | Sprint 2 |
| `POST` | `/api/internal/cron/check-inactive-groups` | `SchoolAdmin` (Bearer JWT) | S4 / `T-33` | `FR-LIFE-02..05`, `BR-12`, `OPEN-11` | Sprint 4 |

---

### 6.2. Đặc tả Chi tiết Từng Endpoint — Squad 5

#### D1. Quản trị Phòng Cấp Khoa / Trường & Khôi phục 90 Ngày (`OPEN-08`, `OPEN-12`)
1. **`GET /api/admin/study-groups?status=Pending Approval&department_id=`** *(Đã chạy thật & đồng bộ với `adminRoomApi.js`)*
   - `DepartmentAdmin` chỉ thấy phòng thuộc các khoa được gán trong `user_role_assignments`; nếu truyền `department_id` của khoa khác $\rightarrow$ `403 DEPARTMENT_SCOPE_FORBIDDEN` (`AC-10`).
2. **`POST /api/admin/study-groups/{group_id}/approve`** Body: `{ "note": "Đủ điều kiện mở nhóm ôn tập." }` (tùy chọn).
3. **`POST /api/admin/study-groups/{group_id}/reject`** Body: `{ "rejection_reason": "Mục tiêu phòng trùng lặp và thiếu mô tả môn học cụ thể." }` *(bắt buộc có lý do — `400 REJECTION_REASON_REQUIRED`)*.
4. **`POST /api/admin/study-groups`** (Chỉ `SchoolAdmin` — `FR-GROUP-05`, `BR-05`)
   - Tạo phòng trực tiếp ở trạng thái `'Active'` mà không qua `Pending Approval`, có thể truyền `leaderId` để chỉ định Trưởng nhóm ngay.
5. **`POST /api/admin/study-groups/{group_id}/lock`**, **`/unlock`**, **`/archive`**
   - Body bắt buộc cho `lock` và `archive`: `{ "reason": "..." }`. Ghi `audit_logs` (`LOCK_GROUP` / `UNLOCK_GROUP` / `ARCHIVE_GROUP`) và gửi `Notification` cho toàn bộ thành viên nhóm. Khi `archive`, đặt `archived_at = NOW()`.
6. **`POST /api/admin/study-groups/{group_id}/restore`** (**Chỉ `SchoolAdmin`** — `OPEN-12`, `AC-09`)
   - **Request Body:** `{ "reason": "Chấp thuận khiếu nại chính đáng của Trưởng nhóm sau kỳ thi giữa kỳ." }`
   - **Logic:** Kiểm tra phòng đang `'Archived'` và nằm trong thời hạn lưu trữ (`archived_retention_days >= 90` ngày) $\rightarrow$ khôi phục trạng thái về `'Active'` (hoặc `'Full'` nếu sĩ số đang chạm `max_members`), reset `archived_at = NULL, inactivity_warned_at = NULL, last_activity_at = NOW()`, ghi `audit_logs` (`RESTORE_GROUP`) & gửi `Notification`. `DepartmentAdmin` gọi vào trả `403 FORBIDDEN`.

#### D2. Hàng đợi Kiểm duyệt & Chuyển cấp `Escalated` (`OPEN-09`, `AC-11`) — Sprint 4 (`T-31`, `T-32`)
1. **`GET /api/moderation/reports?status=New&departmentId=&targetType=&page=1&limit=20`**
   - `Moderator`: chỉ thấy báo cáo thuộc phạm vi Khoa / `assigned_category` được phân công (hoặc hàng đợi chung nếu không giới hạn).
   - `DepartmentAdmin`: thấy các báo cáo thuộc Khoa mình quản lý (đặc biệt các báo cáo đã `'Escalated'` lên Khoa).
   - `SchoolAdmin`: thấy toàn bộ báo cáo toàn trường.
2. **`GET /api/moderation/reports/{report_id}`**
   - Trả chi tiết báo cáo kèm **`evidenceSnapshot`** (bao gồm cả nội dung gốc của tin nhắn/tài liệu đã bị `soft-delete` theo `FR-CHAT-05` hoặc thông tin đánh giá bị khiếu nại theo `FR-RATE-06`) và lịch sử `actions: [ModerationActionDto]`.
3. **`POST /api/moderation/reports/{report_id}/claim`** $\rightarrow$ Tiếp nhận xử lý (`status: 'New' -> 'In Review'`, `assigned_to = current_user.id`, ghi `moderation_actions` `'CLAIM'`).
4. **`POST /api/moderation/reports/{report_id}/escalate`** (`FR-REPORT-05`, `OPEN-09`)
   - **Request Body:**
     ```json
     {
       "escalateTo": "DepartmentAdmin",
       "note": "Phát hiện nhóm chia sẻ đề thi nội bộ chưa công bố của Khoa CNTT, đề xuất Admin khoa khóa phòng."
     }
     ```
     *(`escalateTo` nhận `"DepartmentAdmin"` hoặc `"SchoolAdmin"`).*
   - Cập nhật `reports.status = 'Escalated'`, ghi `moderation_actions` & `audit_logs`, gửi `Notification` tới cấp quản trị tương ứng.
5. **`POST /api/moderation/reports/{report_id}/resolve`** & **`/reject`**
   - Body: `{ "resolutionNote": "...", "hideTargetContent": true }` $\rightarrow$ Chuyển trạng thái sang `'Resolved'` hoặc `'Rejected'` (`No Violation`), lưu `moderation_actions` & `audit_logs`, gửi thông báo kết quả cho người báo cáo.

#### D3. Lịch Rảnh Nhóm (`FR-TIME`) & Video Call Mô phỏng (`FR-CALL`) — Sprint 3 (`T-27` → `T-30`)
1. **`GET /api/study-groups/{group_id}/availability`**
   - **Response `200 OK`:** Trả toàn bộ các ô giờ rảnh của nhóm kèm danh sách khung giờ tối ưu (`recommendedSlots`) để FE tô màu highlight (`FR-TIME-02..03`):
     ```json
     {
       "success": true,
       "message": "Lấy lịch rảnh nhóm thành công.",
       "data": {
         "groupId": "a1b2c3d4-0000-4000-8000-000000000001",
         "totalActiveMembers": 6,
         "memberSlots": [
           {
             "slotId": "c1000000-0000-4000-8000-000000000001",
             "userId": "550e8400-e29b-41d4-a716-446655440000",
             "fullName": "Nguyễn Văn An",
             "dayOfWeek": 2,
             "startTime": "19:00",
             "endTime": "21:00"
           }
         ],
         "recommendedSlots": [
           {
             "dayOfWeek": 2,
             "startTime": "19:00",
             "endTime": "21:00",
             "availableCount": 5,
             "availableMembers": ["Nguyễn Văn An", "Trần Bình", "Lê Chi", "Phạm Dũng", "Võ Em"]
           }
         ]
       }
     }
     ```
2. **`PUT /api/study-groups/{group_id}/availability/me`**
   - **Request Body:** Thay thế danh sách khung giờ rảnh trong tuần của thành viên hiện tại:
     ```json
     {
       "slots": [
         { "dayOfWeek": 2, "startTime": "19:00", "endTime": "21:00" },
         { "dayOfWeek": 4, "startTime": "19:00", "endTime": "21:00" }
       ]
     }
     ```
   - **Quy tắc chống spam `OPEN-11` (`FR-TIME-04`):** Backend so sánh tập `slots` mới với tập `slots` cũ trong DB; chỉ khi **có thay đổi dữ liệu thực chất** mới cập nhật `study_groups.last_activity_at = NOW()` và cộng `schedule_updates_cnt`.
3. **Video Call Mô phỏng (`FR-CALL-01..04`, `BR-16`, `AC-12`):**
   - `GET /api/study-groups/{group_id}/meetings/active` $\rightarrow$ Lấy phiên họp đang `'In Progress'` của phòng (hoặc `data: null` nếu chưa có phiên họp nào mở).
   - `POST /api/study-groups/{group_id}/meetings` Body: `{ "title": "Họp nhóm giải đề giữa kỳ" }` $\rightarrow$ Khởi tạo `simulated_meetings` (`status = 'In Progress', started_at = NOW()`). Các thao tác bật/tắt Mic, Camera, Share Screen, Raise Hand được mô phỏng mượt mà trên state UI/Socket phòng họp mà không tạo kết nối WebRTC media thực tế.
   - `POST /api/study-groups/{group_id}/meetings/{meeting_id}/end` $\rightarrow$ Kết thúc phiên họp (`status = 'Ended', ended_at = NOW()`).

#### D4. Tiến trình Tự động Định thời (Cron Jobs & Endpoint Kích hoạt Kiểm thử QA)
Để `TV-10` (QA Lead) kiểm chứng trực tiếp `AC-05` (Waitlist 24h) và `AC-09` (Không hoạt động 14+7 ngày) trong buổi bảo vệ đồ án mà không phải chờ đồng hồ trôi 21 ngày thực tế, Squad 5 cung cấp cả Background Scheduler lẫn 2 API kích hoạt có bảo vệ quyền `SchoolAdmin` (Bearer JWT, `403` nếu không đủ quyền):
1. **`POST /api/internal/cron/expire-waitlist-invites`** (`OPEN-02`)
   - Quét các bản ghi `join_requests` có `status = 'Waitlisted' AND offer_expires_at <= NOW()` $\rightarrow$ chuyển sang `'Expired'`, tự động mời người kế tiếp trong hàng đợi (`+24h`); nếu hết người chờ thì đổi phòng từ `'Full'` về `'Active'`. Dùng chung advisory lock với tiến trình quét nền (mặc định 60 giây, cấu hình `WAITLIST_CRON_ENABLED` / `WAITLIST_CRON_INTERVAL_SECONDS`). Trả thống kê `{ expiredCount, newlyInvitedCount, reopenedGroupsCount, failedGroupCount }`; nếu worker khác đang giữ khóa thì trả `200` kèm `skippedLock: 1` và không quét lượt đó.
2. **`POST /api/internal/cron/check-inactive-groups`** (`BR-12`, `OPEN-11`, `AC-09`)
   - Quét các phòng `'Active'` / `'Full'`:
     - Nếu `NOW() - last_activity_at >= 14 days` và `inactivity_warned_at IS NULL` $\rightarrow$ đặt `inactivity_warned_at = NOW()`, gửi `Notification` cảnh báo cho cả nhóm.
     - Nếu `inactivity_warned_at IS NOT NULL` và `NOW() - last_activity_at >= 21 days` (14 + 7 ngày) $\rightarrow$ chuyển phòng sang `'Archived'`, `archived_at = NOW()`, ghi `audit_logs` (`AUTO_ARCHIVE_INACTIVE_GROUP`) & gửi `Notification` cho Admin phụ trách.
   - Trả thống kê `{ warnedGroupsCount, archivedGroupsCount }`.

---

## 7. Danh mục Mã lỗi Chuẩn Toàn Dự án (`Global ErrorCode Registry`)

Frontend dựa vào trường `errorCode` trong JSON lỗi để xử lý điều hướng (ví dụ `TOKEN_EXPIRED` $\rightarrow$ chuyển về `/login`) hoặc hiển thị thông báo tiếng Việt nhất quán:

| HTTP Status | `errorCode` | Ý nghĩa & Hành động gợi ý cho Frontend |
| :---: | :--- | :--- |
| `400` | `INVALID_REQUEST` | Dữ liệu form sai định dạng Pydantic (đọc mảng `details` để bôi đỏ đúng ô input). |
| `400` | `EMAIL_DOMAIN_NOT_ALLOWED` | Email không thuộc domain trường (`student.hcmus.edu.vn`, `hcmus.edu.vn`). |
| `400` | `OTP_INVALID` / `OTP_EXPIRED` | Mã OTP sai hoặc đã quá 5 phút (hiện nút Gửi lại mã). |
| `400` | `PURPOSE_COMMITMENT_REQUIRED` / `PURPOSE_NOT_COMMITTED` | Chưa tích ô cam kết sử dụng phòng học đúng mục đích. |
| `400` | `INVALID_FILE_TYPE` / `INVALID_FILE_SIGNATURE` | Định dạng tệp không nằm trong whitelist (`jpg/jpeg/png/webp/pdf/docx`) hoặc magic bytes không khớp đuôi tệp (`upload_security.py`). |
| `400` | `REJECTION_REASON_REQUIRED` / `REASON_REQUIRED` | Admin từ chối duyệt / khóa phòng nhưng để trống lý do. |
| `400` | `LOCK_REASON_REQUIRED` | SchoolAdmin khóa tạm thời / vô hiệu hóa tài khoản nhưng để trống lý do. |
| `400` | `DEPARTMENT_REQUIRED` / `DEPARTMENT_NOT_FOUND` | Gán `DepartmentAdmin` thiếu khoa, hoặc mã khoa không tồn tại. |
| `400` | `SELF_REVIEW_FORBIDDEN` | Thành viên tự gửi đánh giá đóng góp cho chính mình. |
| `400` | `WAITLIST_OFFER_EXPIRED` | Đã quá thời hạn giữ chỗ 24 giờ từ danh sách chờ. |
| `401` | `UNAUTHORIZED` / `INVALID_TOKEN` / `TOKEN_EXPIRED` | Chưa đăng nhập hoặc JWT hết hạn $\rightarrow$ FE gọi `clearAuthSession()` và chuyển về `/login`. |
| `401` | `INVALID_CREDENTIALS` | Sai email hoặc mật khẩu khi đăng nhập. |
| `403` | `ACCOUNT_NOT_VERIFIED` | Tài khoản đang `Pending Verification` $\rightarrow$ FE chuyển hướng sang `/verify-otp`. |
| `403` | `ACCOUNT_LOCKED` / `ACCOUNT_NOT_ACTIVE` | Tài khoản đang bị `Temporarily Suspended` hoặc `Disabled`. |
| `403` | `FORBIDDEN` | Vai trò hệ thống không đủ quyền truy cập endpoint quản trị. |
| `403` | `DEPARTMENT_SCOPE_FORBIDDEN` | `DepartmentAdmin` thao tác sang phòng hoặc báo cáo của Khoa khác (`AC-10`). |
| `403` | `NOT_GROUP_MEMBER` / `GROUP_ROLE_FORBIDDEN` | Không phải thành viên `ACTIVE` của phòng (hoặc đã rời nhóm — `OPEN-05`) / không phải `Leader`/`ViceLeader`. |
| `403` | `GROUP_NOT_ACCESSIBLE` | Phòng đang `Pending Approval`, `Locked`, `Rejected` hoặc `Archived` (`AC-09`). |
| `403` | `INVALID_INVITE_CODE` | Nhập sai mã tham gia đối với phòng `Private`. |
| `403` | `MESSAGE_DELETE_WINDOW_EXPIRED` | Quá thời hạn 15 phút thu hồi tin nhắn chat (`OPEN-01`). |
| `403` | `FILE_DELETE_WINDOW_EXPIRED` | Quá thời hạn 24 giờ xóa mềm tài liệu (`OPEN-01`). |
| `403` | `DOWNLOAD_NOT_APPROVED` | Chưa được chủ sở hữu tệp chấp thuận yêu cầu tải tệp gốc (`BR-14`). |
| `404` | `USER_NOT_FOUND` / `STUDENT_NOT_FOUND` | Không tìm thấy người dùng hoặc hồ sơ sinh viên. |
| `404` | `GROUP_NOT_FOUND` / `DEPARTMENT_NOT_FOUND` | Không tìm thấy phòng học hoặc mã Khoa. |
| `409` | `EMAIL_ALREADY_REGISTERED` / `EMAIL_VERIFICATION_PENDING` | Email đã tồn tại (nếu đang chờ xác thực $\rightarrow$ điều hướng sang gửi lại OTP). |
| `409` | `STUDENT_CODE_ALREADY_EXISTS` | Mã số sinh viên (`student_code`) bị trùng với tài khoản khác. |
| `409` | `MAX_GROUPS_REACHED` | Chạm trần tối đa **10 nhóm hoạt động** (`BR-03`, `AC-03`). |
| `409` | `GROUP_FULL_USE_WAITLIST` | Phòng vừa đủ chỗ $\rightarrow$ FE tự động đổi nút sang *"Đăng ký Danh sách chờ (Waitlist)"*. |
| `409` | `WAITLIST_FULL` | Hàng đợi chờ của phòng đã đủ tối đa **5 người** (`OPEN-02`). |
| `409` | `FILE_ALREADY_APPROVED_FOR_DOWNLOAD` | Không thể xóa tài liệu dù còn trong 24h vì đã duyệt cấp quyền tải cho thành viên khác (`OPEN-01`). |
| `409` | `GROUP_NOT_PENDING_APPROVAL` / `CREATOR_NOT_ACTIVE` | Phòng không còn ở trạng thái chờ duyệt hoặc tài khoản người tạo đã bị khóa khi Admin bấm duyệt. |
| `413` | `FILE_TOO_LARGE` | Tệp tải lên vượt quá dung lượng tối đa cho phép **5MB** (`upload_security.py`). |
| `429` | `OTP_ATTEMPTS_EXCEEDED` / `OTP_RESEND_COOLDOWN` / `OTP_RESEND_LIMIT_REACHED` | Chạm ngưỡng chống brute-force / giới hạn gửi lại OTP. |
| `429` | `REVIEW_COOLDOWN_ACTIVE` | Đã đánh giá thành viên này trong chu kỳ hiện tại (`FR-RATE-04`). |
| `502` / `503` | `UPLOAD_FAILED` / `STORAGE_NOT_CONFIGURED` / `OTP_DELIVERY_FAILED` / `DATABASE_UNAVAILABLE` | Lỗi dịch vụ lưu trữ tệp, máy chủ gửi email SMTP hoặc chưa bật kết nối PostgreSQL (`db.py`). |
