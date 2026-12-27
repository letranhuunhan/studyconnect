# KỊCH BẢN DEMO CHI TIẾT THEO TỪNG VAI TRÒ (TASK T-21)

> **Dự án:** University Learning Community (`StudyConnect` — MVP, SRS v0.3)  
> **Cơ sở xây dựng:** Mã nguồn thực tế nhánh `develop` (`TQuyy/studyconnect` @ `8e01727`) + Đặc tả chuẩn [`docs/SRS_v0.3_StudyConnect.md`](../SRS_v0.3_StudyConnect.md)  
> **Mục tiêu:** Kịch bản được thiết kế theo **1 mạch truyện xuyên suốt (End-to-End Storyline)** đi qua đủ **6 vai trò** trong SRS v0.3, chỉ rõ từng bước thao tác trên **Giao diện Web UI (`localhost:5173`)** kết hợp **Swagger UI / Postman (`localhost:8000/docs`)** cho các API Backend đã hoàn thành trên `develop`, kèm phần mở rộng khi ghép nối đủ UI Sprint 3–4.

---

## 1. Chuẩn bị Môi trường & Tài khoản Demo (5 phút trước buổi Demo)

### 1.1. Khởi chạy Hệ thống Local

1. **Khởi tạo Database & Seed Khoa (`PostgreSQL`):**
   - Chạy lần lượt `backend/migrations/001_init_schema.sql`, `002_seed_departments.sql`, `003_add_otp_lockout.sql` (hoặc dùng DB Supabase dev của nhóm).
2. **Seed bộ 8 tài khoản chuẩn cho đủ các vai trò:**
   ```powershell
   cd backend
   .\.venv\Scripts\python.exe -m scripts.seed_demo_accounts --password "<MatKhauDemo>"
   # Thêm --allow-remote-db nếu trỏ tới Supabase dev
   ```
3. **Bật Backend (FastAPI + Socket.IO — cổng `8000`):**
   ```powershell
   cd backend
   # Đảm bảo VITE_USE_MOCK_API=false ở FE; nếu muốn demo nhanh đánh giá 50/50 không cần chờ 1 giờ tham gia nhóm, đặt REVIEW_MIN_MEMBERSHIP_HOURS=0 trong backend/.env
   .\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
   ```
4. **Bật Frontend (React / Vite — cổng `5173`):**
   ```powershell
   cd frontend
   npm run dev
   ```
5. **Mở sẵn 3 cửa sổ trình duyệt / công cụ để chuyển vai mượt mà không cần đăng xuất nhiều lần:**
   - **Cửa sổ 1 (Trình duyệt chính — Normal Window):** Dành cho **Sinh viên / Trưởng nhóm / Phó nhóm** (`http://localhost:5173`).
   - **Cửa sổ 2 (Trình duyệt ẩn danh — Incognito Window):** Dành cho **Admin khoa / Admin trường** (`http://localhost:5173`).
   - **Cửa sổ 3 (Postman Collection `docs/api-contract/StudyConnect_Postman_Collection.json` hoặc Swagger `http://localhost:8000/docs`):** Dành cho các luồng Backend chuyên sâu (Waitlist 24h Cron, Kế nhiệm Trưởng nhóm, Đánh giá 50/50 ẩn danh, Kiểm duyệt chuyển cấp `Escalated`) và kiểm chứng chốt chặn bảo mật `403 / 409 / 429` (`NFR-SEC-02`).

### 1.2. Danh sách Tài khoản Sử dụng trong Kịch bản

| Vai trò Demo | Email đăng nhập | Khoa / MSSV | Vai trò trong mạch truyện Demo |
| :--- | :--- | :---: | :--- |
| **Sinh viên mới** *(đăng ký live)* | `sv.live@student.hcmus.edu.vn` *(hoặc email trường nhận OTP thật)* | `CNTT` | Demo đăng ký whitelist domain, nhập OTP, chặn đăng nhập khi chưa kích hoạt (`AC-01`, `AC-02`) |
| **Sinh viên 1 → Trưởng nhóm** | `student1.demo@student.hcmus.edu.vn` | `CNTT` (`23120001`) | Tạo phòng học Khoa CNTT, bật/tắt duyệt, bổ nhiệm Phó nhóm, xem tổng quan điểm 50/50, rời nhóm kích hoạt kế nhiệm (`AC-04`, `AC-06`, `AC-07`) |
| **Sinh viên 2 → Phó nhóm** | `student2.demo@student.hcmus.edu.vn` | `CNTT` (`23120002`) | Xin vào phòng riêng bằng mã mời, làm Phó nhóm duyệt thành viên, kế nhiệm chức Trưởng nhóm khi SV1 rời phòng (`AC-06`, `AC-07`) |
| **Sinh viên 3 (Khác khoa)** | `student3.demo@student.hcmus.edu.vn` | `TOAN` (`24110003`) | Mở link trực tiếp phòng `Full` vào Waitlist, nhận giữ chỗ 24h, chấm điểm 50/50 ẩn danh & gửi báo cáo/khiếu nại (`AC-05`, `OPEN-06..07`) |
| **Người kiểm duyệt Khoa CNTT** | `moderator.cntt.demo@hcmus.edu.vn` | Phạm vi: `CNTT` | Tiếp nhận báo cáo Khoa CNTT, bị chặn `403` ở báo cáo Khoa Toán, chuyển cấp (`Escalated`) lên Admin khoa/trường (`AC-11`) |
| **Admin khoa CNTT** | `deptadmin.cntt.demo@hcmus.edu.vn` | Phạm vi: `CNTT` | Phê duyệt/từ chối phòng Khoa CNTT, bị chặn `403` ở Khoa Toán, xử lý báo cáo cấp Khoa (`AC-04`, `AC-10`) |
| **Admin trường** | `schooladmin.demo@hcmus.edu.vn` | Toàn trường | Phân công phạm vi Admin khoa/Moderator, khóa/mở khóa tài khoản vi phạm, xử lý báo cáo `Escalated` cao nhất & kích hoạt Cron Waitlist 24h (`AC-02`, `AC-05`) |

