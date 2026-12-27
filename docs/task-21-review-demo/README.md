# GÓI TÀI LIỆU TASK T-21: RÀ SOÁT ĐỐI CHIẾU TÍNH NĂNG VỚI SRS v0.3 & KỊCH BẢN DEMO THEO TỪNG VAI TRÒ

> **Dự án:** University Learning Community (`StudyConnect` — MVP)  
> **Mã Task:** `T-21` (Sprint 3)  
> **Nhánh đối chiếu:** `develop` (`TQuyy/studyconnect`, commit `8e01727`)  
> **Tài liệu chuẩn đối chiếu:** [`docs/SRS_v0.3_StudyConnect.md`](../SRS_v0.3_StudyConnect.md) (Baseline v0.3)  
> **Người thực hiện:** `TV-01` – Trần Nguyễn Thanh Quý (BA / PM – Squad 1)  
> **Người phê duyệt đối ứng (Reviewer):** `TV-02` – Ngô Mỹ Khánh Băng (UI/UX Designer – Squad 1)

---

## 1. Cấu trúc Thư mục Gói Tài liệu (`docs/task-21-review-demo/`)

Toàn bộ sản phẩm của Task `T-21` được đóng gói độc lập trong thư mục `docs/task-21-review-demo/` để tuân thủ quy tắc phân vùng thư mục của **Squad 1** và tránh hoàn toàn xung đột (`merge conflict`) với 4 Squad phát triển khi tạo Pull Request vào `develop`:

```text
docs/task-21-review-demo/
├── README.md                                  # Tổng quan kết quả rà soát T-21, bảng điều phối ưu tiên 4 Squad & checklist PR
├── SRS_v0.3_Feature_Traceability_Report.md    # Báo cáo đối chiếu chi tiết 12 OPEN, 17 BR, 73 FR (13 nhóm), 12 AC & Danh mục Gap/Bug
└── Role_Based_Demo_Script.md                  # Kịch bản Demo bảo vệ chi tiết theo 6 vai trò (UI Web + Live API/Swagger + Backup)
```

---

## 2. Tóm tắt Kết quả Đối chiếu Nhánh `develop` (`8e01727`) với SRS v0.3

### 2.1. Bức tranh Tổng thể theo Tầng Kiến trúc

| Tầng hệ thống | Mức độ hoàn thiện | Đánh giá thực tế trên nhánh `develop` |
| :--- | :---: | :--- |
| **Database Schema & Configs** | **100% (18/18 thực thể)** | Đã tạo đủ 19 bảng vật lý (bao phủ toàn bộ 18 thực thể SRS + `system_configs` + `email_otps`), 10 kiểu `ENUM`, 8 chỉ mục hiệu năng và nạp sẵn 9 tham số động trong `migrations/001..003`. |
| **Backend API & Socket.IO** | **~72% (52/73 FR)** | Hoàn thiện chắc chắn và có hơn **100 bài test tự động PASS** cho các luồng cốt lõi: Đăng ký OTP domain trường, JWT Login, Quản lý tài khoản & Phân công phạm vi, Tạo/Tìm phòng, Duyệt phòng theo Khoa, Xin vào phòng (`< 10` nhóm), Waitlist 5 chỗ & Cron 24h, Kế nhiệm Trưởng nhóm (`BR-10`) + Thu hồi quyền tức thì (`OPEN-05`), Đánh giá đóng góp 50/50 ẩn danh, Báo cáo vi phạm & Chuyển cấp đa tầng (`Escalated`), và Thông báo. |
| **Frontend Web UI (React/Vite)** | **~35% E2E (6/10 màn hình đã mount)** | Đã hoàn thiện đồng bộ **Light/Dark Mode** và nối API thật End-to-End cho: **Đăng ký, Xác thực OTP, Đăng nhập, Chuông Thông báo, Admin Duyệt phòng, Admin Quản lý tài khoản & Phân công phạm vi**. Trang Khám phá/Tạo phòng hiện còn dùng `MOCK_ROOMS`/`localStorage`; Hồ sơ và Tab Thành viên nhóm đã có code UI nhưng chưa mount route và còn lệch schema với Backend. |
| **Các phân hệ đang chờ triển khai / ghép nối (Sprint 3–4)** | **Còn thiếu 4 cụm nghiệp vụ** | *(1)* Chat lưu DB & thu hồi tin nhắn 15 phút (`FR-CHAT-03,04`); *(2)* Tài liệu nhóm: Preview bảo mật, duyệt tải & xóa mềm 24h (`FR-FILE-01..06`); *(3)* Lịch rảnh nhóm (`FR-TIME`) & Video Call mô phỏng (`FR-CALL`); *(4)* Cron phòng không hoạt động 14+7 ngày, Khôi phục phòng `Archived` 90 ngày (`FR-LIFE`, `OPEN-12`) & Dashboard/AuditLog UI (`FR-ADMIN-08,09`). |

