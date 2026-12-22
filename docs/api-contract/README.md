# BỘ TÀI LIỆU TỪ ĐIỂN DỮ LIỆU & API CONTRACT (TASK T-11)

> **Dự án:** University Learning Community (`StudyConnect` — MVP, SRS v0.3)  
> **Mã Task:** `T-11` (Sprint 2)  
> **Người thực hiện:** `TV-01` – Trần Nguyễn Thanh Quý (BA / PM – Squad 1)  
> **Người phê duyệt đối ứng (Reviewer):** `TV-02` – Ngô Mỹ Khánh Băng (UI/UX Designer – Squad 1)  
> **Đối tượng sử dụng:** Toàn bộ **4 Squad Phát triển** (`Squad 2`, `Squad 3`, `Squad 4`, `Squad 5`) — Đồng bộ 100% Database ↔ Backend (FastAPI) ↔ Frontend (React/Vite) ↔ QA Testing.

---

## 1. Cấu trúc Thư mục Gói Tài liệu (`docs/api-contract/`)

Toàn bộ sản phẩm của Task `T-11` được đóng gói gọn trong **1 thư mục độc lập** `docs/api-contract/` nhằm tuân thủ quy tắc *"Không tự ý sửa ngoài phạm vi thư mục Squad"* và tránh tuyệt đối xung đột (`merge conflict`) khi mở Pull Request vào nhánh `develop`:

```text
docs/api-contract/
├── README.md                              # Hướng dẫn sử dụng, đồng bộ BE-FE & mẫu mở Pull Request
├── Data_Dictionary.md                     # Từ điển dữ liệu chi tiết: 10 ENUMs, ERD 20 bảng, 8 Indexes, 9 Configs & Ma trận R/W 4 Squad
├── API_Contract_4_Squads.md               # Đặc tả API Contract đồng bộ BE-FE cho 4 Squad (REST + Socket.IO + Global ErrorCode)
├── openapi.yaml                           # Đặc tả chuẩn OpenAPI 3.0.3 (Swagger) cho toàn bộ hệ thống
└── StudyConnect_Postman_Collection.json   # Bộ Postman Collection v2.1 chia sẵn theo 4 Squad kèm script tự lưu JWT
```

---

## 2. Checklist Đồng bộ BE ↔ FE Theo Từng Squad (Áp dụng ngay Sprint 2)