---

## 2. Sơ đồ Mạch truyện Tổng thể (22–25 Phút Bảo vệ Đồ án)

```mermaid
sequenceDiagram
    autonumber
    actor SV1 as SV1 (Trưởng nhóm)
    actor AK as Admin Khoa CNTT
    actor SV2 as SV2 (Phó nhóm)
    actor SV3 as SV3 (Waitlist & Đánh giá)
    actor MOD as Moderator CNTT
    actor AT as Admin Trường

    SV1->>SV1: Đăng ký email trường + OTP + Light/Dark Mode (AC-01, AC-02)
    SV1->>AK: Tạo phòng Khoa CNTT -> Pending Approval (AC-04)
    AK->>SV1: Duyệt phòng CNTT -> Active + chặn 403 phòng Khoa Toán (AC-04, AC-10)
    SV2->>SV1: Xin vào phòng -> SV1/Phó nhóm duyệt -> Phòng đạt Full (AC-06)
    SV3->>SV1: Mở link trực tiếp phòng Full -> Vào Waitlist slot #1 (AC-05)
    SV1->>SV2: Bổ nhiệm SV2 làm Phó nhóm -> SV1 rời phòng -> SV2 kế nhiệm & cắt quyền SV1 tức thì (AC-07)
    AT->>SV3: Mở giữ chỗ 24h / Kích hoạt Cron -> SV3 xác nhận vào phòng (AC-05)
    SV3->>SV2: Chat hợp lệ + Đánh giá đóng góp 50/50 ẩn danh (OPEN-06, OPEN-07)
    SV2->>MOD: Gửi báo cáo vi phạm / khiếu nại đánh giá
    MOD->>AK: Claim báo cáo CNTT -> Escalate vượt thẩm quyền (AC-11)
    AK->>AT: Escalate vụ việc cần khóa tài khoản lên Admin trường
    AT->>AT: Kết luận báo cáo (ẩn nội dung) + Khóa tạm thời tài khoản vi phạm (FR-AUTH-06)
```

> **Quy ước nhãn kênh thực hiện trong từng bước bên dưới:**
> - **`[UI Web]`**: Thao tác trực tiếp trên giao diện `http://localhost:5173` (đã nối E2E trên nhánh `develop`).
> - **`[Live API / Postman]`**: Thực thi trên Postman Collection hoặc Swagger `http://localhost:8000/docs` (logic Backend đã chạy thật 100% trên `develop`, giao diện FE đang chờ ghép nối).
> - **`[Mở rộng Sprint 3–4]`**: Kịch bản trình diễn bổ sung ngay sau khi các Squad merge xong UI Tài liệu, Chat 15p, Lịch rảnh, Video Call Demo và Khôi phục 90 ngày.

---

## 3. Kịch bản Chi tiết Theo Từng Vai trò (6 Vai trò Chuẩn SRS v0.3)

---

### VAI TRÒ 1: SINH VIÊN (`STUDENT`) — Xác thực OTP, Tìm kiếm, Xin vào phòng, Waitlist 24h & Đánh giá 50/50

**Mục tiêu nghiệm thu:** `AC-01`, `AC-02`, `AC-03`, `AC-05`, `OPEN-02`, `OPEN-03`, `OPEN-06`, `OPEN-07`, `NFR-USAB-01`.

#### Cảnh 1.1 — Kiểm chứng Whitelist Domain Trường, Xác thực OTP & Light/Dark Mode (`[UI Web]`)
1. Mở `http://localhost:5173/register` trên **Cửa sổ 1**; bấm nút **Light | Dark** trên góc giao diện để chứng minh hệ thống chuyển đổi theme đồng bộ (`NFR-USAB-01`).
2. **Case âm (Chặn email ngoài trường — `BR-01`):**
   - Nhập `nguoila@gmail.com` và rời ô nhập (`blur`).
   - **Kết quả kỳ vọng:** Giao diện báo lỗi đỏ ngay lập tức *"Email này không thuộc miền được trường cho phép"* và khóa nút gửi; nếu gọi thẳng `POST /api/auth/register` cũng bị chặn `400 EMAIL_DOMAIN_NOT_ALLOWED`.
