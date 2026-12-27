# BÁO CÁO RÀ SOÁT & ĐỐI CHIẾU TÍNH NĂNG VỚI ĐẶC TẢ SRS v0.3 (TASK T-21)

| Thuộc tính | Chi tiết |
| :--- | :--- |
| **Tên dự án** | University Learning Community (`StudyConnect` — MVP) |
| **Mã công việc** | `T-21` — Rà soát đối chiếu tính năng với SRS v0.3 |
| **Nhánh kiểm tra** | `develop` (`https://github.com/TQuyy/studyconnect/tree/develop` — HEAD `8e01727`) |
| **Baseline đối chiếu** | [`docs/SRS_v0.3_StudyConnect.md`](../SRS_v0.3_StudyConnect.md) (Phiên bản 0.3 — Đã chốt 12 mục OPEN) |
| **Người thực hiện** | `TV-01` – Trần Nguyễn Thanh Quý (BA / PM, Squad 1) |
| **Người phê duyệt** | `TV-02` – Ngô Mỹ Khánh Băng (UI/UX Designer, Squad 1) |
| **Ngày rà soát** | 23/12/2026 |

---

## Quy ước Trạng thái Đối chiếu

- **`[HOÀN TẤT E2E]`**: Đã triển khai đầy đủ từ Database $\rightarrow$ Backend API $\rightarrow$ Frontend UI (đã mount route, chạy thật không mock, hỗ trợ Light/Dark Mode).
- **`[HOÀN TẤT BE / CHỜ NỐI FE]`**: Logic nghiệp vụ, phân quyền RBAC, `AuditLog`, `Notification` và kiểm thử ở Backend đã hoàn thành 100% theo SRS v0.3; Frontend chưa có màn hình, chưa mount route hoặc đang dùng dữ liệu giả lập (`mock`).
- **`[MỘT PHẦN]`**: Đã có một phần Backend hoặc Frontend nhưng còn thiếu ràng buộc nghiệp vụ của SRS v0.3 hoặc đang bị lệch schema tích hợp FE–BE.
- **`[CHƯA TRIỂN KHAI]`**: Mới khởi tạo bảng/cấu hình ở tầng CSDL (`001_init_schema.sql`), chưa có API xử lý và giao diện người dùng trên nhánh `develop`.

---

## 1. Đối chiếu 12 Quyết định Nghiệp vụ Đã Chốt (`OPEN-01` → `OPEN-12`)

| Mã OPEN | Quyết định chuẩn SRS v0.3 | Trạng thái trên `develop` | Minh chứng Mã nguồn (`develop`) & Nhận xét Chi tiết |
| :---: | :--- | :---: | :--- |
| **OPEN-01** | **Xóa mềm nội dung:** Tin nhắn trong **15 phút**; Tài liệu trong **24 giờ** và chưa duyệt tải cho ai. Giữ bản ghi DB phục vụ kiểm duyệt. | `[MỘT PHẦN]` | - **DB:** Đã có cột `is_deleted`, `deleted_at` ở `group_messages`, `group_files` và cấu hình `15` phút / `24` giờ trong `system_configs`.<br>- **BE Kiểm duyệt:** `reports/repository.py` đã hỗ trợ soft-hide tin nhắn/tài liệu vi phạm và đọc `evidenceSnapshot` kể cả khi `is_deleted = TRUE`.<br>- **Thiếu:** Chưa có API/UI cho thành viên tự thu hồi tin nhắn trong 15 phút và xóa mềm tài liệu trong 24h (`GAP-09`, `GAP-10`). |
| **OPEN-02** | **Waitlist:** Tối đa **5 người/phòng**; khi có chỗ trống mời người đầu hàng đợi và **giữ chỗ 24 giờ**; quá hạn Cron chuyển `Expired` & mời người kế tiếp. | `[HOÀN TẤT BE / CHỜ NỐI FE]` | - **BE:** Thực thi đầy đủ tại `study_groups/membership_service.py`, `group_members/service.py` và `waitlist/service.py` + `waitlist/cron.py` (`POST /api/internal/cron/expire-waitlist-invites` có PostgreSQL advisory lock).<br>- **FE:** Chưa có giao diện đăng ký/xác nhận giữ chỗ Waitlist trên Web UI (`GAP-05`). |
| **OPEN-03** | **Phòng `Full`:** Ẩn khỏi tìm kiếm chung nhưng **mở được qua link trực tiếp** để đăng ký vào Waitlist (nếu `< 10` nhóm). | `[HOÀN TẤT BE / CHỜ NỐI FE]` | - **BE:** `GET /api/study-groups` chỉ lọc `sg.status = 'Active'` (ẩn phòng `Full`); `GET /api/study-groups/{group_id}` vẫn cho mở chi tiết khi `status IN ('Active', 'Full')` kèm `waitlistCount` và `viewerContext`.<br>- **FE:** Chưa có route `/rooms/:groupId` để mở link trực tiếp trên trình duyệt (`GAP-05`). |
| **OPEN-04** | **Tắt duyệt thành viên:** **Tự động duyệt có điều kiện** (phòng `Active`, còn chỗ, user `< 10` nhóm, đúng mã phòng riêng). | `[HOÀN TẤT BE / CHỜ NỐI FE]` | - **BE:** `_execute_join_flow()` trong `study_groups/membership_service.py` khóa dòng `FOR UPDATE`, kiểm tra đủ 4 điều kiện trước khi gọi `_join_directly()`.<br>- **FE:** Nút xin tham gia phòng trên `RoomsPage.jsx` chưa nối API (`GAP-05`). |
| **OPEN-05** | **Rời nhóm:** **Thu hồi ngay lập tức** quyền truy cập phòng, chat và tài liệu trên hệ thống. | `[HOÀN TẤT BE / CHỜ NỐI FE]` | - **BE:** `POST /api/study-groups/{group_id}/leave` đặt `is_active = FALSE`, thu hồi toàn bộ `file_download_requests` (`Revoked`) và gọi `evict_user_from_room()` phát sự kiện `room_access_revoked` ngắt kết nối Socket.IO tức thì. Mọi API nội bộ nhóm đều chặn `403 NOT_GROUP_MEMBER`. |
| **OPEN-06** | **Công thức điểm đóng góp:** **50% tín hiệu hệ thống** (tin nhắn hợp lệ, tài liệu, lịch rảnh) + **50% đánh giá thành viên**. | `[HOÀN TẤT BE / CHỜ NỐI FE]` | - **BE:** `contributions/service.py` tính chính xác bằng `Decimal(ROUND_HALF_UP)` theo trọng số `0.5 * system_score + 0.5 * peer_score`; tự động lọc tin nhắn hợp lệ (`>= 5` ký tự, chống trùng lặp & cooldown 5s) ở `chat/socket_service.py`.<br>- **FE:** Chưa có màn hình hiển thị/chấm điểm trên `develop` (`GAP-12`). |
| **OPEN-07** | **Hiển thị đánh giá:** Cá nhân xem điểm/nhãn của mình; Trưởng nhóm & Admin xem tổng quan nhóm; **ẩn danh tuyệt đối người chấm**. | `[HOÀN TẤT BE / CHỜ NỐI FE]` | - **BE:** `GET /{group_id}/contributions/me` không bao giờ trả `reviewerId`, đồng thời ẩn cả nội dung nhận xét nếu `reviewCount < 2` (`feedbackHiddenForAnonymity: true`); `GET /{group_id}/contributions` khóa chặt quyền chỉ cho `Leader`, `DepartmentAdmin` đúng khoa và `SchoolAdmin`. |
| **OPEN-08** | **Quyền duyệt phòng của Admin khoa:** Đồng thẩm quyền với Admin trường đối với phòng thuộc Khoa mình quản lý; từ chối bắt buộc có lý do. | `[HOÀN TẤT E2E]` | - **BE:** `admin_groups/service.py` kiểm tra `check_department_scope()` (`403 DEPARTMENT_SCOPE_FORBIDDEN` nếu khác khoa) và bắt buộc `REJECTION_REASON_REQUIRED`.<br>- **FE:** `RoomApprovalPage.jsx` (`/admin/rooms/approval`) hiển thị cho cả `SchoolAdmin` & `DepartmentAdmin`, bắt buộc nhập lý do khi từ chối. |
| **OPEN-09** | **Kiểm duyệt & Chuyển cấp:** Hàng đợi gắn tag Khoa & loại báo cáo; hỗ trợ nút **Chuyển cấp (`Escalated`)** lên Admin khoa / Admin trường. | `[HOÀN TẤT BE / CHỜ NỐI FE]` | - **BE:** `reports/service.py` phân quyền chặt theo phạm vi Khoa & `assigned_category` của `Moderator`, chống xung đột lợi ích (`CONFLICT_OF_INTEREST`), hỗ trợ `claim` $\rightarrow$ `escalate` (`DepartmentAdmin` / `SchoolAdmin`) $\rightarrow$ `resolve` / `reject`.<br>- **FE:** Chưa có giao diện gửi báo cáo và hàng đợi kiểm duyệt trên `develop` (`GAP-13`). |
| **OPEN-10** | **Xác thực sinh viên:** Whitelist domain email trường + OTP; sinh viên **tự nhập MSSV & Khoa** (không phụ thuộc API trường). | `[MỘT PHẦN]` | - **BE & FE Auth:** Đã kiểm tra chặt whitelist domain từ `system_configs` (`student.hcmus.edu.vn,hcmus.edu.vn`) + OTP.<br>- **Chênh lệch:** Form & API `POST /api/auth/register` hiện chỉ nhận `email, full_name, password` (chưa nhận `student_code`, `department_id` ngay lúc đăng ký); việc nhập MSSV/Khoa đẩy sang API cập nhật hồ sơ nhưng UI Hồ sơ chưa nối xong (`GAP-01`, `GAP-02`). |
| **OPEN-11** | **Tương tác hợp lệ reset mốc 14 ngày:** Gồm 4 hành động (gửi chat, đăng file, cập nhật lịch rảnh, duyệt/thêm thành viên); không tính `GET` hoặc spam lặp. | `[MỘT PHẦN]` | - **BE:** Đã cập nhật `last_activity_at = NOW(), inactivity_warned_at = NULL` khi **(1) thêm/duyệt thành viên** (`membership_service.py`) và **(2) gửi tin nhắn chat hợp lệ không spam** (`socket_service.py` $\rightarrow$ `contributions`).<br>- **Thiếu:** Chưa có module đăng tài liệu nhóm và cập nhật lịch rảnh nhóm để kích hoạt 2 nguồn tín hiệu còn lại (`GAP-10`, `GAP-11`). |
| **OPEN-12** | **Lưu trữ & Khôi phục nhóm:** Lưu trữ `Archived` tối thiểu **90 ngày**; thành viên bị chặn truy cập; **`Admin trường` có quyền khôi phục (`Restore`)**. | `[MỘT PHẦN]` | - **BE:** Middleware `check_group_role` và các module đã chặn thành viên truy cập phòng `Archived` (`403 GROUP_NOT_ACCESSIBLE`); phòng trống thành viên cuối cùng tự động chuyển `Archived`.<br>- **Thiếu:** Chưa có API & UI `POST /api/admin/study-groups/{id}/restore` (cũng như `lock`/`archive` chủ động) cho `SchoolAdmin` (`GAP-07`, `GAP-15`). |

