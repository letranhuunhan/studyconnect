# Tài liệu API Quản trị Tài khoản & Phân công Phạm vi (T-13)

Tài liệu đặc tả các endpoint Backend cho tính năng **Admin trường khóa/mở khóa tài khoản sinh viên, tạo và phân công phạm vi Admin khoa (`DepartmentAdmin`) / Người kiểm duyệt (`Moderator`)** (theo SRS v0.3: `FR-AUTH-06`, `FR-ADMIN-01`, `FR-ADMIN-06`, `BR-17`, `NFR-AUD-01`, `OPEN-08`, `OPEN-09`).

---

## 1. Quy ước chung

- **Base URL**: `VITE_API_BASE_URL` (local mặc định `http://localhost:8000`)
- **Prefix**: `/api/admin/users`
- **Xác thực & Phân quyền**:
  - Mọi endpoint trong tài liệu này **bắt buộc** gửi header:
    ```http
    Authorization: Bearer <access_token>
    ```
  - **Chỉ vai trò `SchoolAdmin` (Admin trường)** được phép gọi. Tài khoản `Student`, `Moderator`, `DepartmentAdmin` sẽ nhận `403 FORBIDDEN`.
  - Thiếu token hoặc token hết hạn/không hợp lệ trả `401`.
- **Chuẩn JSON phản hồi**:
  - Thành công:
    ```json
    {
      "success": true,
      "message": "Mô tả kết quả",
      "data": {}
    }
    ```
  - Thất bại:
    ```json
    {
      "success": false,
      "errorCode": "MA_LOI",
      "message": "Thông báo lỗi tiếng Việt"
    }
    ```
- **Lưu ý key đầu vào**: Các API `POST` / `PUT` / `PATCH` hỗ trợ cả `snake_case` và `camelCase` cho trường dữ liệu (ví dụ `full_name` hoặc `fullName`, `department_ids` hoặc `departmentIds`, `assigned_category` hoặc `assignedCategory`). Dữ liệu trả về (`data`) dùng thống nhất `camelCase` giống module `/api/admin/study-groups`.

---

## 2. Danh sách nhanh các Endpoint

| STT | Method | Đường dẫn | Mô tả |
| :-: | :--- | :--- | :--- |
| 1 | `GET` | `/api/admin/users` | Lấy danh sách, tìm kiếm & lọc tài khoản (có phân trang) |
| 2 | `GET` | `/api/admin/users/{user_id}` | Xem chi tiết 1 tài khoản kèm danh sách vai trò & phạm vi |
| 3 | `PATCH` | `/api/admin/users/{user_id}/status` | Khóa tạm thời / Vô hiệu hóa / Mở khóa tài khoản |
| 4 | `POST` | `/api/admin/users/staff` | Tạo mới tài khoản `DepartmentAdmin` hoặc `Moderator` + gán phạm vi |
| 5 | `PUT` | `/api/admin/users/{user_id}/roles` | Gán hoặc cập nhật phạm vi `DepartmentAdmin` / `Moderator` cho tài khoản đã có |
| 6 | `DELETE` | `/api/admin/users/{user_id}/roles/{assignment_id}` | Thu hồi một phân công vai trò/phạm vi cụ thể |

*(Gợi ý cho FE: dùng `GET /api/study-groups/departments` đã có sẵn để lấy danh sách Khoa đổ vào dropdown chọn `department_ids`.)*

---

## 3. Chi tiết từng Endpoint

### 3.1. Danh sách & tìm kiếm tài khoản
- **Endpoint**: `GET /api/admin/users`
- **Query Params** (tất cả đều tùy chọn):
  - `q`: từ khóa tìm theo `email`, `full_name`, hoặc `student_code`
  - `status`: `Pending Verification` | `Active` | `Temporarily Suspended` | `Disabled`
  - `role`: `Student` | `Moderator` | `DepartmentAdmin` | `SchoolAdmin`
  - `department_id` (hoặc `departmentId`): UUID khoa (lọc theo khoa được gán vai trò hoặc khoa trong hồ sơ sinh viên)
  - `page`: số trang, mặc định `1` (`>= 1`)
  - `limit`: số dòng/trang, mặc định `20` (`1..50`)