3. **Case dương (Đăng ký email trường & chặn đăng nhập trước OTP — `AC-01`, `AC-02`):**
   - Nhập email `@student.hcmus.edu.vn` hợp lệ, Họ tên, Mật khẩu $\ge 8$ ký tự $\rightarrow$ bấm **Gửi mã xác thực**.
   - Hệ thống chuyển sang màn `/verify-otp` với đồng hồ đếm ngược TTL và cooldown gửi lại 60 giây.
   - Mở tab mới sang `/login`, thử đăng nhập bằng tài khoản vừa tạo khi chưa nhập OTP $\rightarrow$ **Kết quả:** Hệ thống chặn đăng nhập (`403 ACCOUNT_NOT_VERIFIED`) và hiện màn hình *"Email chưa được xác thực"* kèm nút *Tiếp tục xác thực*.
   - Quay lại `/verify-otp`, nhập mã OTP 6 chữ số trong email $\rightarrow$ Kích hoạt tài khoản sang `Active` và đăng nhập thành công (cấp JWT, hiển thị chuông thông báo trên Header).

#### Cảnh 1.2 — Tạo Yêu cầu Mở Phòng & Kiểm chứng Ẩn Phòng Chờ Duyệt (`[Live API / Postman]` + `[UI Web]`)
1. Đăng nhập tài khoản `student1.demo@student.hcmus.edu.vn` (lấy `departmentId` của Khoa `CNTT` từ `GET /api/study-groups/departments`).
2. Gửi `POST /api/study-groups` tạo phòng học nhỏ (đặt `max_members: 5` để dễ demo phòng đầy, `privacy: "Private"`, `invite_code: "CNPM2026"`, `require_approval: true`, `purpose_committed: true`):
   - **Case âm (`FR-GROUP-02`):** Thử gửi `purpose_committed: false` $\rightarrow$ Bị chặn `400 PURPOSE_COMMITMENT_REQUIRED`.
   - **Case dương (`FR-GROUP-03`):** Gửi `purpose_committed: true` $\rightarrow$ Trả về `201 Created` với `status: "Pending Approval"`.
3. Gọi `GET /api/study-groups?q=...` $\rightarrow$ **Kết quả:** Phòng vừa tạo **chưa xuất hiện** trên danh sách tìm kiếm công khai cho đến khi Admin duyệt (`AC-04`).

#### Cảnh 1.3 — Tìm kiếm Phòng, Nhập Mã Phòng Riêng, Chặn Trần 10 Nhóm & Đăng ký Waitlist (`[Live API / Postman]`)
1. *(Sau khi Admin khoa CNTT duyệt phòng ở Vai trò 5)*:
   - `student2.demo@student.hcmus.edu.vn` gọi `GET /api/study-groups?q=...` $\rightarrow$ Thấy phòng đang `Active`.
   - **Case âm (Sai mã phòng riêng — `FR-GROUP-08`):** Gọi `POST /api/study-groups/{group_id}/join` với `{"invite_code": "SAI_MA"}` $\rightarrow$ Bị chặn `403 INVALID_INVITE_CODE`.
   - **Case dương:** Gửi đúng `{"invite_code": "CNPM2026"}` $\rightarrow$ Tạo yêu cầu `Pending` và bắn thông báo tới Trưởng/Phó nhóm.
2. **Kiểm chứng phòng `Full` ẩn tìm kiếm nhưng mở được bằng link trực tiếp vào Waitlist (`OPEN-02`, `OPEN-03`, `AC-05`):**
   - Khi phòng chạm sĩ số tối đa (`status = "Full"`):
     - Gọi `GET /api/study-groups` $\rightarrow$ Phòng `Full` tự động biến mất khỏi danh sách tìm kiếm chung.
     - `student3.demo@student.hcmus.edu.vn` mở trực tiếp `GET /api/study-groups/{group_id}` (link trực tiếp) $\rightarrow$ Vẫn xem được thông tin phòng (`status: "Full"`, `availableSlots: 0`, `waitlistCount: 0`).
     - `student3` gọi `POST /api/study-groups/{group_id}/waitlist` kèm mã mời $\rightarrow$ Thành công ở `status: "Waitlisted"`, `waitlistPosition: 1` (giới hạn cứng tối đa 5 người; người thứ 6 nhận `409 WAITLIST_FULL`).
   - **Kiểm chứng trần 10 nhóm (`AC-03`):** Với sinh viên đã tham gia đủ 10 nhóm, mọi thao tác Tạo phòng, Xin vào phòng hoặc Đăng ký Waitlist đều bị chặn ngay lập tức với `409 MAX_GROUPS_REACHED`.
3. **Nhận lời mời giữ chỗ 24h (`FR-JOIN-09`):**
   - Ngay khi có 1 thành viên rời phòng (ở Vai trò 2), `student3` mở **`[UI Web]`** bấm biểu tượng **Chuông thông báo (`NotificationDropdown`)** $\rightarrow$ Thấy thông báo *"Có chỗ trống trong phòng học bạn đang chờ — Bạn có 24 giờ để xác nhận tham gia"*.
   - `student3` gọi `POST /api/study-groups/{group_id}/waitlist/accept` $\rightarrow$ Trở thành thành viên chính thức!