---

## 2. Đối chiếu 17 Quy tắc Nghiệp vụ (`BR-01` → `BR-17`)

| Mã BR | Tóm tắt quy tắc | Trạng thái | Đối chiếu thực tế trên `develop` |
| :---: | :--- | :---: | :--- |
| `BR-01` | Whitelist domain email trường + tự khai báo MSSV/Khoa | `[MỘT PHẦN]` | Whitelist domain chạy chuẩn từ DB `system_configs`; thiếu trường MSSV/Khoa ở bước đăng ký & lệch route Hồ sơ (`GAP-01`, `GAP-02`). |
| `BR-02` | Bắt buộc xác thực OTP (TTL, giới hạn nhập sai, cooldown gửi lại) | `[HOÀN TẤT E2E]` | TTL 2 phút (cấu hình được), tối đa 5 lần sai $\rightarrow$ khóa 5 phút (`OTP_LOCKED`), cooldown gửi lại 60s, tối đa 5 lần/giờ. Đã nối mượt với `VerifyOtpPage.jsx`. |
| `BR-03` | Mỗi sinh viên tối đa **10 nhóm hoạt động** | `[HOÀN TẤT BE / CHỜ NỐI FE]` | Kiểm tra bằng row-lock `FOR UPDATE` ở cả Tạo phòng, Duyệt phòng, Xin vào phòng, Đăng ký Waitlist và Nhận chỗ Waitlist (`409 MAX_GROUPS_REACHED`). |
| `BR-04` | Phòng sinh viên tạo ở trạng thái `Pending Approval`, duyệt bởi Admin trường/Admin khoa đúng khoa; từ chối bắt buộc có lý do | `[HOÀN TẤT BE / MỘT PHẦN FE]` | BE & trang Admin duyệt phòng (`RoomApprovalPage.jsx`) đã chạy thật E2E; riêng trang sinh viên tạo phòng (`CreateRoomPage.jsx`) vẫn đang lưu `localStorage` (`GAP-05`). |
| `BR-05` | Cả `Public` & `Private` đều chờ duyệt; riêng `Admin trường` tạo phòng trực tiếp `Active` | `[MỘT PHẦN]` | Đã bắt buộc duyệt cho cả `Public`/`Private`; **chưa có** nhánh/API cho `SchoolAdmin` tạo phòng `Active` trực tiếp không qua chờ duyệt (`GAP-06`). |
| `BR-06` | Người tạo phòng mặc định là `Trưởng nhóm` và tính vào trần 10 nhóm | `[HOÀN TẤT BE / CHỜ NỐI FE]` | `create_study_group` & `ensure_creator_is_leader` gán `Leader` và tính vào quota 10 nhóm. |
| `BR-07` | Phòng đủ người chuyển `Full`, ẩn khỏi tìm kiếm chung, mở được qua link trực tiếp để vào Waitlist | `[HOÀN TẤT BE / CHỜ NỐI FE]` | BE `study_groups` xử lý chính xác; FE chưa nối API tìm kiếm/chi tiết phòng thật (`GAP-05`). |
| `BR-08` | Waitlist tối đa 5 người, giữ chỗ 24h, hết hạn chuyển `Expired` & mời người kế tiếp | `[HOÀN TẤT BE / CHỜ NỐI FE]` | BE `membership_service.py` + `waitlist/cron.py` xử lý trọn vẹn cả bất đồng bộ và dọn lazy khi có thao tác mới. |
| `BR-09` | Bật/tắt chế độ duyệt thành viên; tắt duyệt = tự động duyệt có điều kiện | `[HOÀN TẤT BE / CHỜ NỐI FE]` | `PATCH /api/study-groups/{id}` cho phép Leader bật/tắt `requireApproval`; `_execute_join_flow` kiểm tra đủ 4 điều kiện. |
| `BR-10` | Kế nhiệm khi Trưởng nhóm rời phòng: Chỉ định $\rightarrow$ Phó nhóm $\rightarrow$ Thành viên lâu nhất; người cuối cùng rời $\rightarrow$ `Archived` | `[HOÀN TẤT BE / MỘT PHẦN FE]` | BE `group_members/service.py` chạy đúng 100% các nhánh kế nhiệm; UI `GroupMembersTab.jsx` chưa mount, sai key `.items` và chưa có ô chọn người kế nhiệm chỉ định (`GAP-08`). |
| `BR-11` | Xóa mềm tin nhắn 15 phút; xóa mềm tài liệu 24h khi chưa cấp tải | `[CHƯA TRIỂN KHAI]` | Chưa có endpoint cho người dùng tự xóa mềm tin nhắn 15p và tài liệu 24h (`GAP-09`, `GAP-10`). |
| `BR-12` | 4 tương tác hợp lệ; 14 ngày cảnh báo, +7 ngày (21 ngày) tự chuyển `Archived` | `[MỘT PHẦN]` | Mới có cập nhật `last_activity_at` ở 2/4 tương tác; chưa có Cron quét 14+7 ngày (`GAP-15`). |
| `BR-13` | Lưu giữ phòng `Archived` $\ge 90$ ngày; chặn thành viên; `Admin trường` được `Restore` | `[MỘT PHẦN]` | Đã chặn thành viên truy cập phòng `Archived`; chưa có API/UI tra cứu dữ liệu phòng `Archived` và nút `Restore` cho `SchoolAdmin` (`GAP-07`, `GAP-15`). |
| `BR-14` | Preview tài liệu bảo mật; tải gốc phải được chủ tệp duyệt; rời nhóm cắt quyền ngay | `[MỘT PHẦN]` | Đã có logic cắt `file_download_requests` khi rời nhóm; chưa có luồng Upload nhóm, Preview bảo mật và Duyệt yêu cầu tải (`GAP-10`). |
| `BR-15` | Điểm đóng góp 50% hệ thống + 50% thành viên; phân tầng hiển thị & ẩn danh người chấm | `[HOÀN TẤT BE / CHỜ NỐI FE]` | BE `contributions` đạt 100% yêu cầu, có chống spam và gắn cờ trả đũa; chờ nối UI FE (`GAP-12`). |
| `BR-16` | Video Call chỉ mô phỏng giao diện & tương tác trên UI | `[CHƯA TRIỂN KHAI]` | Chưa có màn hình Video Call mô phỏng trên `develop` (`GAP-16`). |
| `BR-17` | Mọi thao tác quản trị/cấu hình phòng đều ghi `AuditLog` & gửi `Notification` | `[HOÀN TẤT BE / MỘT PHẦN FE]` | 100% các API quản trị/phòng hiện có đều ghi `audit_logs` và `notifications` trong cùng DB transaction; UI Chuông thông báo (`NotificationDropdown.jsx`) đã chạy E2E. |