### 2.2. Thống kê Độ phủ theo 13 Nhóm Yêu cầu Chức năng (`FR`)

| Nhóm FR | Tên phân hệ | Số FR | DB | Backend | Frontend (E2E) | Trạng thái tổng hợp |
| :---: | :--- | :---: | :---: | :---: | :---: | :--- |
| `FR-AUTH` | Xác thực & Tài khoản | 6 | 6/6 | 5.5/6 | 5.5/6 | **Sẵn sàng Demo E2E** *(thiếu nhập MSSV/Khoa ngay lúc đăng ký `GAP-01`)* |
| `FR-PROFILE` | Hồ sơ & Quyền riêng tư | 4 | 4/4 | 1.5/4 | 0/4 *(chưa mount)* | **Cần đồng bộ gấp** *(thiếu auth BE, chưa lọc ẩn trường nhạy cảm, lệch route `GAP-02..04`)* |
| `FR-GROUP` | Tạo & Quản lý phòng | 12 | 12/12 | 9/12 | 3/12 *(Admin duyệt E2E; Tạo phòng đang mock)* | **Hoạt động tốt ở BE + Admin UI** *(cần nối FE tạo phòng & thêm API Lock/Archive/Restore `GAP-05..07`)* |
| `FR-JOIN` | Tìm kiếm, Tham gia & Waitlist | 9 | 9/9 | 9/9 | 1/9 *(Tìm phòng đang mock)* | **BE đạt 100% chuẩn SRS** *(cần nối FE `RoomsPage` & trang chi tiết phòng `GAP-05`)* |
| `FR-MEMBER` | Quản lý thành viên & Kế nhiệm | 6 | 6/6 | 5/6 | 0/6 *(chưa mount, lệch key)* | **BE kế nhiệm & cắt quyền đạt 100%** *(cần sửa key `items`/`groupRole` ở `GroupMembersTab` `GAP-08`)* |
| `FR-CHAT` | Chat nhóm thời gian thực | 5 | 5/5 | 2.5/5 | 0/5 | **Mới có Socket.IO RAM + cắt quyền** *(chưa lưu DB `group_messages` & xóa mềm 15p `GAP-09`)* |
| `FR-FILE` | Tài liệu học tập & Duyệt tải | 7 | 7/7 | 1/7 | 0/7 | **Chưa hoàn thiện** *(mới có `/api/upload` Cloudinary chung, thiếu luồng `group_files` & `DownloadRequest` `GAP-10`)* |
| `FR-TIME` | Lịch rảnh nhóm | 4 | 4/4 | 0/4 | 0/4 | **Chưa triển khai** *(đã sẵn bảng `availability_slots` & bộ đếm ở `contributions` `GAP-11`)* |
| `FR-RATE` | Đánh giá đóng góp 50/50 | 6 | 6/6 | 6/6 | 0/6 | **BE đạt 100% chuẩn SRS** *(sẵn sàng demo qua Swagger/Postman; chờ merge UI `T-24` `GAP-12`)* |
| `FR-REPORT` | Báo cáo & Kiểm duyệt đa cấp | 6 | 6/6 | 6/6 | 0/6 | **BE đạt 100% chuẩn SRS** *(sẵn sàng demo qua Swagger/Postman; chờ merge UI `T-34` `GAP-13`)* |
| `FR-ADMIN` | Quản trị & Thống kê | 9 | 9/9 | 5.5/9 | 4/9 | **Hoàn tất User/Scope & Duyệt phòng E2E** *(chờ Sprint 4 cho Restore, Dashboard & AuditLog UI `GAP-14`)* |
| `FR-LIFE` | Vòng đời phòng 14+7 & 90 ngày | 5 | 5/5 | 1.5/5 | 0/5 | **Đã có cập nhật `last_activity_at`** *(chờ Sprint 4 cho Cron 14+7 ngày & API Restore 90 ngày `GAP-15`)* |
| `FR-CALL` | Video Call mô phỏng | 4 | 4/4 | 0/4 | 0/4 | **Chưa triển khai** *(thuộc kế hoạch UI mô phỏng cuối Sprint 3 `GAP-16`)* |

---

## 3. Bảng Điều phối Ưu tiên Khắc phục cho 4 Squad Phát triển (Action Plan)