**Response `200 OK`:**
```json
{
  "success": true,
  "message": "Lấy danh sách tài khoản thành công.",
  "data": {
    "items": [
      {
        "userId": "a1b2c3d4-0000-4000-8000-000000000001",
        "email": "22120001@student.hcmus.edu.vn",
        "fullName": "Nguyễn Văn A",
        "avatarUrl": null,
        "status": "Active",
        "studentCode": "22120001",
        "departmentId": "d1000000-0000-4000-8000-000000000001",
        "departmentName": "Công nghệ Thông tin",
        "roles": [
          {
            "assignmentId": "r1000000-0000-4000-8000-000000000001",
            "role": "Student",
            "departmentId": null,
            "departmentCode": null,
            "departmentName": null,
            "assignedCategory": null,
            "assignedBy": null,
            "createdAt": "2026-12-10T08:00:00+00:00"
          }
        ],
        "createdAt": "2026-12-10T08:00:00+00:00",
        "updatedAt": "2026-12-10T08:05:00+00:00"
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 20
  }
}
```

---

### 3.2. Xem chi tiết tài khoản
- **Endpoint**: `GET /api/admin/users/{user_id}`
- **Path Param**: `user_id` (UUID)

**Response `200 OK`:**
```json
{
  "success": true,
  "message": "Lấy thông tin tài khoản thành công.",
  "data": {
    "userId": "a1b2c3d4-0000-4000-8000-000000000002",
    "email": "admin.cntt@hcmus.edu.vn",
    "fullName": "Trần Quản Trị Khoa",
    "avatarUrl": null,
    "status": "Active",
    "studentCode": null,
    "departmentId": null,
    "departmentName": null,
    "roles": [
      {
        "assignmentId": "r1000000-0000-4000-8000-000000000002",
        "role": "DepartmentAdmin",
        "departmentId": "d1000000-0000-4000-8000-000000000001",
        "departmentCode": "CNTT",
        "departmentName": "Công nghệ Thông tin",
        "assignedCategory": null,
        "assignedBy": "a1b2c3d4-0000-4000-8000-000000000099",
        "createdAt": "2026-12-16T10:00:00+00:00"
      }
    ],
    "createdAt": "2026-12-16T10:00:00+00:00",
    "updatedAt": "2026-12-16T10:00:00+00:00"
  }
}
```

---

### 3.3. Khóa tạm thời / Vô hiệu hóa / Mở khóa tài khoản
- **Endpoint**: `PATCH /api/admin/users/{user_id}/status`
- **Nghiệp vụ**:
  - `status` nhận một trong 3 giá trị:
    - `"Temporarily Suspended"`: khóa tạm thời (bắt buộc nhập `reason`)
    - `"Disabled"`: vô hiệu hóa tài khoản (bắt buộc nhập `reason`)
    - `"Active"`: mở khóa tài khoản đang bị khóa (`reason` tùy chọn)
  - Không cho phép tự khóa chính mình (`400 CANNOT_MODIFY_OWN_STATUS`).
  - Không cho phép khóa tài khoản có vai trò `SchoolAdmin` (`403 CANNOT_LOCK_SCHOOL_ADMIN`).
  - Không cho phép thay đổi trạng thái (khóa, vô hiệu hóa hoặc mở khóa) tài khoản đang `Pending Verification` (`409 CANNOT_MODIFY_PENDING_USER`, bảo toàn `AC-02`).
  - Hiệu lực tức thì: ngay sau khi khóa, JWT hiện tại của người dùng đó sẽ bị chặn `403` ở mọi API bảo vệ.
  - Tự động ghi `audit_logs` (`SUSPEND_USER` / `DISABLE_USER` / `UNLOCK_USER`) và gửi thông báo `notifications`.

**Request Body (khóa tài khoản):**
```json
{
  "status": "Temporarily Suspended",
  "reason": "Vi phạm nội quy cộng đồng: gửi nội dung spam trong phòng học."
}
```

**Request Body (mở khóa tài khoản):**
```json
{
  "status": "Active",
  "reason": "Đã hết thời hạn kỷ luật và xác minh khiếu nại."
}
```

**Response `200 OK`:**
```json
{
  "success": true,
  "message": "Khóa tạm thời tài khoản thành công.",
  "data": {
    "userId": "a1b2c3d4-0000-4000-8000-000000000001",
    "email": "22120001@student.hcmus.edu.vn",
    "fullName": "Nguyễn Văn A",
    "avatarUrl": null,
    "status": "Temporarily Suspended",
    "studentCode": "22120001",
    "departmentId": "d1000000-0000-4000-8000-000000000001",
    "departmentName": "Công nghệ Thông tin",
    "roles": [
      {
        "assignmentId": "r1000000-0000-4000-8000-000000000001",
        "role": "Student",
        "departmentId": null,
        "departmentCode": null,
        "departmentName": null,
        "assignedCategory": null,
        "assignedBy": null,
        "createdAt": "2026-12-10T08:00:00+00:00"
      }
    ],
    "createdAt": "2026-12-10T08:00:00+00:00",
    "updatedAt": "2026-12-16T11:30:00+00:00"
  }
}
```

---