---

## 3. Ma trận Truy vết Chi tiết 73 Yêu cầu Chức năng (`FR-AUTH` → `FR-CALL`)

### 3.1. Xác thực và Tài khoản (`FR-AUTH`)
| Mã FR | Tóm tắt yêu cầu | Backend (`develop`) | Frontend (`develop`) | Kết luận |
| :---: | :--- | :--- | :--- | :---: |
| `FR-AUTH-01` | Đăng ký email whitelist domain trường + mật khẩu, họ tên, MSSV, Khoa | `POST /api/auth/register` kiểm tra domain từ `system_configs`, nhận `email, full_name, password` *(chưa nhận `student_code, department_id`)*. | `RegisterPage.jsx` (`/register`) kiểm tra domain, gọi API thật *(chưa có ô MSSV/Khoa)*. | `[MỘT PHẦN]` (`GAP-01`) |
| `FR-AUTH-02` | Sinh và gửi mã OTP 6 số qua email | `auth/service.py` + `email_service.py` băm OTP bằng `bcrypt`, gửi SMTP (rollback user nếu gửi lỗi). | Tự động chuyển sang `/verify-otp` kèm thông báo. | `[HOÀN TẤT E2E]` |
| `FR-AUTH-03` | OTP có TTL, giới hạn nhập sai, cooldown gửi lại | TTL 2 phút, sai 5 lần khóa 5 phút (`003_add_otp_lockout.sql`), cooldown 60s, tối đa 5 mã/giờ. | `VerifyOtpPage.jsx` đếm ngược trực quan, hiển thị màn khóa/hết hạn/giới hạn gửi lại. | `[HOÀN TẤT E2E]` |
| `FR-AUTH-04` | Đăng nhập JWT & đăng xuất; chặn `Pending Verification`, `Temporarily Suspended`, `Disabled` | `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` + `middlewares/rbac.py` chặn ở mọi API. | `LoginPage.jsx` (`/login`) xử lý riêng màn hình Chờ xác thực OTP & Tài khoản bị khóa. | `[HOÀN TẤT E2E]` |
| `FR-AUTH-05` | Lưu vai trò hệ thống & phạm vi Khoa/chuyên mục được phân công | Bảng `user_role_assignments` + `CurrentUser.assignments` trong `rbac.py`. | `AccountManagementPage.jsx` (Tab *Phân công phạm vi*) hiển thị & cập nhật trực tiếp. | `[HOÀN TẤT E2E]` |
| `FR-AUTH-06` | `Admin trường` khóa tạm thời, vô hiệu hóa, mở khóa tài khoản kèm `AuditLog` | `PATCH /api/admin/users/{user_id}/status` bắt buộc `reason` khi khóa, ghi `audit_logs` & `notifications`. | `AccountManagementPage.jsx` (`/admin/accounts`) có hộp thoại nhập lý do bắt buộc. | `[HOÀN TẤT E2E]` |