#### Cảnh 1.4 — Chat Thời gian thực, Tín hiệu Hệ thống & Đánh giá Đóng góp 50/50 Ẩn danh (`[Live API / Postman]`)
1. **Gửi đánh giá thành viên cùng nhóm (`FR-RATE-02..04`):**
   - `student3` gọi `POST /api/study-groups/{group_id}/reviews` chấm điểm cho `student2`:
     ```json
     {
       "reviewee_id": "<uuid_student2>",
       "score": 5,
       "criteria_detail": { "enthusiasm": 5, "knowledge_sharing": 5 },
       "comment": "Hỗ trợ giải đề rất nhiệt tình và đúng giờ."
     }
     ```
   - **Case âm chống thao túng (`FR-RATE-04`):**
     - Tự chấm chính mình $\rightarrow$ `400 SELF_REVIEW_FORBIDDEN`.
     - Chấm tổng `5` nhưng tiêu chí chi tiết trung bình `2` $\rightarrow$ `400 INCONSISTENT_REVIEW_SCORE`.
     - Chấm lại lần 2 trong vòng 7 ngày $\rightarrow$ `429 REVIEW_COOLDOWN_ACTIVE`.
2. **Xem điểm đóng góp cá nhân & kiểm chứng ẩn danh người chấm (`OPEN-06`, `OPEN-07`):**
   - `student2` gọi `GET /api/study-groups/{group_id}/contributions/me` $\rightarrow$ Nhận đúng điểm `systemScore` (50%) + `peerScore` (50%) = `finalScore` kèm nhãn đóng góp (*Tích cực / Đóng góp tốt*).
   - **Điểm nhấn bảo mật:** JSON trả về hoàn toàn **không có `reviewerId`**, và khi mới có 1 người chấm (`reviewCount < 2`), hệ thống tự động ẩn cả nội dung `comment` (`feedbackHiddenForAnonymity: true`) để người nhận không đoán được ai vừa chấm mình!
   - Nếu `student3` (thành viên thường) cố tình gọi `GET /api/study-groups/{group_id}/contributions` (tổng quan cả nhóm) $\rightarrow$ Bị chặn `403 GROUP_ROLE_FORBIDDEN`.

---

### VAI TRÒ 2: TRƯỞNG NHÓM (`LEADER`) — Cấu hình Duyệt Tự động Có điều kiện, Bổ nhiệm Phó nhóm & Kế nhiệm Khi Rời phòng

**Mục tiêu nghiệm thu:** `AC-06`, `AC-07`, `BR-09`, `BR-10`, `OPEN-04`, `OPEN-05`.

#### Cảnh 2.1 — Bật/Tắt Chế độ Duyệt & Tự động Duyệt Có Điều kiện (`[Live API / Postman]`)
1. Đăng nhập `student1.demo@student.hcmus.edu.vn` (Trưởng nhóm của phòng).
2. **Khi chế độ duyệt đang Bật (`requireApproval = true`):**
   - Gọi `GET /api/study-groups/{group_id}/join-requests` $\rightarrow$ Xem danh sách ứng viên `Pending`.
   - Gọi `POST /api/study-groups/{group_id}/join-requests/{request_id}/approve` $\rightarrow$ Duyệt `student2` vào nhóm; hệ thống ghi `AuditLog`, gửi `Notification` cho `student2` và reset `last_activity_at`.
3. **Khi chuyển sang Tắt chế độ duyệt (`OPEN-04`):**
   - Trưởng nhóm gọi `PATCH /api/study-groups/{group_id}` với `{"require_approval": false}`.
   - Một sinh viên đủ điều kiện (`< 10` nhóm, nhập đúng `invite_code`) gọi `POST /api/study-groups/{group_id}/join` $\rightarrow$ Hệ thống **tự động duyệt ngay lập tức** (`joinOutcome: "JOINED_IMMEDIATELY"`), không cần chờ duyệt tay nhưng vẫn chặn tuyệt đối nếu sai mã mời hoặc vượt 10 nhóm!

#### Cảnh 2.2 — Bổ nhiệm Phó nhóm, Xem Tổng quan Đóng góp Nhóm & Rời Nhóm Kế nhiệm (`[Live API / Postman]`)
1. **Bổ nhiệm Phó nhóm (`FR-MEMBER-01`):**
   - Trưởng nhóm `student1` gọi `PATCH /api/study-groups/{group_id}/members/{student2_id}/role` với `{"groupRole": "ViceLeader"}`.
   - Trên **`[UI Web]`** của `student2`, bấm Chuông thông báo $\rightarrow$ Nhận thông báo *"Bạn được bổ nhiệm làm Phó nhóm"*.
2. **Xem bảng tổng quan đóng góp 50/50 của cả nhóm (`FR-RATE-05`, `OPEN-07`):**
   - Trưởng nhóm gọi `GET /api/study-groups/{group_id}/contributions` $\rightarrow$ Xem được bảng xếp hạng `finalScore`, `systemScore`, `peerScore` của toàn bộ thành viên trong phòng (vẫn không lộ danh tính từng cặp chấm điểm).