Để chuyển tối đa các luồng từ *"Demo qua Swagger/Postman"* sang *"Demo trực quan 100% trên Web UI"* trước kỳ nghiệm thu Sprint 3–4, BA/PM đề xuất thứ tự ưu tiên theo từng Squad:

1. **Ưu tiên P0 — Vá lỗ hổng bảo mật & Lệch hợp đồng FE–BE có sẵn trên `develop`:**
   - **Squad 4 (`TV-07`, `TV-08`):**
     - Gắn xác thực JWT vào `GET/PUT /api/students/profile/{id}` và `POST /api/upload`; bổ sung alias `/api/users/me`, `/api/users/me/privacy`, `/api/users/{id}` có xóa bỏ key `student_code`/`bio` khi người dùng bật ẩn (`FR-PROFILE-03`, `NFR-SEC-02`, `NFR-SEC-04`).
     - Export bổ sung hàm `getAllowedEmailDomains()` trong `frontend/src/services/profileService.ts` và mount route `/profile`, `/users/:userId` vào `App.jsx`.
     - Sửa `GroupMembersTab.jsx` đọc `membersData.items` (thay vì `.members`), suy ra `myRole` từ danh sách thành viên theo `session.user.id`, và sửa `groupMemberApi.js` gửi `{ groupRole: role }` (thay vì `{ role }`).
   - **Squad 3 (`TV-06` phối hợp `TV-05`):**
     - Thay `MOCK_ROOMS` / `localStorage` trong `frontend/src/services/roomApi.js` bằng API thật `GET/POST /api/study-groups` và `GET /api/study-groups/departments`; đồng bộ giới hạn `maxMembers` ở `CreateRoomPage.jsx` về `5..30` khớp constraint DB.
     - Tạo route trang không gian phòng `/rooms/:groupId` (và redirect `/groups/:groupId` $\rightarrow$ `/rooms/:groupId` để khớp `link_url` của Notification) nhằm gắn `GroupMembersTab` và nút Xin vào phòng / Đăng ký Waitlist.
2. **Ưu tiên P1 — Hoàn thiện tính năng Sprint 3 theo SRS v0.3:**
   - **Squad 2 (`TV-04`):** Merge UI Đánh giá đóng góp 50/50 (`T-24`) và mở rộng tùy chọn nhập MSSV/Khoa khi đăng ký (`OPEN-10`).
   - **Squad 3 (`TV-05`, `TV-06`):** Triển khai API & UI Tài liệu nhóm (`group_files`, Preview có kiểm tra JWT + `ACTIVE` member, `DownloadRequest` Approve/Reject/Revoke, xóa mềm 24h khi chưa duyệt tải `AC-08`).
   - **Squad 4 (`TV-07`, `TV-08`):** Lưu tin nhắn Socket.IO xuống bảng `group_messages`, thêm API/event thu hồi tin nhắn trong 15 phút (`AC-08`) và dựng khung Chat UI trong phòng.
   - **Squad 5 (`TV-09`, `TV-10`):** Triển khai API & UI Lịch rảnh nhóm (`FR-TIME`) và màn hình Video Call mô phỏng (`FR-CALL`, `AC-12`).
3. **Ưu tiên P2 — Hoàn thiện tính năng Sprint 4:**
   - **Squad 2 & 5:** Merge UI Báo cáo vi phạm & Hàng đợi Kiểm duyệt đa cấp (`T-34`).
   - **Squad 3 & 5:** Cron job quét phòng không tương tác 14+7 ngày (`/api/internal/cron/check-inactive-groups`) + API/UI Admin Khóa, Lưu trữ và **Khôi phục (`Restore`) phòng `Archived` trong 90 ngày** (`OPEN-12`, `AC-09`).
   - **Squad 4:** API & UI Dashboard thống kê (`FR-ADMIN-08`) và Tra cứu `AuditLog` (`FR-ADMIN-09`).

---

## 4. Hướng dẫn Sử dụng Nhanh cho Buổi Demo & Bảo vệ

1. Xem chi tiết ma trận truy vết từng mã yêu cầu và danh sách 16 điểm khuyết/lỗi tích hợp tại:  
   👉 [`SRS_v0.3_Feature_Traceability_Report.md`](./SRS_v0.3_Feature_Traceability_Report.md)
2. Thực hành chạy demo theo đúng trình tự 6 vai trò (kèm tài khoản seed sẵn, bước bấm trên UI, request mẫu trên Swagger/Postman và kịch bản chặn lỗi 403/409/429) tại:  
   👉 [`Role_Based_Demo_Script.md`](./Role_Based_Demo_Script.md)