### 3.2. Hồ sơ và Tìm kiếm Sinh viên (`FR-PROFILE`)
| Mã FR | Tóm tắt yêu cầu | Backend (`develop`) | Frontend (`develop`) | Kết luận |
| :---: | :--- | :--- | :--- | :---: |
| `FR-PROFILE-01` | Xem hồ sơ cá nhân + Khoa/Ngành + nhãn đóng góp | Có `GET /api/students/profile/{id}` nhưng thiếu `departmentName` và chưa trả nhãn đóng góp. | Có `MyProfilePage.tsx` nhưng gọi `/api/users/me`, thiếu export `getAllowedEmailDomains`, chưa gắn vào `App.jsx`. | `[MỘT PHẦN]` (`GAP-02`, `GAP-04`) |
| `FR-PROFILE-02` | Cập nhật hồ sơ (avatar, bio, riêng tư, MSSV/Khoa) | `PUT /api/students/profile/{id}` cập nhật DB nhưng **chưa kiểm tra JWT người gọi** (`GAP-03`). | `MyProfilePage.tsx` gọi `PUT /api/users/me` & `PATCH /api/users/me/privacy` (404 trên BE hiện tại). | `[MỘT PHẦN]` (`GAP-02..04`) |
| `FR-PROFILE-03` | Ẩn/hiện MSSV, email, bio theo cài đặt riêng tư và vai trò người xem | **Chưa lọc**: `get_profile_by_id` trả nguyên `email`, `studentCode`, `bio` cho mọi request (`GAP-03`). | `MemberProfilePage.tsx` đã viết sẵn logic `PrivacyAwareField` nhưng gọi `/api/users/{id}` và chưa mount route. | `[MỘT PHẦN]` (`GAP-03`) |
| `FR-PROFILE-04` | Xem hồ sơ tóm tắt & nhãn đóng góp chung khi duyệt vào nhóm | Chưa tích hợp nhãn đóng góp vào API hồ sơ thành viên. | Chưa có link mở hồ sơ ứng viên từ danh sách `JoinRequest`. | `[CHƯA TRIỂN KHAI]` |

### 3.3. Tạo và Quản lý Phòng (`FR-GROUP`)
| Mã FR | Tóm tắt yêu cầu | Backend (`develop`) | Frontend (`develop`) | Kết luận |
| :---: | :--- | :--- | :--- | :---: |
| `FR-GROUP-01` | Sinh viên gửi yêu cầu tạo phòng (kiểm tra `< 10` nhóm) | `POST /api/study-groups` kiểm tra `< 10` nhóm (`FOR UPDATE`), kiểm tra `department_id`, `max_members` `5..30`. | `CreateRoomPage.jsx` (`/rooms/create`) có form đầy đủ nhưng đang lưu `localStorage` và cho nhập `maxMembers` `2..50`. | `[HOÀN TẤT BE / CHỜ NỐI FE]` (`GAP-05`) |
| `FR-GROUP-02` | Bắt buộc tích cam kết mục đích học tập | Kiểm tra `purpose_committed == True` ở cả lúc tạo và lúc Admin phê duyệt. | Checkbox cam kết bắt buộc trên `CreateRoomPage.jsx`. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |
| `FR-GROUP-03` | Mặc định `Pending Approval`, ẩn khỏi tìm kiếm công khai | Mặc định `status = 'Pending Approval'`; `GET /api/study-groups` chỉ trả `Active`. | Đã mô phỏng đúng trên UI và thực thi thật ở BE. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |
| `FR-GROUP-04` | Admin trường / Admin khoa đúng khoa phê duyệt hoặc từ chối (có lý do) | `POST /api/admin/study-groups/{id}/approve` & `/reject` kiểm tra `check_department_scope`. | `RoomApprovalPage.jsx` (`/admin/rooms/approval`) nối API thật 100%. | `[HOÀN TẤT E2E]` |
| `FR-GROUP-05` | `Admin trường` tạo phòng trực tiếp `Active` & gán Trưởng nhóm | Chưa có endpoint tạo phòng trực tiếp `Active` cho `SchoolAdmin`. | Chưa có UI. | `[CHƯA TRIỂN KHAI]` (`GAP-06`) |
| `FR-GROUP-06` | `Trưởng nhóm` sửa mô tả, mục tiêu, bật/tắt duyệt, mã mời | `PATCH /api/study-groups/{group_id}` chỉ cho phép `Leader` đang hoạt động. | Chưa có màn hình Cài đặt phòng trên FE. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |
| `FR-GROUP-07` | Admin khóa (`Locked`), lưu trữ/giải tán (`Archived`), `SchoolAdmin` khôi phục (`Restore`) trong 90 ngày | Chưa có endpoint `lock` / `archive` / `restore` trong `admin_groups`. | `RoomApprovalPage.jsx` mới lọc xem được các trạng thái, chưa có nút Khóa/Lưu trữ/Khôi phục. | `[CHƯA TRIỂN KHAI]` (`GAP-07`) |
| `FR-GROUP-08` | Phòng `Public` & `Private` (mã mời băm `bcrypt`) | Băm `invite_code_hash` bằng `bcrypt` và đối chiếu an toàn ngoài lock. | Form tạo phòng có chọn `Public`/`Private` và nhập `Join Code`. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |
| `FR-GROUP-09` | Hỗ trợ quy mô `5–30` thành viên | Constraint SQL `CHECK (max_members BETWEEN 5 AND 30)`. | Cần chỉnh `MIN_MEMBERS=5, MAX_MEMBERS=30` ở `CreateRoomPage.jsx`. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |
| `FR-GROUP-10` | Đạt trần thành viên tự chuyển `Full`, ẩn tìm kiếm, bật Waitlist | Tự động chuyển `Full` khi `occupied >= max_members`. | Chưa nối API thật trên `RoomsPage.jsx`. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |
| `FR-GROUP-11` | Phòng có ngày kết thúc (`expires_at`) hoặc không thời hạn | Cột `expires_at` + chặn gia nhập khi `expires_at <= NOW()` (`409 GROUP_EXPIRED`). | Form tạo phòng FE chưa có ô chọn `expiresAt` tùy chọn. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |
| `FR-GROUP-12` | Ghi `AuditLog` mọi sự kiện phòng | Đã ghi `audit_logs` cho tạo, duyệt, từ chối, sửa cài đặt, tự lưu trữ khi trống. | Chưa có UI tra cứu `AuditLog`. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |

### 3.4. Tìm kiếm, Tham gia Phòng và Danh sách chờ (`FR-JOIN`)
| Mã FR | Tóm tắt yêu cầu | Backend (`develop`) | Frontend (`develop`) | Kết luận |
| :---: | :--- | :--- | :--- | :---: |
| `FR-JOIN-01` | Tìm kiếm & lọc phòng `Active` theo từ khóa, môn, khoa, ngành, loại | `GET /api/study-groups` hỗ trợ đủ bộ lọc + phân trang, escape ký tự `ILIKE`. | `RoomsPage.jsx` có đủ UI lọc 4 tiêu chí + từ khóa nhưng đang đọc `MOCK_ROOMS`. | `[HOÀN TẤT BE / CHỜ NỐI FE]` (`GAP-05`) |
| `FR-JOIN-02` | Xem chi tiết phòng; mở link trực tiếp phòng `Full` để vào Waitlist | `GET /api/study-groups/{group_id}` trả đầy đủ thông tin + `viewerContext` cho cả phòng `Active` và `Full`. | Mới có modal xem nhanh trên `RoomsPage.jsx`, chưa có route `/rooms/:groupId`. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |
| `FR-JOIN-03` | Kiểm tra `< 10` nhóm trước khi xin vào hoặc vào Waitlist | `_ensure_join_quota` kiểm tra trong transaction `FOR UPDATE`. | Chưa nối UI. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |
| `FR-JOIN-04` | Kiểm tra trạng thái phòng & mã mời phòng `Private` | Kiểm tra `status`, `expires_at` và `bcrypt.checkpw` cho `invite_code`. | Chưa nối UI. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |
| `FR-JOIN-05` | Trưởng nhóm bật/tắt chế độ duyệt bất kỳ lúc nào | `PATCH /api/study-groups/{group_id}` (`requireApproval`). | Chưa có UI cài đặt phòng. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |
| `FR-JOIN-06` | Khi bật duyệt: tạo `Pending`, Trưởng/Phó nhóm duyệt hoặc từ chối | `POST /{id}/join`, `GET /{id}/join-requests`, `POST .../approve`, `POST .../reject`. | `GroupMembersTab.jsx` đã có UI Duyệt/Từ chối nhưng chưa mount vào trang phòng. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |
| `FR-JOIN-07` | Khi tắt duyệt: tự động duyệt có điều kiện ngay lập tức | `_join_directly()` thêm thành viên, cập nhật trạng thái `Full` nếu chạm trần & reset 14 ngày. | Chưa nối UI. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |
| `FR-JOIN-08` | Đăng ký `Waitlist` tối đa 5 người FIFO (`1..5`) khi phòng `Full` | `POST /{id}/waitlist` & `POST /{id}/join` (tự fallback vào Waitlist), giới hạn `waitlist_limit <= 5`. | Chưa nối UI. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |
| `FR-JOIN-09` | Giữ chỗ 24h cho người đầu Waitlist; xác nhận/từ chối; Cron chuyển lượt | `POST /{id}/waitlist/accept`, `POST /{id}/waitlist/decline` + Cron nền & `POST /api/internal/cron/expire-waitlist-invites`. | Người được mời đã nhận được thông báo trên `NotificationDropdown.jsx`; chưa có nút Nhận chỗ trên UI phòng. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |

### 3.5. Quản lý Thành viên và Chức vụ Nhóm (`FR-MEMBER`)
| Mã FR | Tóm tắt yêu cầu | Backend (`develop`) | Frontend (`develop`) | Kết luận |
| :---: | :--- | :--- | :--- | :---: |
| `FR-MEMBER-01` | Trưởng nhóm bổ nhiệm / bãi nhiệm Phó nhóm (`ViceLeader`) | `PATCH /api/study-groups/{group_id}/members/{user_id}/role` + `AuditLog` + `Notification`. | `GroupMembersTab.jsx` có nút nhưng gửi sai body `{ role }` thay vì `{ groupRole }` (`GAP-08`). | `[HOÀN TẤT BE / MỘT PHẦN FE]` |
| `FR-MEMBER-02` | Trưởng nhóm chủ động chuyển giao quyền Trưởng nhóm | `POST /api/study-groups/{group_id}/transfer-leadership` hạ Leader cũ xuống `Member`, nâng Leader mới. | `GroupMembersTab.jsx` có nút `Chuyển Trưởng nhóm` khớp payload `{ newLeaderId }`. | `[HOÀN TẤT BE / MỘT PHẦN FE]` |
| `FR-MEMBER-03` | Trưởng nhóm rời phòng: chọn người kế nhiệm hoặc tự động kế nhiệm `BR-10` | `POST /api/study-groups/{group_id}/leave` nhận `successorId` tùy chọn hoặc tự chọn `ViceLeader` $\rightarrow$ `longest_member`. | `GroupMembersTab.jsx` mới gọi `leaveGroup` không tham số (chưa có hộp thoại chọn người kế nhiệm). | `[HOÀN TẤT BE / MỘT PHẦN FE]` |
| `FR-MEMBER-04` | Thành viên rời nhóm & thu hồi quyền tức thì (`OPEN-05`) | Huỷ `is_active`, thu hồi `file_download_requests`, ngắt Socket.IO `evict_user_from_room`. | Có nút `Rời nhóm` trên `GroupMembersTab.jsx` (chưa mount route). | `[HOÀN TẤT BE / MỘT PHẦN FE]` |
| `FR-MEMBER-05` | Cập nhật sĩ số khi rời nhóm, kích hoạt Waitlist 24h hoặc mở lại `Active` | `_process_waitlist_on_leave()` tự động mời người đầu hàng đợi hoặc đổi `Full` $\rightarrow$ `Active`. | Tự động phản ánh qua API & Notification. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |
| `FR-MEMBER-06` | Xóa mềm nội dung cá nhân trong 15p (chat) / 24h (file chưa duyệt tải) | Chưa có endpoint xóa mềm cho người tạo nội dung. | Chưa có UI. | `[CHƯA TRIỂN KHAI]` (`GAP-09`, `GAP-10`) |

### 3.6. Chat Nhóm (`FR-CHAT`), Tài liệu (`FR-FILE`) và Lịch rảnh (`FR-TIME`)
| Mã FR | Tóm tắt yêu cầu | Backend (`develop`) | Frontend (`develop`) | Kết luận |
| :---: | :--- | :--- | :--- | :---: |
| `FR-CHAT-01` | Gửi/nhận chat thời gian thực (Socket.IO) & tính tương tác reset 14 ngày | `chat/socket_service.py` xác thực JWT + thành viên `ACTIVE`, lọc chống spam và cộng tín hiệu `valid_message` + cập nhật `last_activity_at`. | Chưa có UI khung chat phòng học. | `[MỘT PHẦN]` (`GAP-09`) |
| `FR-CHAT-02` | Hiển thị tên, avatar, chức vụ nhóm và thời gian gửi | Payload Socket hiện mới có `senderId`, `senderName`, `timestamp` (thiếu `avatarUrl`, `groupRole`). | Chưa có UI. | `[MỘT PHẦN]` (`GAP-09`) |
| `FR-CHAT-03` | Lưu lịch sử chat theo phòng; chặn người đã rời nhóm | Đã chặn người rời nhóm (`OPEN-05`), nhưng lịch sử mới lưu tạm **LRU RAM (50 tin/phòng)**, chưa ghi bảng `group_messages`. | Chưa có UI. | `[MỘT PHẦN]` (`GAP-09`) |
| `FR-CHAT-04` | Thu hồi (soft-delete) tin nhắn của chính mình trong 15 phút | Chưa có API/event cho người gửi tự xóa mềm tin nhắn trong 15 phút. | Chưa có UI. | `[CHƯA TRIỂN KHAI]` (`GAP-09`) |
| `FR-CHAT-05` | Moderator/Admin truy xuất ngữ cảnh tin nhắn bị báo cáo (kể cả đã soft-delete) | `reports/repository.py` (`build_evidence_snapshot`) đã đọc nội dung gốc từ bảng `group_messages` bất kể `is_deleted`. | Chờ `T-27` lưu tin nhắn vào `group_messages` + UI kiểm duyệt. | `[MỘT PHẦN]` |
| `FR-FILE-01..06` | Upload tài liệu nhóm, xóa mềm 24h chưa cấp tải, Preview bảo mật, `DownloadRequest` & Duyệt/Thu hồi tải | Mới có `POST /api/upload` đẩy Cloudinary chung (chưa gắn auth & chưa lưu bảng `group_files`, chưa có Preview bảo mật & `DownloadRequest`). | Chưa có UI Tab Tài liệu. | `[CHƯA TRIỂN KHAI]` (`GAP-10`) |
| `FR-FILE-07` | Chặn xem/tải tài liệu trên hệ thống ngay khi rời nhóm | `group_members/repository.py` đã có `revoke_member_download_requests` chuyển quyền tải sang `Revoked` ngay khi rời nhóm. | Chờ tích hợp cùng module File. | `[MỘT PHẦN]` |
| `FR-TIME-01..04` | Đánh dấu lịch rảnh tuần, tổng hợp, highlight giờ tối ưu & reset 14 ngày | Đã có bảng `availability_slots` & hàm nhận tín hiệu `schedule_update` ở `contributions`; chưa có API CRUD lịch rảnh. | Chưa có UI Tab Lịch rảnh. | `[CHƯA TRIỂN KHAI]` (`GAP-11`) |