### 3.4. Tạo tài khoản Admin khoa / Người kiểm duyệt
- **Endpoint**: `POST /api/admin/users/staff`
- **Nghiệp vụ**:
  - Email phải thuộc whitelist domain trường (`system_configs.allowed_email_domains`) và chưa tồn tại (`409`).
  - Mật khẩu từ 8 đến 72 byte UTF-8.
  - Tài khoản tạo ra ở trạng thái **`Active`** ngay (không cần xác thực OTP) để đăng nhập bằng `POST /api/auth/login`.
  - `role`: chỉ nhận `"DepartmentAdmin"` hoặc `"Moderator"`.
    - Nếu là `"DepartmentAdmin"`: **bắt buộc** `department_ids` có ít nhất 1 mã khoa hợp lệ.
    - Nếu là `"Moderator"`: `department_ids` có thể để rỗng `[]` (phụ trách hàng đợi chung toàn trường) hoặc truyền 1+ mã khoa; `assigned_category` tùy chọn (ví dụ `"Spam"`, `"Academic"`, `"Harassment"`, `"General"`).
  - Tự động ghi `audit_logs` (`CREATE_STAFF_USER`) và gửi thông báo chào mừng vào `notifications`.

**Request Body (tạo Admin khoa):**
```json
{
  "email": "admin.cntt@hcmus.edu.vn",
  "full_name": "Trần Quản Trị Khoa",
  "password": "Password123!",
  "role": "DepartmentAdmin",
  "department_ids": [
    "d1000000-0000-4000-8000-000000000001"
  ]
}
```

**Request Body (tạo Moderator hàng đợi chung):**
```json
{
  "email": "mod.general@hcmus.edu.vn",
  "full_name": "Lê Kiểm Duyệt",
  "password": "Password123!",
  "role": "Moderator",
  "department_ids": [],
  "assigned_category": "Spam"
}
```

**Response `201 Created`:**
```json
{
  "success": true,
  "message": "Tạo tài khoản quản trị thành công.",
  "data": {
    "userId": "a1b2c3d4-0000-4000-8000-000000000002",
    "email": "admin.cntt@hcmus.edu.vn",
    "fullName": "Trần Quản Trị Khoa",
    "avatarUrl": null,
    "status": "Active",
    "studentCode": null,
    "departmentId": null,
    "departmentName": null,
    "roles": [
      {
        "assignmentId": "r1000000-0000-4000-8000-000000000002",
        "role": "DepartmentAdmin",
        "departmentId": "d1000000-0000-4000-8000-000000000001",
        "departmentCode": "CNTT",
        "departmentName": "Công nghệ Thông tin",
        "assignedCategory": null,
        "assignedBy": "a1b2c3d4-0000-4000-8000-000000000099",
        "createdAt": "2026-12-16T11:35:00+00:00"
      }
    ],
    "createdAt": "2026-12-16T11:35:00+00:00",
    "updatedAt": "2026-12-16T11:35:00+00:00"
  }
}
```

---

### 3.5. Gán hoặc cập nhật phạm vi Admin khoa / Moderator cho tài khoản có sẵn
- **Endpoint**: `PUT /api/admin/users/{user_id}/roles`
- **Nghiệp vụ**:
  - Áp dụng cho tài khoản đang `Active` (`409 USER_NOT_ACTIVE` nếu chưa kích hoạt hoặc đang bị khóa).
  - Thay thế toàn bộ danh sách phạm vi thuộc vai trò `role` được gửi lên (`DepartmentAdmin` hoặc `Moderator`) mà **không làm mất** các vai trò khác của user (ví dụ vẫn giữ `Student`).
  - Tự động khử trùng `department_ids` và chống trùng lặp khi `department_id` là `null`.
  - Ghi `audit_logs` (`UPDATE_USER_ROLE_SCOPE`) lưu phạm vi cũ & mới + gửi `notifications`.

**Request Body:**
```json
{
  "role": "DepartmentAdmin",
  "department_ids": [
    "d1000000-0000-4000-8000-000000000001",
    "d1000000-0000-4000-8000-000000000002"
  ],
  "reason": "Phân công kiêm nhiệm quản trị Khoa Toán - Tin học."
}
```