3. **Trưởng nhóm rời phòng — Tự động kế nhiệm & Thu hồi quyền tức thì (`BR-10`, `OPEN-05`, `AC-07`):**
   - `student1` gọi `POST /api/study-groups/{group_id}/leave` (bỏ trống `successorId` để kiểm chứng kế nhiệm tự động).
   - **Kết quả chuỗi 4 tác động đồng thời trong 1 transaction:**
     1. Hệ thống tự động chọn Phó nhóm `student2` lên làm **Trưởng nhóm mới (`Leader`)** (`successionReason: "vice_leader"`). *(Nếu không có Phó nhóm sẽ tự chọn thành viên có `joined_at` sớm nhất; nếu là thành viên cuối cùng rời phòng thì phòng tự chuyển sang `Archived`)*.
     2. Nếu `student1` đang mở kết nối Socket.IO trong phòng chat, server lập tức bắn sự kiện `room_access_revoked` và đá socket khỏi room.
     3. Ngay giây tiếp theo, `student1` thử gọi lại `GET /api/study-groups/{group_id}/members` hoặc `GET .../contributions/me` $\rightarrow$ **Bị chặn hoàn toàn `403 NOT_GROUP_MEMBER`** (`OPEN-05`).
     4. Chỗ trống vừa mở tự động kích hoạt lời mời giữ chỗ 24h cho người đứng đầu `Waitlist`!

---

### VAI TRÒ 3: PHÓ NHÓM (`DEPUTY` / `ViceLeader`) — Đồng Duyệt Thành viên & Ứng viên Kế nhiệm Ưu tiên Số 1

**Mục tiêu nghiệm thu:** `AC-06`, `AC-07`, `FR-MEMBER-01..03`, `FR-JOIN-06`.

#### Cảnh 3.1 — Quyền Duyệt Thành viên & Ranh giới Quyền hạn với Trưởng nhóm (`[Live API / Postman]`)
1. Khi `student2` đang giữ chức `ViceLeader` (trước khi `student1` rời nhóm):
   - **Quyền được phép (`AC-06`):** `student2` gọi `GET /api/study-groups/{group_id}/join-requests` và `POST .../approve` hoặc `.../reject` $\rightarrow$ **Thành công `200 OK`** (hỗ trợ Trưởng nhóm xét duyệt yêu cầu vào phòng).
   - **Chốt chặn quyền tối thiểu (`Least Privilege` — `NFR-SEC-02`):**
     - `student2` thử gọi `PATCH /api/study-groups/{group_id}` (đổi cài đặt phòng) $\rightarrow$ **Bị chặn `403 GROUP_ROLE_FORBIDDEN`**.
     - `student2` thử bổ nhiệm Phó nhóm khác hoặc chuyển quyền Trưởng nhóm $\rightarrow$ **Bị chặn `403 GROUP_ROLE_FORBIDDEN`**.
     - `student2` thử xem bảng tổng quan điểm 50/50 cả nhóm (`GET .../contributions`) $\rightarrow$ **Bị chặn `403 GROUP_ROLE_FORBIDDEN`** (chỉ Trưởng nhóm & Admin được xem theo `OPEN-07`).
2. **Nhận Kế nhiệm Tự động (`AC-07`):**
   - Sau khi Trưởng nhóm `student1` rời phòng ở Cảnh 2.2, `student2` mở **`[UI Web]`** kiểm tra Chuông thông báo $\rightarrow$ Thấy thông báo *"Bạn đã kế nhiệm chức Trưởng nhóm"*, và từ thời điểm này gọi được toàn bộ API của `Leader`!

---

### VAI TRÒ 4: NGƯỜI KIỂM DUYỆT (`MODERATOR`) — Hàng đợi Theo Phạm vi Khoa/Chuyên mục & Chuyển cấp (`Escalated`)

**Mục tiêu nghiệm thu:** `AC-11`, `OPEN-09`, `FR-REPORT-01..06`, `FR-CHAT-05`, `FR-RATE-06`.

#### Cảnh 4.1 — Người dùng Gửi Báo cáo Vi phạm / Khiếu nại Đánh giá (`[Live API / Postman]`)
1. `student2` (trong phòng Khoa `CNTT`) gọi `POST /api/reports` gửi báo cáo vi phạm (ví dụ báo cáo 1 `User` quấy rối/spam nghiêm trọng hoặc khiếu nại 1 `Review` chấm điểm trả đũa 1 sao):
   ```json
   {
     "target_type": "Group",
     "target_id": "<uuid_phong_cntt>",
     "reason": "Harassment / Vi phạm nội quy học thuật",
     "description": "Phòng có hành vi chia sẻ tài liệu gian lận thi cử nghiêm trọng, đề nghị khóa phòng."
   }
   ```
   - Hệ thống tự động truy vết đối tượng và gắn cứng `departmentId = <UUID Khoa CNTT>`, đưa vào hàng đợi ở trạng thái `New`.
2. Tạo thêm 1 báo cáo thứ hai thuộc phòng của Khoa **Toán - Tin học (`TOAN`)** để kiểm chứng phân tách phạm vi.