### 3.7. Đánh giá Đóng góp 50/50 (`FR-RATE`) và Báo cáo Kiểm duyệt (`FR-REPORT`)
| Mã FR | Tóm tắt yêu cầu | Backend (`develop`) | Frontend (`develop`) | Kết luận |
| :---: | :--- | :--- | :--- | :---: |
| `FR-RATE-01` | Tự động thu thập 3 chỉ số hệ thống (chat hợp lệ, file, lịch rảnh) | `contributions/repository.py` & `record_system_signal` + endpoint hỗ trợ test `POST /{group_id}/contributions/signals`. | Chưa có UI trên `develop`. | `[HOÀN TẤT BE / CHỜ NỐI FE]` (`GAP-12`) |
| `FR-RATE-02` | Chấm điểm thành viên cùng nhóm thang 1–5 + tiêu chí & nhận xét | `POST /api/study-groups/{group_id}/reviews` kiểm tra độ lệch tiêu chí `<= 1.0`, cấm tự chấm. | Chưa có UI trên `develop`. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |
| `FR-RATE-03` | Tính điểm tổng hợp cố định 50% hệ thống + 50% thành viên | `compute_final_score` dùng `Decimal` chính xác + gán nhãn (*Thành viên mới, Tích cực, Đóng góp tốt, Cần cố gắng*). | Chưa có UI trên `develop`. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |
| `FR-RATE-04` | Giới hạn tần suất đánh giá & chống spam / trả đũa | Thời gian tham gia tối thiểu, cooldown 7 ngày/cặp, rate-limit theo phút, phát hiện `MUTUAL_LOW_SCORE_24H` vào `AuditLog`. | Chưa có UI trên `develop`. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |
| `FR-RATE-05` | Phân tầng quyền xem điểm & ẩn danh tuyệt đối người chấm | `GET .../contributions/me` (ẩn người chấm + ẩn comment nếu `< 2` lượt); `GET .../contributions` chỉ mở cho Leader & Admin. | Chưa có UI trên `develop`. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |
| `FR-RATE-06` | Gửi khiếu nại đánh giá bất thường để kiểm tra log gốc | Gửi báo cáo `targetType = "Review"` qua `POST /api/reports`; khi `Resolved` + `hide_target_content` sẽ gỡ review vi phạm và tính lại điểm ngay! | Chưa có UI trên `develop`. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |
| `FR-REPORT-01..06` | Gửi báo cáo 5 loại đối tượng, gắn tag Khoa, hàng đợi Moderator, `claim` $\rightarrow$ `escalate` $\rightarrow$ `resolve`/`reject` + lưu `ModerationAction` & `AuditLog` | `POST /api/reports`, `GET /api/reports/me`, `GET /api/moderation/reports`, `GET .../{id}`, `POST .../claim`, `escalate`, `resolve`, `reject` hoàn thiện 100%, chống xung đột lợi ích & khóa chặt phạm vi Khoa/chuyên mục. | Chưa có UI gửi báo cáo & cổng kiểm duyệt trên `develop`. | `[HOÀN TẤT BE / CHỜ NỐI FE]` (`GAP-13`) |

### 3.8. Quản trị (`FR-ADMIN`), Vòng đời Phòng (`FR-LIFE`) và Video Call Demo (`FR-CALL`)
| Mã FR | Tóm tắt yêu cầu | Backend (`develop`) | Frontend (`develop`) | Kết luận |
| :---: | :--- | :--- | :--- | :---: |
| `FR-ADMIN-01` | `Admin trường` tạo tài khoản quản trị & gán phạm vi Khoa/hàng đợi | `POST /api/admin/users/staff`, `PUT /api/admin/users/{id}/roles`, `DELETE .../roles/{assignment_id}`. | `AccountManagementPage.jsx` (`/admin/accounts`) hỗ trợ gán/sửa/thu hồi phạm vi E2E *(chưa có form gọi `POST /staff` tạo mới trực tiếp, hiện gán quyền trên tài khoản Active có sẵn)*. | `[HOÀN TẤT E2E]` |
| `FR-ADMIN-02` | `Admin khoa` truy cập cổng quản trị giới hạn trong Khoa được giao | `admin_groups` & `moderation` tự động lọc theo `get_managed_department_ids()` và chặn `403` khi vượt khoa. | `Layout.jsx` mở menu *Duyệt phòng* cho `DepartmentAdmin`; `RoomApprovalPage.jsx` hoạt động đúng phạm vi khoa. | `[HOÀN TẤT E2E]` |
| `FR-ADMIN-03` | `Người kiểm duyệt` truy cập hàng đợi theo phạm vi được phân công | `GET /api/moderation/reports` lọc tự động theo Khoa & `assigned_category`. | `Layout.jsx` chưa có mục menu Hàng đợi kiểm duyệt cho `Moderator`. | `[HOÀN TẤT BE / CHỜ NỐI FE]` |
| `FR-ADMIN-04` | Admin lọc danh sách phòng theo 6 trạng thái, Khoa, Ngành, loại | `GET /api/admin/study-groups?status=...&department_id=...` | `RoomApprovalPage.jsx` lọc đủ 6 trạng thái + Khoa + Ngành + Quyền riêng tư + Từ khóa. | `[HOÀN TẤT E2E]` |
| `FR-ADMIN-05` | Duyệt, từ chối, sửa, khóa, lưu trữ, giải tán & `SchoolAdmin` khôi phục 90 ngày | Mới có `approve` và `reject`; chưa có `lock`, `archive`, `restore`. | Mới có nút Duyệt và Từ chối. | `[MỘT PHẦN]` (`GAP-07`) |
| `FR-ADMIN-06` | `Admin trường` khóa tạm thời / vô hiệu hóa / mở khóa tài khoản | `PATCH /api/admin/users/{id}/status`. | `AccountManagementPage.jsx` chạy E2E. | `[HOÀN TẤT E2E]` |
| `FR-ADMIN-07` | Admin xem lịch sử hoạt động & dữ liệu phòng `Archived` | `GET /api/admin/study-groups?status=Archived` xem được thông tin cơ bản; `group_members` & `contributions` cho Admin xem; chưa xem được chi tiết phòng `Archived` qua `GET /api/study-groups/{id}`. | Xem được thẻ phòng `Archived` trên `RoomApprovalPage.jsx`. | `[MỘT PHẦN]` |
| `FR-ADMIN-08` | Trang **Dashboard thống kê** (KPI cards & biểu đồ) | Chưa có endpoint thống kê tổng hợp. | Chưa có trang Dashboard (Sprint 4). | `[CHƯA TRIỂN KHAI]` (`GAP-14`) |
| `FR-ADMIN-09` | Giao diện tra cứu **Nhật ký hệ thống (`AuditLog`)** | Dữ liệu `audit_logs` đã ghi đầy đủ ở DB; chưa mở endpoint `GET /api/admin/audit-logs`. | Chưa có trang tra cứu `AuditLog` (Sprint 4). | `[CHƯA TRIỂN KHAI]` (`GAP-14`) |
| `FR-LIFE-01..05` | Cập nhật `last_activity_at`, Cron 14 ngày cảnh báo + 7 ngày `Archived`, giữ 90 ngày & `Restore` | Đã cập nhật `last_activity_at` khi thêm thành viên/chat và chặn truy cập phòng `Archived`; chưa có Cron 14+7 ngày & API `Restore`. | Chưa có UI. | `[MỘT PHẦN]` (`GAP-15`) |
| `FR-CALL-01..04` | Màn hình Video Call Demo mô phỏng mic/cam/share/raise hand/timer | Đã có bảng `simulated_meetings`; không bắt buộc WebRTC. | Chưa có component/màn hình Video Call Demo. | `[CHƯA TRIỂN KHAI]` (`GAP-16`) |