**Response `200 OK`:**
```json
{
  "success": true,
  "message": "Cập nhật phân công vai trò thành công.",
  "data": {
    "userId": "a1b2c3d4-0000-4000-8000-000000000002",
    "email": "admin.cntt@hcmus.edu.vn",
    "fullName": "Trần Quản Trị Khoa",
    "avatarUrl": null,
    "status": "Active",
    "studentCode": null,
    "departmentId": null,
    "departmentName": null,
    "roles": [
      {
        "assignmentId": "r1000000-0000-4000-8000-000000000010",
        "role": "DepartmentAdmin",
        "departmentId": "d1000000-0000-4000-8000-000000000001",
        "departmentCode": "CNTT",
        "departmentName": "Công nghệ Thông tin",
        "assignedCategory": null,
        "assignedBy": "a1b2c3d4-0000-4000-8000-000000000099",
        "createdAt": "2026-12-16T11:40:00+00:00"
      },
      {
        "assignmentId": "r1000000-0000-4000-8000-000000000011",
        "role": "DepartmentAdmin",
        "departmentId": "d1000000-0000-4000-8000-000000000002",
        "departmentCode": "TOAN",
        "departmentName": "Toán - Tin học",
        "assignedCategory": null,
        "assignedBy": "a1b2c3d4-0000-4000-8000-000000000099",
        "createdAt": "2026-12-16T11:40:00+00:00"
      }
    ],
    "createdAt": "2026-12-16T11:35:00+00:00",
    "updatedAt": "2026-12-16T11:40:00+00:00"
  }
}
```

---

### 3.6. Thu hồi một phân công vai trò / phạm vi
- **Endpoint**: `DELETE /api/admin/users/{user_id}/roles/{assignment_id}`
- **Query Param tùy chọn**: `reason` (lý do thu hồi, lưu vào `audit_logs`)
- **Nghiệp vụ**:
  - Chỉ cho phép thu hồi các phân công `DepartmentAdmin` hoặc `Moderator`; không cho phép thu hồi `SchoolAdmin` hoặc `Student` (`403 CANNOT_REVOKE_PROTECTED_ROLE`).
  - Ghi `audit_logs` (`REVOKE_USER_ROLE`) và gửi `notifications`.

**Response `200 OK`:**
```json
{
  "success": true,
  "message": "Thu hồi phân công vai trò thành công.",
  "data": {
    "userId": "a1b2c3d4-0000-4000-8000-000000000002",
    "email": "admin.cntt@hcmus.edu.vn",
    "fullName": "Trần Quản Trị Khoa",
    "avatarUrl": null,
    "status": "Active",
    "studentCode": null,
    "departmentId": null,
    "departmentName": null,
    "roles": [],
    "createdAt": "2026-12-16T11:35:00+00:00",
    "updatedAt": "2026-12-16T11:45:00+00:00"
  }
}
```

---

## 4. Bảng mã lỗi (`errorCode`) cho FE xử lý

| HTTP Status | `errorCode` | Khi nào xảy ra |
| :---: | :--- | :--- |
| `400` | `INVALID_REQUEST` | Dữ liệu body/query sai định dạng hoặc thiếu trường bắt buộc |
| `400` | `LOCK_REASON_REQUIRED` | Khóa/vô hiệu hóa tài khoản nhưng không nhập `reason` |
| `400` | `CANNOT_MODIFY_OWN_STATUS` | Admin trường cố tự khóa/đổi trạng thái chính mình |
| `400` | `EMAIL_DOMAIN_NOT_ALLOWED` | Email tài khoản mới không thuộc domain trường |
| `400` | `DEPARTMENT_REQUIRED` | Tạo/gán `DepartmentAdmin` mà `department_ids` rỗng |
| `400` | `DEPARTMENT_NOT_FOUND` | Một hoặc nhiều mã khoa trong `department_ids` không tồn tại |
| `401` | `UNAUTHORIZED` / `INVALID_TOKEN` / `TOKEN_EXPIRED` | Thiếu token, token sai hoặc hết hạn |
| `403` | `FORBIDDEN` | Người gọi không phải `SchoolAdmin` |
| `403` | `CANNOT_LOCK_SCHOOL_ADMIN` | Cố khóa hoặc vô hiệu hóa tài khoản `SchoolAdmin` |
| `403` | `CANNOT_REVOKE_PROTECTED_ROLE` | Cố thu hồi vai trò `SchoolAdmin` hoặc `Student` |
| `404` | `USER_NOT_FOUND` | Không tìm thấy `user_id` |
| `404` | `ROLE_ASSIGNMENT_NOT_FOUND` | Không tìm thấy `assignment_id` thuộc `user_id` |
| `409` | `USER_STATUS_UNCHANGED` | Trạng thái mới trùng với trạng thái hiện tại |
| `409` | `CANNOT_MODIFY_PENDING_USER` | Cố thay đổi trạng thái tài khoản đang `Pending Verification` |
| `409` | `USER_NOT_ACTIVE` | Cố phân công vai trò cho tài khoản không ở trạng thái `Active` |
| `409` | `EMAIL_ALREADY_REGISTERED` | Email đã tồn tại khi tạo tài khoản staff mới |