#### Cảnh 4.2 — Kiểm chứng Giới hạn Phạm vi Hàng đợi & Chuyển cấp Kiểm duyệt (`[Live API / Postman]`)
1. Đăng nhập tài khoản **Người kiểm duyệt Khoa CNTT** (`moderator.cntt.demo@hcmus.edu.vn`):
   - Gọi `GET /api/moderation/reports` $\rightarrow$ **Chỉ nhìn thấy các báo cáo gắn tag Khoa `CNTT`**.
   - **Case âm vượt phạm vi (`AC-11`):** Cố tình truyền `?departmentId=<UUID_Khoa_Toan>` hoặc mở trực tiếp `GET /api/moderation/reports/{id_bao_cao_khoa_toan}` $\rightarrow$ **Bị chặn `403 DEPARTMENT_SCOPE_FORBIDDEN`**.
   - **Case âm chống xung đột lợi ích:** Nếu Moderator cố tình `claim` báo cáo do chính mình gửi hoặc báo cáo nhắm vào mình $\rightarrow$ **Bị chặn `403 CONFLICT_OF_INTEREST`**.
2. **Tiếp nhận (`Claim`) & Xem Bằng chứng Gốc (`FR-REPORT-04`):**
   - Gọi `POST /api/moderation/reports/{report_id}/claim` $\rightarrow$ Trạng thái chuyển `New` $\rightarrow$ `In Review`, gán `assignedTo` cho Moderator (chặn các Moderator ngang cấp khác ghi đè `403 REPORT_ASSIGNED_TO_OTHER`).
   - Gọi `GET /api/moderation/reports/{report_id}` $\rightarrow$ Xem `evidenceSnapshot` (nếu là khiếu nại `Review`, Moderator thấy đầy đủ `reviewerId` gốc để đối chiếu log `AuditLog` dù sinh viên bị ẩn danh).
3. **Chuyển cấp (`Escalate`) khi vượt thẩm quyền (`OPEN-09`, `AC-11`):**
   - Vì Moderator không có quyền khóa phòng hay khóa tài khoản sinh viên, Moderator gọi `POST /api/moderation/reports/{report_id}/escalate`:
     ```json
     {
       "escalate_to": "DepartmentAdmin",
       "note": "Xác nhận có dấu hiệu vi phạm quy chế học thuật cấp Khoa, đề nghị Admin Khoa CNTT xem xét xử lý phòng."
     }
     ```
   - **Kết quả:** Trạng thái báo cáo chuyển sang `Escalated`, ghi lịch sử `moderation_actions` + `audit_logs`, và gửi `Notification` trực tiếp cho toàn bộ `DepartmentAdmin` của Khoa `CNTT`! *(Từ lúc này Moderator không còn quyền tự đóng báo cáo `Escalated` nữa)*.

---

### VAI TRÒ 5: ADMIN KHOA (`FACULTY_ADMIN` / `DepartmentAdmin`) — Duyệt Phòng Thuộc Khoa, Chặn Trái Khoa `403` & Xử lý Báo cáo Cấp Khoa

**Mục tiêu nghiệm thu:** `AC-04`, `AC-10`, `OPEN-08`, `FR-GROUP-04`, `FR-ADMIN-02`.

#### Cảnh 5.1 — Phê duyệt & Từ chối Phòng học Trong Khoa trên Giao diện Web (`[UI Web]`)
1. Trên **Cửa sổ 2 (Incognito)**, mở `http://localhost:5173/login`, đăng nhập `deptadmin.cntt.demo@hcmus.edu.vn`.
   - Quan sát thanh Sidebar bên trái: Hệ thống hiển thị badge **`DepartmentAdmin`**, hiện mục **Quản trị → Duyệt phòng** (`/admin/rooms/approval`) và **ẩn mục Quản lý tài khoản** (vì mục đó chỉ dành cho `SchoolAdmin`).
2. Vào trang **Duyệt phòng học (`/admin/rooms/approval`)**:
   - Danh sách chỉ tải lên các phòng `Pending Approval` thuộc đúng **Khoa Công nghệ Thông tin** (`AC-10`).
   - **Thử Từ chối không nhập lý do (`FR-GROUP-04`):** Bấm **Từ chối** trên 1 phòng nháp $\rightarrow$ Nút *Xác nhận từ chối* bị vô hiệu hóa cho tới khi nhập lý do rõ ràng; khi nhập lý do và xác nhận, phòng chuyển sang `Rejected` và gửi thông báo kèm lý do cho sinh viên tạo phòng.
   - **Thực hiện Phê duyệt (`AC-04`):** Bấm **Duyệt** trên phòng học của `student1` (tạo ở Cảnh 1.2) $\rightarrow$ Nhập ghi chú $\rightarrow$ **Xác nhận duyệt**. Phòng lập tức chuyển sang `Active`, gán `student1` làm `Leader` và gửi thông báo về Chuông thông báo của `student1`!

#### Cảnh 5.2 — Kiểm chứng Chặn Thao tác Trái Khoa (`403 Forbidden` — `AC-10`) & Chuyển cấp Báo cáo lên Admin Trường (`[Live API / Postman]`)
1. **Chứng minh Backend chặn tuyệt đối truy cập trái khoa (`NFR-SEC-02`, `AC-10`):**
   - Dùng JWT của `deptadmin.cntt.demo@hcmus.edu.vn` gọi `GET /api/admin/study-groups?department_id=<UUID_Khoa_Toan>` hoặc gọi `POST /api/admin/study-groups/{id_phong_khoa_toan}/approve`.
   - **Kết quả:** Server trả ngay **`403 DEPARTMENT_SCOPE_FORBIDDEN`** (*"Bạn không có quyền thao tác ngoài phạm vi khoa được phân công"*).