---

## 4. Đối chiếu 12 Tiêu chí Nghiệm thu Chính thức (`AC-01` → `AC-12`)

| Mã AC | Tiêu chí nghiệm thu | Mức sẵn sàng Demo trên `develop` | Kênh Demo Khả dụng Hiện tại |
| :---: | :--- | :---: | :--- |
| **AC-01** | Whitelist domain email trường + OTP + tự khai báo MSSV/Khoa | **90%** | **Web UI** (`/register`, `/verify-otp`) + API Hồ sơ (`/api/students/profile/{id}`). |
| **AC-02** | Chặn đăng nhập & mọi API đối với tài khoản `Pending Verification` hoặc bị khóa | **100%** | **Web UI** (`/login`, `/admin/accounts`) + **Swagger/Postman** (`403 ACCOUNT_NOT_VERIFIED` / `ACCOUNT_NOT_ACTIVE`). |
| **AC-03** | Chặn sinh viên có đủ 10 nhóm tạo thêm phòng, xin vào nhóm thứ 11 hoặc vào Waitlist | **100% (BE)** | **Swagger/Postman** (`409 MAX_GROUPS_REACHED`, đã có `test_tv05_join.py` pass). |
| **AC-04** | Phòng mới ở `Pending Approval`, ẩn khỏi tìm kiếm cho tới khi Admin khoa/trường duyệt; từ chối bắt buộc lý do | **100% (BE + Admin UI)** | Tạo phòng qua **Swagger/Postman** $\rightarrow$ Duyệt/Từ chối trực tiếp trên **Web UI** (`/admin/rooms/approval`). |
| **AC-05** | Phòng `Full` ẩn tìm kiếm, mở được bằng link trực tiếp vào Waitlist (tối đa 5 người), giữ chỗ 24h & chuyển lượt | **100% (BE)** | **Swagger/Postman** (`GET /api/study-groups/{id}`, `POST .../waitlist`, `POST /api/internal/cron/expire-waitlist-invites`) + **Web UI Chuông thông báo**. |
| **AC-06** | Bật duyệt: chỉ Trưởng/Phó nhóm duyệt; Tắt duyệt: tự động duyệt có điều kiện (4 điều kiện) | **100% (BE)** | **Swagger/Postman** (`PATCH /api/study-groups/{id}`, `POST .../join`, `POST .../join-requests/{req_id}/approve`). |
| **AC-07** | Trưởng nhóm rời phòng kế nhiệm đúng thứ tự (`Chỉ định → Phó nhóm → Thành viên lâu nhất`) & cắt quyền tức thì | **100% (BE)** | **Swagger/Postman** (`POST /api/study-groups/{id}/leave`) + Socket.IO `room_access_revoked` + `403 NOT_GROUP_MEMBER`. |
| **AC-08** | Preview tài liệu bảo mật, duyệt yêu cầu tải, xóa mềm chat 15p & tài liệu 24h chưa cấp tải | **15%** | **Chưa thể demo** trên `develop` (cần hoàn thiện `GAP-09` & `GAP-10` trong Sprint 3). |
| **AC-09** | Cảnh báo 14 ngày không tương tác, +7 ngày tự `Archived`, giữ 90 ngày & `Admin trường` khôi phục | **30%** | Mới demo được tự động `Archived` khi thành viên cuối rời phòng & chặn truy cập phòng `Archived`; chờ Cron 14+7 ngày & API `Restore` (`GAP-15`). |
| **AC-10** | `Admin khoa` duyệt phòng & xử lý báo cáo đúng Khoa, bị chặn `403` khi sang Khoa khác | **100%** | **Web UI** (`/admin/rooms/approval`) + **Swagger/Postman** (`403 DEPARTMENT_SCOPE_FORBIDDEN`). |
| **AC-11** | `Người kiểm duyệt` chỉ xử lý báo cáo trong phạm vi được giao và chuyển cấp (`Escalated`) thành công | **100% (BE)** | **Swagger/Postman** (`/api/moderation/reports` $\rightarrow$ `claim` $\rightarrow$ `escalate` lên `DepartmentAdmin` / `SchoolAdmin`). |
| **AC-12** | Màn hình Video Call Demo mở từ phòng học, tương tác mượt trên Light/Dark Mode | **0%** | **Chưa thể demo** trên `develop` (chờ triển khai UI mô phỏng `GAP-16`). |

---

## 5. Danh mục Tổng hợp Lỗ hổng Kỹ thuật & Chênh lệch Tích hợp FE–BE (`GAP-01` → `GAP-16`)

> Bảng dưới đây tổng hợp cả các lỗi đã ghi nhận tại `docs/sprint3-qa-bug-log.md` và **các lỗi mới phát hiện trong đợt rà soát `T-21`** trên nhánh `develop`:

| Mã Gap | Mức độ | Phân hệ / File liên quan | Mô tả chi tiết vấn đề | Squad xử lý |
| :---: | :---: | :--- | :--- | :---: |
| `GAP-01` | **P2** | `backend/app/modules/auth/schemas.py`<br>`frontend/src/pages/RegisterPage.jsx` | `RegisterRequest` và form Đăng ký chưa có trường tùy chọn/bắt buộc `student_code` & `department_id` theo `FR-AUTH-01` (`OPEN-10`). | Squad 2 |
| `GAP-02` | **P1** | `frontend/src/services/profileService.ts`<br>`frontend/src/pages/MyProfilePage.tsx`<br>`frontend/src/App.jsx` | *(1)* `MyProfilePage.tsx` import `getAllowedEmailDomains` nhưng `profileService.ts` **chưa export hàm này** (sẽ lỗi biên dịch ngay khi mount).<br>*(2)* FE gọi `/api/users/me`, `/api/users/me/privacy`, `/api/users/{id}` (snake_case) trong khi BE mở `/api/students/profile/{student_id}` (camelCase).<br>*(3)* `MyProfilePage` & `MemberProfilePage` chưa gắn route vào `App.jsx`. | Squad 4 |
| `GAP-03` | **P0 (Sec)** | `backend/app/modules/students/controller.py`<br>`backend/app/modules/students/service.py` | **Vi phạm `NFR-SEC-02` & `NFR-SEC-04`:** `GET` và `PUT /api/students/profile/{student_id}` hoàn toàn **không gắn `Depends(get_current_user)`** (ai cũng sửa được hồ sơ người khác mà không cần token), đồng thời chưa ẩn `studentCode`/`email`/`bio` khi `privacy_settings` tắt (`FR-PROFILE-03`). | Squad 4 |
| `GAP-04` | **P0 (Sec)** | `backend/app/modules/storage/controller.py` | `POST /api/upload` chưa yêu cầu đăng nhập JWT (`Depends(get_current_user)`), cho phép người lạ đẩy file lên tài khoản Cloudinary của dự án. | Squad 4 |
| `GAP-05` | **P1** | `frontend/src/services/roomApi.js`<br>`frontend/src/pages/RoomsPage.jsx`<br>`frontend/src/pages/CreateRoomPage.jsx` | `roomApi.js` vẫn dùng `MOCK_ROOMS` và `localStorage`, chưa nối sang `GET/POST /api/study-groups`; `CreateRoomPage.jsx` cho nhập `maxMembers` `2..50` (lệch DB `5..30`); chưa có route `/rooms/:groupId` để xem chi tiết phòng đầy qua link trực tiếp, xin tham gia và vào Waitlist. | Squad 3 |
| `GAP-06` | **P2** | `backend/app/modules/admin_groups/` | Thiếu tính năng cho `SchoolAdmin` tạo phòng trực tiếp ở trạng thái `Active` và chỉ định Trưởng nhóm (`FR-GROUP-05`, `BR-05`). | Squad 3 / 5 |
| `GAP-07` | **P1** | `backend/app/modules/admin_groups/`<br>`frontend/src/pages/admin/RoomApprovalPage.jsx` | Thiếu API & nút thao tác Admin cho **Khóa (`Locked`)**, **Mở khóa**, **Lưu trữ/Giải tán (`Archived`)** và đặc biệt là **`SchoolAdmin` Khôi phục (`Restore`) phòng `Archived` trong 90 ngày** (`FR-GROUP-07`, `FR-ADMIN-05`, `OPEN-12`). | Squad 3 / 5 |
| `GAP-08` | **P1** | `frontend/src/pages/GroupMembersTab.jsx`<br>`frontend/src/services/groupMemberApi.js` | **3 lỗi lệch hợp đồng mới phát hiện:**<br>1. `GroupMembersTab.jsx` đọc `membersData.members` thay vì `membersData.items` $\rightarrow$ danh sách thành viên luôn rỗng.<br>2. BE không trả `myRole` ở root response nên `myRole` luôn bị fallback thành `Member` (ẩn mất nút của Trưởng/Phó nhóm).<br>3. `groupMemberApi.js` (`updateMemberRole`) gửi `{ role }` thay vì `{ groupRole }` khiến `PATCH .../role` bị lỗi `400/422`. Ngoài ra chưa có UI chọn `successorId` khi Trưởng nhóm rời phòng. | Squad 4 |
| `GAP-09` | **P1** | `backend/app/modules/chat/socket_service.py`<br>`frontend/` | Tin nhắn chat mới lưu trên RAM (`_room_messages`), chưa lưu xuống bảng `group_messages`; chưa có API/event thu hồi tin nhắn trong 15 phút (`FR-CHAT-03,04`, `AC-08`); chưa có giao diện Chat FE. | Squad 4 |
| `GAP-10` | **P1** | `backend/app/modules/` (File module)<br>`frontend/` | Chưa có module Tài liệu phòng học (`group_files` & `file_download_requests`): thiếu Upload theo phòng, Preview bảo mật qua Backend, gửi/duyệt/từ chối/thu hồi `DownloadRequest`, và xóa mềm trong 24h khi chưa có lượt duyệt tải (`FR-FILE-01..06`, `AC-08`). | Squad 3 |
| `GAP-11` | **P2** | `backend/app/modules/` (Schedule)<br>`frontend/` | Chưa có API & UI Lịch rảnh nhóm (`availability_slots`, tổng hợp và highlight khung giờ tối ưu `FR-TIME-01..04`). | Squad 5 |
| `GAP-12` | **P2** | `frontend/` (Contributions UI) | Backend Đánh giá đóng góp 50/50 (`contributions`) đã hoàn tất 100%, nhưng nhánh `develop` chưa có service/UI Frontend (`T-24`). | Squad 2 |
| `GAP-13` | **P2** | `frontend/` (Reports & Moderation UI) | Backend Báo cáo vi phạm & Kiểm duyệt chuyển cấp (`reports`) đã hoàn tất 100%, nhưng nhánh `develop` chưa có UI gửi báo cáo, mục menu Moderator và trang Hàng đợi kiểm duyệt (`T-34`). | Squad 2 / 5 |
| `GAP-14` | **P2** | `backend/` & `frontend/` (Admin Analytics) | Chưa có API & UI Dashboard thống kê KPI/biểu đồ (`FR-ADMIN-08`) và trang tra cứu `AuditLog` (`FR-ADMIN-09`) (thuộc Sprint 4). | Squad 4 |
| `GAP-15` | **P2** | `backend/app/modules/` (Lifecycle Cron) | Chưa có Cron job / internal API quét phòng 14 ngày không tương tác (cảnh báo) và +7 ngày chuyển `Archived` (`FR-LIFE-02..04`, `AC-09`) (thuộc Sprint 4). | Squad 3 / 5 |
| `GAP-16` | **P2** | `frontend/` (Simulated Video Call) | Chưa có màn hình Video Call Demo mô phỏng cam/mic/share screen/giơ tay/đồng hồ phiên họp (`FR-CALL-01..04`, `AC-12`). | Squad 4 / 5 |

---

*Ghi chú bổ sung về điều hướng Notification (`link_url`):* Hiện tại Backend đang sinh `link_url` chưa đồng nhất giữa các module (`/groups/{id}` ở `admin_groups`, `group_members`, `waitlist`; `/rooms/{id}` ở `study_groups`; `/profile` ở `admin_users`; `/moderation/reports?reportId=...` ở `reports`). Khi Frontend bổ sung các trang này vào `App.jsx`, cần thống nhất chuẩn `/rooms/:groupId` (kèm `<Route path="/groups/:groupId" ... />` redirect sang `/rooms/:groupId`) để khi bấm vào thông báo trên `NotificationDropdown` không bị đẩy về trang `/rooms` mặc định.
