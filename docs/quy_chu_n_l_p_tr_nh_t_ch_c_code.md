# 📐 QUY CHUẨN LẬP TRÌNH & TỔ CHỨC CODE (CODING STANDARDS)
**Dự án:** University Learning Community (StudyConnect - MVP)  
**Áp dụng cho:** Toàn bộ 10 thành viên (5 Squad - Frontend, Backend, Database, QA)

---

## 1. Nguyên tắc chung & Tư duy viết code
* **Rõ ràng hơn thông minh (Clarity over Cleverness):** Viết code dễ đọc để 9 bạn còn lại (đặc biệt là QA và người review PR) hiểu ngay ý đồ trong 10 giây, tránh viết biểu thức lồng nhau quá phức tạp.
* **Một hàm chỉ làm một việc (Single Responsibility):** Mỗi hàm chỉ đảm nhiệm một logic cụ thể (ví dụ: tách riêng hàm `validateSchoolEmail` khỏi hàm `registerStudent`). Độ dài lý tưởng của một hàm không quá **40–50 dòng**.
* **Không Hard-code cấu hình:** Tuyệt đối không viết cứng URL, mật khẩu, JWT secret, domain email trường hay các hằng số nghiệp vụ (như `10` nhóm, `15` phút xóa tin nhắn) trực tiếp trong code.
  * Thông số hạ tầng/bảo mật $\rightarrow$ đưa vào file `.env`.
  * Thông số nghiệp vụ động $\rightarrow$ đọc từ bảng `system_configs` trong Database.
* **Không tự ý sửa ngoài phạm vi thư mục Squad:** Cần dùng chung hàm/component ở thư mục dùng chung (`shared/`, `components/ui/`, `middlewares/`) thì nhắn trước trên nhóm chung để tránh xung đột (conflict).

---

## 2. Quy tắc đặt tên (Naming Conventions)

| Đối tượng | Quy tắc (Case) | Ví dụ chuẩn | Ví dụ cần tránh |
| :--- | :--- | :--- | :--- |
| **Biến & Hàm (JS/TS)** | `camelCase` | `userId`, `getActiveGroupCount()`, `isSlotAvailable` | `user_id`, `GetGroup()`, `data1` |
| **Biến & Hàm (Python)** | `snake_case` | `user_id`, `get_active_group_count()` | `userId`, `funcA()` |
| **Class / Interface / Type** | `PascalCase` | `StudyGroup`, `CreateGroupDto`, `AuthPayload` | `studyGroup`, `create_group_dto` |
| **Component React** | `PascalCase` | `GroupCard.tsx`, `WaitlistBanner.tsx` | `groupCard.tsx`, `card.tsx` |
| **Hằng số cố định (Constants)** | `UPPER_SNAKE_CASE` | `MAX_ACTIVE_GROUPS = 10`, `OTP_EXPIRE_MINUTES = 5` | `maxGroups = 10` |
| **Bảng & Cột Database (SQL)** | `snake_case` (số nhiều cho bảng) | `study_groups`, `last_activity_at`, `user_id` | `StudyGroups`, `lastActivityAt` |
| **Đường dẫn API (Endpoints)** | `kebab-case` (danh từ số nhiều) | `GET /api/study-groups/:groupId/members` | `GET /api/getGroupMembers` |

### Quy tắc đặt tiền tố cho tên hàm (Verb-Noun)
Tên hàm phải bắt đầu bằng **động từ** thể hiện đúng hành động:
* `get...` / `fetch...`: Lấy dữ liệu (ví dụ: `getGroupById`, `fetchUserNotifications`).
* `create...` / `add...`: Tạo mới dữ liệu (ví dụ: `createJoinRequest`).
* `update...` / `set...`: Cập nhật dữ liệu (ví dụ: `updateMemberRole`).
* `delete...` / `softDelete...` / `remove...`: Xóa hoặc ẩn dữ liệu (ví dụ: `softDeleteMessage`).
* `check...` / `validate...` / `is...` / `can...`: Kiểm tra điều kiện, trả về `boolean` (ví dụ: `isGroupFull`, `canDeleteFile`).

---

## 3. Quy chuẩn thiết kế Hàm (Function Rules)

### 3.1. Tham số đầu vào (Parameters)
* Một hàm chỉ nên nhận tối đa **3 tham số**. Nếu nhiều hơn 3 tham số, bắt buộc gom vào một Object/DTO có định nghĩa kiểu rõ ràng.
  ```typescript
  // ❌ Tránh
  function createGroup(name, subject, deptId, maxMembers, privacy, purpose) {}

  // ✅ Nên dùng
  function createGroup(payload: CreateGroupPayload) {}
  ```
* Luôn kiểm tra và làm sạch dữ liệu đầu vào (`trim()`, kiểm tra `null`/`undefined`, validate schema bằng Zod/Joi/Pydantic) ngay ở tầng Controller/Validator trước khi đưa xuống Service.