2. **Xử lý / Chuyển cấp tiếp Báo cáo `Escalated` từ Moderator (`FR-REPORT-05`):**
   - Admin khoa CNTT mở Chuông thông báo trên **`[UI Web]`** thấy báo cáo vừa được Moderator chuyển lên ở Cảnh 4.2.
   - Gọi `GET /api/moderation/reports/{report_id}` để kiểm tra bằng chứng.
   - Nếu vụ việc cần biện pháp mạnh cấp trường (như **khóa tài khoản sinh viên vi phạm**), Admin khoa gọi `POST /api/moderation/reports/{report_id}/escalate` chuyển tiếp lên tầng cao nhất:
     ```json
     {
       "escalate_to": "SchoolAdmin",
       "note": "Đề nghị Admin trường khóa tạm thời tài khoản người vi phạm để ngăn tái diễn ở các khoa khác."
     }
     ```

---

### VAI TRÒ 6: ADMIN TRƯỜNG (`SUPER_ADMIN` / `SchoolAdmin`) — Phân công Phạm vi, Khóa/Mở khóa Tài khoản, Xử lý Tối cao & Kích hoạt Cron 24h

**Mục tiêu nghiệm thu:** `AC-02`, `AC-05`, `FR-AUTH-06`, `FR-ADMIN-01..06`, `NFR-AUD-01`.

#### Cảnh 6.1 — Quản lý Tài khoản & Phân công Phạm vi Quản trị trên Giao diện Web (`[UI Web]`)
1. Trên **Cửa sổ 2**, đăng xuất Admin khoa và đăng nhập `schooladmin.demo@hcmus.edu.vn`.
   - Sidebar xuất hiện đầy đủ cả 2 mục quản trị: **Duyệt phòng** (thấy phòng của **tất cả các Khoa** trên toàn trường) và **Quản lý tài khoản** (`/admin/accounts`).
2. Mở trang **Quản lý tài khoản → Tab `Phân công phạm vi` (`FR-ADMIN-01`):**
   - Tìm chọn một tài khoản đang `Active`, chọn vai trò `Admin khoa` mà không tick khoa nào $\rightarrow$ Hệ thống chặn lỗi *"Admin khoa bắt buộc phải chọn ít nhất một khoa phụ trách"* (`OPEN-08`).
   - Chọn Khoa phụ trách (hoặc chọn vai trò `Người kiểm duyệt` + chuyên mục `Academic` / `Harassment`) và bấm **Phân công / Cập nhật phạm vi** $\rightarrow$ Cập nhật thành công kèm ghi `AuditLog` & gửi thông báo.
3. Chuyển sang **Tab `Tài khoản` — Khóa & Mở khóa tài khoản vi phạm (`FR-AUTH-06`, `AC-02`):**
   - Tìm tài khoản vi phạm, bấm **Khóa tạm thời** (`Temporarily Suspended`).
   - Hộp thoại bắt buộc nhập **Lý do khóa** (lưu vào `AuditLog`). Sau khi xác nhận:
     - Tài khoản chuyển sang badge cam **Khóa tạm thời** (lưu ý: các tài khoản `Admin trường` và tài khoản đang `Chờ xác thực OTP` đều được hệ thống bảo vệ không cho khóa nhầm).
     - Ngay lập tức, mọi JWT đang đăng nhập của tài khoản bị khóa nếu gọi bất kỳ API nào đều bị `middlewares/rbac.py` chặn **`403 ACCOUNT_NOT_ACTIVE`**, và nếu đăng nhập lại trên `/login` sẽ hiện màn hình đỏ **"Tài khoản bị khóa tạm thời"** (`AC-02`)!
   - Bấm **Mở khóa** để khôi phục tài khoản về `Đang hoạt động` (`Active`).

#### Cảnh 6.2 — Kết luận Báo cáo Chuyển cấp & Kích hoạt Cron Quét Waitlist 24h (`[Live API / Postman]`)
1. **Kết luận Báo cáo `Escalated` kèm Tự động Ẩn Nội dung Vi phạm (`FR-REPORT-04,06`):**
   - Dùng JWT của `SchoolAdmin` gọi `POST /api/moderation/reports/{report_id}/resolve`:
     ```json
     {
       "resolution_note": "Đã xác minh vi phạm, gỡ nội dung vi phạm và cảnh cáo tài khoản.",
       "hide_target_content": true
     }
     ```
   - **Kết quả:** Báo cáo đóng ở trạng thái `Resolved`, gửi thông báo kết quả về cho người báo cáo; nếu đối tượng bị báo cáo là `Message` / `File` sẽ tự động bị soft-delete + xóa khỏi RAM Socket.IO; nếu đối tượng là `Review` chấm điểm trả đũa sẽ tự động bị gỡ và **tính lại điểm đóng góp 50/50 ngay lập tức**!
