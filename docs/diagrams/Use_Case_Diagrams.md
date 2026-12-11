# SƠ ĐỒ USE CASE — UNIVERSITY LEARNING COMMUNITY (STUDYCONNECT)
**Phiên bản:** SRS v0.3 | **Mã Task:** `T-01` | **Phụ trách:** `TV-01` (BA / PM – Squad 1)

Tài liệu này mô hình hóa đầy đủ các Tác nhân (Actors) và các Ca sử dụng (Use Cases) của hệ thống **StudyConnect** theo đúng đặc tả [SRS v0.3](../SRS_v0.3_StudyConnect.md) (đã chốt toàn bộ 12 mục `OPEN-01` → `OPEN-12`).

---

## 1. Danh mục Tác nhân (Actors)

| Tác nhân | Vai trò & Mối quan hệ kế thừa |
| :--- | :--- |
| **Khách (`Guest`)** | Người dùng chưa đăng nhập; thực hiện đăng ký bằng email thuộc domain trường và xác thực OTP. |
| **Sinh viên (`Student`)** | Người dùng đã xác thực OTP (`Active`); tìm/tạo phòng, xin vào phòng hoặc Waitlist, tương tác trong phòng học (chat, tài liệu, lịch rảnh, đánh giá 50/50, video call demo) và gửi báo cáo vi phạm. |
| **Phó nhóm (`Deputy Leader`)** | Kế thừa quyền **Sinh viên** trong phạm vi phòng; có thêm quyền duyệt/từ chối yêu cầu tham gia khi chế độ duyệt bật. |
| **Trưởng nhóm (`Group Leader`)** | Kế thừa quyền **Phó nhóm** trong phạm vi phòng; cấu hình phòng, bật/tắt chế độ duyệt, bổ nhiệm/bãi nhiệm Phó nhóm, chuyển giao Trưởng nhóm và xem tổng quan đóng góp nhóm. |
| **Người kiểm duyệt (`Moderator`)** | Xử lý báo cáo vi phạm theo hàng đợi chung / batch được phân công (gắn tag Khoa & loại báo cáo) và chuyển cấp (`Escalated`) khi vượt thẩm quyền. |
| **Admin khoa (`Faculty Admin`)** | Quản lý trong phạm vi Khoa được phân công: **phê duyệt/từ chối phòng thuộc Khoa**, quản lý phòng cấp khoa, xử lý báo cáo chuyển cấp thuộc Khoa và xem thống kê Khoa. |
| **Admin trường (`University Admin`)** | Toàn quyền quản trị hệ thống: quản lý tài khoản & phân công Admin khoa/Moderator, tạo/duyệt/khóa/giải tán/**khôi phục phòng lưu trữ (trong 90 ngày)**, cấu hình hệ thống, xem Dashboard toàn trường & `AuditLog`. |
| **Hệ thống định thời (`System Scheduler / Cron`)** | Tác nhân tự động xử lý hết hạn giữ chỗ Waitlist sau **24 giờ**, gửi cảnh báo không tương tác sau **14 ngày** và tự động lưu trữ phòng (`Archived`) sau **+7 ngày**. |

---

## 2. Sơ đồ Use Case Tổng quan Hệ thống (System Overview)

```mermaid
flowchart LR
    Guest["Khách (Guest)"]
    Student["Sinh viên (Student)"]
    Deputy["Phó nhóm (Deputy)"]
    Leader["Trưởng nhóm (Leader)"]
    Mod["Người kiểm duyệt (Moderator)"]
    FacAdmin["Admin khoa (Faculty Admin)"]
    UniAdmin["Admin trường (University Admin)"]
    Cron["Hệ thống Cron / Scheduler"]

    subgraph ULC["Hệ thống StudyConnect (SRS v0.3)"]
        M1["Nhóm 1: Xác thực OTP & Hồ sơ cá nhân"]
        M2["Nhóm 2: Tạo, Tìm kiếm, Tham gia phòng & Waitlist"]
        M3["Nhóm 3: Quản trị thành viên & Kế nhiệm nhóm"]
        M4["Nhóm 4: Chat (15p), Tài liệu (Preview/Tải/24h), Lịch rảnh & Video Call Demo"]
        M5["Nhóm 5: Đánh giá đóng góp (50/50) & Báo cáo vi phạm"]
        M6["Nhóm 6: Kiểm duyệt chuyển cấp, Duyệt phòng, Khôi phục 90 ngày & Thống kê"]
    end

    Leader -.->|"Kế thừa quyền"| Deputy
    Deputy -.->|"Kế thừa quyền"| Student

    Guest --> M1
    Student --> M1
    Student --> M2
    Student --> M4
    Student --> M5

    Deputy --> M3
    Leader --> M3

    Mod --> M6
    FacAdmin --> M6
    UniAdmin --> M6
    Cron --> M2
    Cron --> M6
```

---

## 3. Sơ đồ Use Case Chi tiết theo từng Phân hệ

### 3.1. Phân hệ 1: Xác thực OTP, Tài khoản & Hồ sơ (`FR-AUTH`, `FR-PROFILE`)

```mermaid
flowchart LR
    Guest["Khách (Guest)"]
    Student["Sinh viên"]
    UniAdmin["Admin trường"]
    MailSvc["Dịch vụ Email OTP"]

    subgraph AuthModule["Phân hệ Xác thực & Hồ sơ"]
        UC_A1["UC-01: Đăng ký bằng Email trường & Tự nhập MSSV/Khoa"]
        UC_A2["UC-02: Nhận & Xác thực mã OTP"]
        UC_A3["UC-03: Đăng nhập / Đăng xuất"]
        UC_A4["UC-04: Xem & Cập nhật hồ sơ, cài đặt quyền riêng tư"]
        UC_A5["UC-05: Xem hồ sơ tóm tắt của thành viên khác"]
        UC_A6["UC-06: Khóa / Mở khóa tài khoản người dùng"]
        UC_A7["UC-07: Tạo & Phân công phạm vi Admin khoa / Moderator"]
        UC_LOG1["Ghi nhận AuditLog"]
    end

    Guest --> UC_A1
    UC_A1 -.->|"include"| UC_A2
    UC_A2 --> MailSvc

    Student --> UC_A3
    Student --> UC_A4
    Student --> UC_A5

    UniAdmin --> UC_A3
    UniAdmin --> UC_A6
    UniAdmin --> UC_A7
    UC_A6 -.->|"include"| UC_LOG1
    UC_A7 -.->|"include"| UC_LOG1
```

---

### 3.2. Phân hệ 2: Tạo phòng, Duyệt phòng, Tham gia, Waitlist & Kế nhiệm (`FR-GROUP`, `FR-JOIN`, `FR-MEMBER`)

```mermaid
flowchart LR
    Student["Sinh viên"]
    Deputy["Phó nhóm"]
    Leader["Trưởng nhóm"]
    FacAdmin["Admin khoa"]
    UniAdmin["Admin trường"]
    Cron["Cron Scheduler"]

    subgraph GroupModule["Phân hệ Phòng học, Waitlist & Thành viên"]
        UC_G1["UC-08: Gửi yêu cầu tạo phòng + Xác nhận cam kết"]
        UC_G2["UC-09: Phê duyệt / Từ chối phòng (kèm lý do)"]
        UC_G3["UC-10: Tạo phòng trực tiếp (Active)"]
        UC_G4["UC-11: Tìm kiếm & Lọc phòng Active"]
        UC_G5["UC-12: Gửi yêu cầu tham gia phòng (kiểm tra < 10 nhóm)"]
        UC_G6["UC-13: Mở link trực tiếp phòng Full & Đăng ký Waitlist (max 5)"]
        UC_G7["UC-14: Xác nhận lời mời giữ chỗ Waitlist trong 24h"]
        UC_G8["UC-15: Quét hết hạn giữ chỗ 24h & Mời người kế tiếp"]
        UC_G9["UC-16: Bật/Tắt chế độ duyệt & Cập nhật thông tin phòng"]
        UC_G10["UC-17: Duyệt / Từ chối yêu cầu xin vào nhóm"]
        UC_G11["UC-18: Bổ nhiệm Phó nhóm / Chuyển quyền Trưởng nhóm"]
        UC_G12["UC-19: Rời nhóm (thu hồi quyền tức thì & Kế nhiệm BR-10)"]
    end

    Student --> UC_G1
    Student --> UC_G4
    Student --> UC_G5
    Student --> UC_G6
    Student --> UC_G7
    Student --> UC_G12

    FacAdmin -->|"Phòng thuộc Khoa quản lý"| UC_G2
    UniAdmin -->|"Toàn trường"| UC_G2
    UniAdmin --> UC_G3

    Deputy --> UC_G10
    Leader --> UC_G9
    Leader --> UC_G10
    Leader --> UC_G11
    Leader --> UC_G12

    Cron --> UC_G8
```

---

### 3.3. Phân hệ 3: Không gian Tương tác Nhóm & Đánh giá 50/50 (`FR-CHAT`, `FR-FILE`, `FR-TIME`, `FR-RATE`, `FR-CALL`)

```mermaid
flowchart LR
    Member["Thành viên trong nhóm (Sinh viên / Phó / Trưởng nhóm)"]
    FileOwner["Chủ sở hữu tài liệu"]
    Leader["Trưởng nhóm"]

    subgraph WorkspaceModule["Phân hệ Học tập & Tương tác trong Phòng"]
        UC_W1["UC-20: Gửi/Nhận tin nhắn Chat & Xóa mềm trong 15 phút"]
        UC_W2["UC-21: Tải tài liệu lên & Xóa mềm trong 24h (khi chưa cấp tải)"]
        UC_W3["UC-22: Xem trước tài liệu bảo mật (Secure Preview)"]
        UC_W4["UC-23: Gửi yêu cầu xin tải tài liệu gốc"]
        UC_W5["UC-24: Chấp thuận / Từ chối yêu cầu tải tài liệu"]
        UC_W6["UC-25: Chọn/Cập nhật khung giờ rảnh & Xem giờ rảnh chung"]
        UC_W7["UC-26: Đánh giá đóng góp thành viên (ẩn danh người chấm)"]
        UC_W8["UC-27: Xem điểm & nhãn đóng góp cá nhân (50% Hệ thống + 50% Peer)"]
        UC_W9["UC-28: Xem tổng quan mức đóng góp cả nhóm"]
        UC_W10["UC-29: Tham gia phòng Video Call mô phỏng (Cam/Mic/Share/Raise Hand)"]
        UC_RST["Cập nhật mốc tương tác hợp lệ (Reset bộ đếm 14 ngày)"]
    end

    Member --> UC_W1
    Member --> UC_W2
    Member --> UC_W3
    Member --> UC_W4
    Member --> UC_W6
    Member --> UC_W7
    Member --> UC_W8
    Member --> UC_W10

    FileOwner --> UC_W5
    Leader --> UC_W9

    UC_W1 -.->|"include"| UC_RST
    UC_W2 -.->|"include"| UC_RST
    UC_W6 -.->|"include"| UC_RST
```

---

### 3.4. Phân hệ 4: Kiểm duyệt Chuyển cấp, Vòng đời Phòng & Thống kê (`FR-REPORT`, `FR-ADMIN`, `FR-LIFE`)

```mermaid
flowchart LR
    Student["Sinh viên"]
    Mod["Người kiểm duyệt"]
    FacAdmin["Admin khoa"]
    UniAdmin["Admin trường"]
    Cron["Cron Scheduler"]

    subgraph AdminModule["Phân hệ Kiểm duyệt, Vòng đời Phòng & Quản trị"]
        UC_M1["UC-30: Gửi báo cáo vi phạm (Thành viên / Chat / File / Phòng / Điểm)"]
        UC_M2["UC-31: Xử lý hàng đợi báo cáo theo Tag Khoa & Loại"]
        UC_M3["UC-32: Chuyển cấp báo cáo (Escalated) lên Admin khoa / Admin trường"]
        UC_M4["UC-33: Khóa / Giải tán / Lưu trữ phòng học (kèm lý do)"]
        UC_M5["UC-34: Cảnh báo 14 ngày & Tự động lưu trữ phòng sau +7 ngày"]
        UC_M6["UC-35: Xem dữ liệu phòng Archived & Khôi phục phòng (trong 90 ngày)"]
        UC_M7["UC-36: Xem Dashboard thống kê (Theo Khoa / Toàn trường)"]
        UC_M8["UC-37: Tra cứu Nhật ký hệ thống (AuditLog)"]
    end

    Student --> UC_M1

    Mod --> UC_M2
    UC_M2 -.->|"extend (vượt thẩm quyền)"| UC_M3

    FacAdmin -->|"Phạm vi Khoa"| UC_M2
    FacAdmin -->|"Chuyển tiếp lên Trường"| UC_M3
    FacAdmin -->|"Phạm vi Khoa"| UC_M4
    FacAdmin -->|"Phạm vi Khoa"| UC_M7

    UniAdmin --> UC_M2
    UniAdmin --> UC_M4
    UniAdmin --> UC_M6
    UniAdmin --> UC_M7
    UniAdmin --> UC_M8

    Cron --> UC_M5
```

---

## 4. Bảng Đặc tả Tóm tắt Use Case Trọng yếu & Truy vết Yêu cầu

| Mã UC | Tên Use Case | Tác nhân chính | Điều kiện tiên quyết (Pre-conditions) | Kết quả đầu ra (Post-conditions) | Truy vết FR / BR / OPEN |
| :---: | :--- | :--- | :--- | :--- | :--- |
| `UC-01`, `UC-02` | Đăng ký Email trường & Xác thực OTP | Khách | Email thuộc whitelist domain trường. | Tài khoản chuyển từ `Pending Verification` sang `Active`, lưu MSSV & Khoa tự khai báo. | `FR-AUTH-01..03`, `BR-01`, `BR-02`, `OPEN-10` |
| `UC-08` | Tạo phòng học mới | Sinh viên | Tài khoản `Active`, đang tham gia `< 10` nhóm, tích chọn cam kết. | Tạo bản ghi `Group` trạng thái `Pending Approval`, thông báo Admin. | `FR-GROUP-01..03`, `BR-03`, `BR-04` |
| `UC-09` | Phê duyệt / Từ chối phòng | Admin khoa, Admin trường | Phòng đang `Pending Approval` (và thuộc đúng Khoa nếu là Admin khoa). | `Active` (gán người tạo làm Trưởng nhóm) hoặc `Rejected` (lưu lý do) + ghi `AuditLog`. | `FR-GROUP-04`, `BR-04..06`, `OPEN-08` |
| `UC-12` | Tham gia phòng học | Sinh viên | Phòng `Active`, còn chỗ, user `< 10` nhóm, đúng mã nếu phòng `Private`. | Nếu tắt duyệt: vào nhóm ngay (`OPEN-04`). Nếu bật duyệt: tạo `JoinRequest` (`Pending`). | `FR-JOIN-03..07`, `BR-03`, `BR-09`, `OPEN-04` |
| `UC-13..15` | Đăng ký & Giữ chỗ Waitlist 24h | Sinh viên, Cron | Phòng `Full` (mở qua link trực tiếp), user `< 10` nhóm, Waitlist `< 5` người. | Xếp hàng FIFO (max 5); khi có chỗ giữ slot 24h (`Invited`), quá hạn chuyển `Expired` & mời người kế. | `FR-JOIN-08..09`, `BR-07`, `BR-08`, `OPEN-02`, `OPEN-03` |
| `UC-19` | Rời nhóm & Kế nhiệm tự động | Thành viên, Trưởng nhóm | Đang là thành viên `ACTIVE` của phòng. | Thu hồi quyền phòng/chat/file ngay lập tức; nếu là Trưởng nhóm thì chuyển quyền theo `BR-10`. | `FR-MEMBER-03..05`, `BR-10`, `OPEN-05` |
| `UC-20..25` | Chat (15p) & Tài liệu (Preview / Duyệt tải / 24h) | Thành viên, Chủ tệp | Thành viên đang `ACTIVE` trong phòng. | Soft-delete chat ≤ 15p, file ≤ 24h (chưa cấp tải); tải file gốc bắt buộc có `Approved` từ chủ tệp. | `FR-CHAT-01..04`, `FR-FILE-01..07`, `BR-11`, `BR-14`, `OPEN-01` |
| `UC-26..28` | Đánh giá đóng góp 50/50 | Thành viên, Trưởng nhóm | Cùng nhóm hoạt động, thỏa giới hạn tần suất chấm điểm. | Tổng hợp 50% hệ thống + 50% peer; ẩn danh người chấm đối với thành viên thường. | `FR-RATE-01..06`, `BR-15`, `OPEN-06`, `OPEN-07` |
| `UC-30..32` | Báo cáo & Kiểm duyệt chuyển cấp | Sinh viên, Moderator, Admin | Có đối tượng bị báo cáo và mô tả lý do. | Xử lý tại cấp Moderator hoặc `Escalated` lên Admin khoa / Admin trường, lưu `ModerationAction`. | `FR-REPORT-01..06`, `OPEN-09` |
| `UC-34..35` | Lưu trữ tự động (14+7 ngày) & Khôi phục (90 ngày) | Cron, Admin trường | Không có 1 trong 4 tương tác hợp lệ suốt 14+7 ngày. | Cảnh báo ngày 14, chuyển `Archived` ngày 21, lưu ≥ 90 ngày; Admin trường khôi phục được về `Active`. | `FR-LIFE-01..05`, `BR-12`, `BR-13`, `OPEN-11`, `OPEN-12` |