### 3.2. Xử lý lỗi (Error Handling)
* **Không nuốt lỗi (Empty Catch):** Cấm viết `catch (err) {}` mà không xử lý hoặc không trả lỗi rõ ràng.
* **Kiểm tra điều kiện chặn sớm (Guard Clauses):** Kiểm tra các trường hợp không hợp lệ và `return` / `throw` lỗi ngay đầu hàm thay vì lồng nhiều tầng `if...else`.
  ```typescript
  // ✅ Dùng Guard Clauses giúp code phẳng, dễ đọc
  async function joinGroup(userId: string, groupId: string) {
    const group = await groupRepo.findById(groupId);
    if (!group) throw new AppError(404, 'GROUP_NOT_FOUND', 'Không tìm thấy phòng học.');
    if (group.status === 'Locked') throw new AppError(403, 'GROUP_LOCKED', 'Phòng học đang bị khóa.');

    // Logic xử lý chính nằm gọn ở dưới...
  }
  ```

---

## 4. Quy chuẩn API & Phản hồi JSON (Backend $\leftrightarrow$ Frontend)
Để Frontend không phải đoán định dạng dữ liệu của từng bạn Backend, **mọi API trong dự án phải trả về chung 1 cấu trúc JSON**:

* **Khi thành công (`200`, `201`):**
  ```json
  {
    "success": true,
    "message": "Tạo phòng học thành công",
    "data": {
      "groupId": "uuid-...",
      "status": "Pending Approval"
    }
  }
  ```
* **Khi có lỗi nghiệp vụ hoặc hệ thống (`400`, `401`, `403`, `404`, `409`, `500`):**
  ```json
  {
    "success": false,
    "errorCode": "MAX_GROUPS_REACHED",
    "message": "Bạn đã đạt giới hạn tối đa 10 nhóm đang hoạt động."
  }
  ```
* **Quy tắc HTTP Status Code:**
  * `200 OK`: Lấy dữ liệu, cập nhật, xóa thành công.
  * `201 Created`: Tạo tài nguyên mới thành công (đăng ký, tạo nhóm, gửi tin nhắn).
  * `400 Bad Request`: Dữ liệu gửi lên sai định dạng/thiếu trường.
  * `401 Unauthorized`: Chưa đăng nhập hoặc token hết hạn.
  * `403 Forbidden`: Đã đăng nhập nhưng không đủ quyền (ví dụ: Member thường đòi duyệt thành viên, hoặc Admin khoa A đòi duyệt nhóm khoa B).
  * `404 Not Found`: Không tìm thấy dữ liệu.
  * `409 Conflict`: Vi phạm ràng buộc nghiệp vụ (ví dụ: đã gửi yêu cầu tham gia nhóm này rồi, hoặc đã đánh giá thành viên này rồi).

---

## 5. Quy chuẩn Frontend (React / UI)
* **Tách logic khỏi giao diện:** Không gọi trực tiếp `fetch`/`axios` bên trong file JSX/Component trang; gom toàn bộ lời gọi API vào thư mục `src/services/` (ví dụ: `groupService.ts`, `authService.ts`).
* **Đủ 4 trạng thái giao diện:** Mọi màn hình tải dữ liệu từ API bắt buộc phải xử lý đủ 4 trạng thái:
  1. `Loading` (đang tải - hiện spinner/skeleton).
  2. `Error` (lỗi mạng/server - hiện thông báo thân thiện + nút thử lại).
  3. `Empty` (danh sách trống - hiện thông báo hướng dẫn người dùng).
  4. `Success` (hiển thị dữ liệu).
* **Hỗ trợ Dark Mode & Responsive:** Sử dụng biến màu/class theme thống nhất (không hard-code mã màu `#ffffff` hay `#000000` cứng) để đảm bảo tính năng chuyển đổi Sáng/Tối hoạt động đồng bộ trên mọi trang.

---

## 6. Quy chuẩn Comment & Git Commit

### 6.1. Khi nào cần viết Comment?
* Không comment những dòng code hiển nhiên (ví dụ: `// tăng biến đếm lên 1`).
* **Bắt buộc comment** ở các đoạn logic nghiệp vụ đặc thù gắn với mã SRS/Business Rule để người sau đọc hiểu lý do tồn tại của đoạn code đó:
  ```typescript
  // [BR-03] Sinh viên chỉ được tham gia tối đa 10 nhóm đang hoạt động (Active/Full/Locked)
  if (activeGroupCount >= 10) {
    throw new AppError(409, 'MAX_GROUPS_REACHED', 'Đã đạt giới hạn 10 nhóm hoạt động.');
  }
  ```

### 6.2. Cú pháp Commit Message (Conventional Commits)
Mỗi commit đẩy lên Git phải theo mẫu: `<loại>(<phạm-vi>): <mô-tả-ngắn-gọn>`
* `feat(auth): them api xac thuc otp email truong`
* `fix(waitlist): sua loi khong tu dong moi nguoi tiep theo sau 24h`
* `docs(erd): cap nhat data dictionary bang group_files`
* `refactor(groups): tach ham kiem tra quyen truong nhom`
* `test(chat): them test case xoa tin nhan trong 15 phut`

### 6.3. Checklist trước khi tạo Pull Request (PR) vào `develop`
- [ ] Code chạy không báo lỗi đỏ ở terminal và trình duyệt.
- [ ] Đã xóa hết `console.log()` thừa dùng để debug.
- [ ] Không đẩy nhầm file `.env`, `node_modules/` hay file rác cá nhân.
- [ ] Đã kéo code mới nhất từ `develop` về nhánh của mình và xử lý xong xung đột (nếu có).