| Squad | Thành viên (BE / FE) | Nhánh Squad | Điểm cốt lõi cần bám sát trong Bộ Contract này |
| :--- | :--- | :--- | :--- |
| **Squad 2** | `TV-03` Nhân (BE)<br>`TV-04` Thiện (FE) | `squad-2/auth-users` | 1. Mở rộng `POST /api/auth/register` nhận thêm `student_code` & `department_id` (`OPEN-10`); FE lấy danh sách Khoa UUID từ `GET /api/study-groups/departments`.<br>2. Nối thật `loginUser()` ở `authApi.js` vào `POST /api/auth/login` (lưu `data.access_token` vào `studyconnect_access_token`).<br>3. API đánh giá 50/50 (`FR-RATE`) **tuyệt đối ẩn danh `reviewer_id`** đối với sinh viên và Trưởng nhóm (`OPEN-07`). |
| **Squad 3** | `TV-05` Nghĩa (BE)<br>`TV-06` Trí (FE) | `squad-3/groups-waitlist` | 1. Nối `roomApi.js` & `CreateRoomPage.jsx` sang `/api/study-groups` (đồng bộ `maxMembers` đúng `5..30`, truyền đủ `department_id`, `group_type`, `purpose`).<br>2. Chặn trần `< 10` nhóm trong transaction (`FOR UPDATE`) ở cả Tạo phòng, Xin vào phòng và Nhận chỗ Waitlist (`BR-03`).<br>3. Thực thi tự động duyệt có điều kiện (`OPEN-04`), Waitlist tối đa 5 người / giữ chỗ 24h (`OPEN-02`) và xóa mềm file 24h chưa cấp tải (`OPEN-01`). |
| **Squad 4** | `TV-07` Nguyên (BE)<br>`TV-08` Phúc (FE) | `squad-4/workspace-chat` | 1. Bổ sung route `/api/users/me`, `/api/users/me/privacy`, `/api/users/{user_id}` khớp `profileService.ts` (giữ alias `/api/students/profile/{id}`), xóa bỏ key `student_code`/`bio` ở Server khi bị ẩn (`FR-PROFILE-03`); sửa lỗi thiếu export `getAllowedEmailDomains` trong `profileService.ts` & gắn route vào `App.jsx`.<br>2. Luồng rời phòng `POST /api/study-groups/{group_id}/leave` thực thi đúng thứ tự kế nhiệm `BR-10` (Chỉ định $\rightarrow$ `ViceLeader` $\rightarrow$ Thành viên lâu nhất) và thu hồi quyền tức thì (`OPEN-05`).<br>3. Thu hồi tin nhắn chat trong 15 phút (`OPEN-01`) phát đồng thời sự kiện Socket.IO `message_deleted`. |
| **Squad 5** | `TV-09` Bảo (BE)<br>`TV-10` Lộc (FE/QA) | `squad-5/moderation-qa` | 1. **Sửa xung đột khóa JWT:** Hợp nhất `settings.jwt_secret or settings.jwt_secret_key` trong `middlewares/rbac.py` để xác thực được Bearer JWT do `/api/auth/login` cấp.<br>2. Duy trì kiểm tra `check_department_scope` (`403 DEPARTMENT_SCOPE_FORBIDDEN`) cho mọi API cấp Khoa (`AC-10`); chỉ `SchoolAdmin` được gọi `/restore` trong 90 ngày (`OPEN-12`).<br>3. Cung cấp 2 endpoint kích hoạt Cron (`/api/internal/cron/expire-waitlist-invites` & `/check-inactive-groups`) phục vụ QA nghiệm thu `AC-05`, `AC-09`. |

---

## 3. Hướng dẫn Mở Swagger UI & Import Postman Collection

### 3.1. Xem Giao diện Swagger / OpenAPI (`openapi.yaml`)
- **Cách 1 (Trực tuyến nhanh):** Mở [https://editor.swagger.io](https://editor.swagger.io) $\rightarrow$ chọn **File $\rightarrow$ Import file** $\rightarrow$ chọn [`openapi.yaml`](./openapi.yaml).
- **Cách 2 (Ngay trên VS Code):** Cài extension **OpenAPI (Swagger) Editor** (42Crunch) hoặc **Swagger Viewer** $\rightarrow$ mở `docs/api-contract/openapi.yaml` và nhấn `Shift + Alt + P` để xem giao diện tài liệu API trực quan.
- **Cách 3 (FastAPI tích hợp sẵn):** Khi chạy Backend (`uvicorn app.main:app --reload`), truy cập `http://localhost:8000/docs` để đối chiếu trực tiếp schema thực tế với bản hợp đồng chuẩn này.

### 3.2. Sử dụng Bộ Postman Collection (`StudyConnect_Postman_Collection.json`)
1. Mở **Postman** $\rightarrow$ nhấn **Import** $\rightarrow$ kéo thả file [`StudyConnect_Postman_Collection.json`](./StudyConnect_Postman_Collection.json).
2. Kiểm tra tab **Variables** của Collection: biến `baseUrl` đã được đặt sẵn là `http://localhost:8000`.
3. Mở thư mục **`Squad 2`** $\rightarrow$ chạy **`POST /api/auth/login`**:
   - Script trong tab **Tests** đã được cấu hình sẵn để **tự động trích xuất `access_token` và `user.id`** gán vào biến Collection `{{accessToken}}` và `{{userId}}`!
   - Toàn bộ các request ở cả 4 thư mục Squad đều kế thừa sẵn `Bearer {{accessToken}}` nên có thể bấm **Send** thử nghiệm liên hoàn ngay lập tức.

---