2. **Kích hoạt Cron Job Quét Hết hạn Giữ chỗ Waitlist 24h (`OPEN-02`, `AC-05`):**
   - Để demo trực tiếp trước hội đồng mà không phải chờ 24 tiếng thực tế, cập nhật `offer_expires_at = NOW() - INTERVAL '1 minute'` cho 1 bản ghi đang giữ chỗ trong DB (hoặc dùng dữ liệu hết hạn sẵn), sau đó `SchoolAdmin` gọi:
     `POST /api/internal/cron/expire-waitlist-invites`
   - **Kết quả trả về:** `{"expiredCount": 1, "newlyInvitedCount": 1, "reopenedGroupsCount": 0}` — bản ghi quá hạn chuyển sang `Expired`, người thứ 2 trong `Waitlist` tự động nhận thông báo giữ chỗ 24h tiếp theo (hoặc nếu hàng đợi trống thì phòng tự động mở lại trạng thái `Active` trên trang tìm kiếm)!

---

## 4. Phụ lục Kịch bản Mở rộng (Dùng khi Merge đủ UI Sprint 3–4 trước Bảo vệ Cuối kỳ)

Khi các Squad hoàn tất ghép nối các hạng mục `GAP-08..16` vào `develop`, người thuyết trình nối thêm 3 phân cảnh ngắn (3–4 phút) ngay trong không gian phòng học `/rooms/:groupId`:

1. **Phân cảnh Tài liệu & Chat Xóa mềm (`AC-08` — Vai trò Sinh viên):**
   - Thành viên A đăng 1 tin nhắn chat $\rightarrow$ thu hồi thành công trong vòng **15 phút** (*"Tin nhắn đã được thu hồi"*); thử thu hồi tin nhắn cũ quá 15 phút $\rightarrow$ bị chặn `403`.
   - Thành viên A tải lên tệp `De_Cuong_On_Tap.pdf` $\rightarrow$ Thành viên B mở **Xem trước (`Preview`)** trực tiếp trên trình duyệt nhưng nút **Tải gốc** yêu cầu bấm **Gửi yêu cầu tải**.
   - Khi chưa duyệt tải cho ai và còn trong **24 giờ**, A xóa mềm được tệp; ngay sau khi A bấm **Chấp thuận (`Approved`)** yêu cầu tải của B, nút xóa tệp của A bị khóa theo đúng `OPEN-01`.
2. **Phân cảnh Lịch rảnh & Video Call Mô phỏng (`FR-TIME`, `AC-12` — Vai trò Thành viên nhóm):**
   - Các thành viên tick chọn các ô rảnh trên bảng tuần $\rightarrow$ Hệ thống highlight xanh đậm khung giờ tối ưu có đông thành viên rảnh chung nhất.
   - Bấm nút **Phòng họp Video Call Demo** $\rightarrow$ Thao tác bật/tắt Mic, Camera, Share Screen, Giơ tay phát biểu, xem danh sách người tham gia và đồng hồ đếm thời lượng mượt mà trên cả **Light Mode & Dark Mode**.
3. **Phân cảnh Lưu trữ 14+7 Ngày & Khôi phục 90 Ngày (`AC-09`, `OPEN-12` — Vai trò Admin trường):**
   - `SchoolAdmin` kích hoạt Cron `POST /api/internal/cron/check-inactive-groups` $\rightarrow$ Phòng 14 ngày không có 1 trong 4 tương tác hợp lệ nhận cảnh báo; phòng đủ 21 ngày tự chuyển sang `Archived` (thành viên bị chặn truy cập).
   - `SchoolAdmin` mở trang Quản trị phòng, lọc trạng thái `Đã lưu trữ (Archived)` và bấm **Khôi phục (`Restore`)** $\rightarrow$ Phòng trở lại trạng thái `Active` nguyên vẹn dữ liệu lịch sử, kèm bản ghi trên trang **Tra cứu `AuditLog`** và số liệu cập nhật trên **Dashboard thống kê**.

---

## 5. Checklist Kiểm tra Nhanh & Phương án Dự phòng (Contingency Plan)

- [ ] **Kiểm tra biến môi trường FE:** Đảm bảo `VITE_USE_MOCK_API=false` và `VITE_API_BASE_URL=http://localhost:8000` để các màn Auth, Notification, Duyệt phòng và Quản lý tài khoản chạy 100% trên PostgreSQL thật.
- [ ] **Dự phòng sự cố SMTP gửi mail OTP chậm khi bảo vệ:**
  - Dùng tài khoản mới để demo lỗi chặn sai domain (`@gmail.com`) và màn đếm ngược `/verify-otp`; nếu mạng hội trường chặn cổng SMTP hoặc mail trường đến trễ quá 30 giây, chuyển ngay sang 8 tài khoản `@hcmus.edu.vn` / `@student.hcmus.edu.vn` đã kích hoạt sẵn bằng `scripts.seed_demo_accounts` để không làm đứt mạch thuyết trình.
- [ ] **Dự phòng Token hết hạn giữa buổi Demo:**
  - Đặt `JWT_EXPIRE_MINUTES=180` trong `backend/.env` trước buổi bảo vệ để token của cả 3 cửa sổ không bị hết hạn giữa chừng.
- [ ] **Reset dữ liệu sạch trước lượt chạy chính thức:**
  - Chạy lại `python -m scripts.seed_demo_accounts --password "<MatKhauDemo>"` để đảm bảo cả 8 tài khoản luôn ở trạng thái `Active` và đúng phân quyền Khoa `CNTT` / `TOAN`.
