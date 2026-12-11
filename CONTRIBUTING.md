# QUY CHUẨN LÀM VIỆC GIT & PHÂN NHÁNH (10 THÀNH VIÊN - 5 SQUAD)

Tài liệu này quy định mô hình phân nhánh Git, quy tắc đặt tên commit và quy trình Pull Request cho toàn bộ **10 thành viên** dự án **StudyConnect** nhằm tránh xung đột mã nguồn (merge conflict) trong suốt 4 Sprint.

---

## 1. Kiến trúc Nhánh (Branching Strategy)

Dự án áp dụng mô hình **Gitflow rút gọn kết hợp nhánh Squad & nhánh Task**:

```mermaid
flowchart LR
    main["main (Bản ổn định / Demo cuối mỗi Sprint)"]
    develop["develop (Nhánh tích hợp chung toàn team)"]

    sq1["squad-1/ba-uiux (TV-01, TV-02)"]
    sq2["squad-2/auth-users (TV-03, TV-04)"]
    sq3["squad-3/groups-waitlist (TV-05, TV-06)"]
    sq4["squad-4/workspace-chat (TV-07, TV-08)"]
    sq5["squad-5/moderation-qa (TV-09, TV-10)"]

    t03["feat/T-03-auth-otp (TV-03)"]
    t04["feat/T-04-auth-ui (TV-04)"]

    develop -->|"Merge cuối Sprint (sau khi pass QA)"| main
    sq1 -->|"PR tích hợp"| develop
    sq2 -->|"PR tích hợp"| develop
    sq3 -->|"PR tích hợp"| develop
    sq4 -->|"PR tích hợp"| develop
    sq5 -->|"PR tích hợp"| develop

    t03 -->|"PR nội bộ / trực tiếp"| develop
    t04 -->|"PR nội bộ / trực tiếp"| develop
```

### Danh mục các nhánh được khởi tạo sẵn trên Repo

| Nhánh | Mục đích sử dụng | Quy tắc bảo vệ |
| :--- | :--- | :--- |
| `main` | Nhánh phát hành chính thức dùng để chạy Demo/Bảo vệ cuối mỗi Sprint. | Không push trực tiếp; chỉ merge từ `develop` sau khi QA Lead (`TV-10`) xác nhận pass AC. |
| `develop` | Nhánh tích hợp trung tâm của cả 5 Squad trong Sprint đang chạy. | Không push trực tiếp; mọi code đi qua Pull Request có 1 người phê duyệt theo ma trận bên dưới. |
| `squad-1/ba-uiux` | Nhánh làm việc nhóm của **Squad 1** (`TV-01` Quý, `TV-02` Băng): Tài liệu SRS, API Contract, Design Tokens/UI Kit. | Dành cho thành viên Squad 1. |
| `squad-2/auth-users` | Nhánh làm việc nhóm của **Squad 2** (`TV-03` Nhân, `TV-04` Thiện): Auth OTP, Quản lý tài khoản, Đánh giá 50/50, Báo cáo vi phạm. | Dành cho thành viên Squad 2. |
| `squad-3/groups-waitlist` | Nhánh làm việc nhóm của **Squad 3** (`TV-05` Nghĩa, `TV-06` Trí): ERD Migration, Tạo/Tìm phòng, Waitlist 24h, Tài liệu, Lưu trữ 90 ngày. | Dành cho thành viên Squad 3. |
| `squad-4/workspace-chat` | Nhánh làm việc nhóm của **Squad 4** (`TV-07` Nguyên, `TV-08` Phúc): Hồ sơ, Kế nhiệm nhóm, Chat 15p, Dashboard & AuditLog UI. | Dành cho thành viên Squad 4. |
| `squad-5/moderation-qa` | Nhánh làm việc nhóm của **Squad 5** (`TV-09` Bảo, `TV-10` Lộc): RBAC Middleware, Duyệt phòng, Cron Waitlist, Lịch rảnh, Video Call Demo & QA. | Dành cho thành viên Squad 5. |

---

## 2. Quy tắc đặt tên Nhánh Task cá nhân

Khi bắt đầu mỗi Task (`T-01` → `T-40`), từng thành viên tách nhánh từ `develop` (hoặc nhánh `squad-*` tương ứng) theo cú pháp:

```text
<loại>/<Mã-Task>-<mô-tả-ngắn-kebab-case>
```

Trong đó `<loại>` thuộc một trong các tiền tố:
- `feat/` : Phát triển tính năng Backend hoặc Frontend mới (ví dụ: `feat/T-03-register-email-otp`, `feat/T-05-erd-migration-create-group`)
- `docs/` : Cập nhật tài liệu BA, SRS, API Contract, Test Case (ví dụ: `docs/T-01-srs-v03-diagrams`, `docs/T-11-data-dictionary-swagger`)
- `ui/` : Thiết kế Design System, CSS/Theme Light-Dark (ví dụ: `ui/T-02-design-system-figma`)
- `fix/` : Sửa lỗi bug phát sinh trong quá trình test (ví dụ: `fix/T-40-waitlist-race-condition`)
- `test/` : Viết script kiểm thử, seed data (ví dụ: `test/T-39-seed-data-backup`)

---

## 3. Quy tắc viết Commit Message

Sử dụng chuẩn **Conventional Commits** kèm **Mã Task** để BA/PM dễ dàng truy vết tiến độ trên bảng Excel:

```text
<type>(<Mã-Task>): <mô tả ngắn gọn bằng tiếng Việt hoặc tiếng Anh>
```

**Ví dụ hợp lệ:**
- `docs(T-01): cap nhat SRS v0.3 chot 12 muc OPEN va ve Use Case, Activity Diagram`
- `feat(T-03): code API dang ky whitelist domain truong va xac thuc OTP`
- `feat(T-09): bo sung middleware RBAC kiem tra pham vi Khoa va ghi AuditLog`
- `fix(T-15): chan sinh vien tham gia nhom thu 11 trong transaction`

---

## 4. Ma trận Phê duyệt Pull Request (Peer Review Matrix)

Theo đúng bảng phân công dự án, mỗi Pull Request vào `develop` cần được gán **Người phê duyệt (Reviewer)** đối ứng để kiểm tra chéo chất lượng và tính đồng bộ giữa các Squad:

| Mã TV | Người thực hiện | Vai trò | Squad | Người phê duyệt PR bắt buộc (Reviewer) |
| :---: | :--- | :--- | :---: | :--- |
| `TV-01` | Trần Nguyễn Thanh Quý | BA / PM | Squad 1 | **Ngô Mỹ Khánh Băng** (`TV-02`) |
| `TV-02` | Ngô Mỹ Khánh Băng | UI/UX Designer | Squad 1 | **Lê Trần Hữu Nhân** (`TV-03`) |
| `TV-03` | Lê Trần Hữu Nhân | Backend Dev | Squad 2 | **Tạ Hiếu Nghĩa** (`TV-05`) |
| `TV-04` | Bùi Minh Thiện | Frontend Dev | Squad 2 | **Võ Minh Trí** (`TV-06`) |
| `TV-05` | Tạ Hiếu Nghĩa | Backend Dev | Squad 3 | **Đặng Chấn Nguyên** (`TV-07`) |
| `TV-06` | Võ Minh Trí | Frontend Dev | Squad 3 | **Phạm Nguyễn Hữu Phúc** (`TV-08`) |
| `TV-07` | Đặng Chấn Nguyên | Backend Dev | Squad 4 | **Nguyễn Đức Gia Bảo** (`TV-09`) |
| `TV-08` | Phạm Nguyễn Hữu Phúc | Frontend Dev | Squad 4 | **Phan Phước Lộc** (`TV-10`) |
| `TV-09` | Nguyễn Đức Gia Bảo | Backend Dev | Squad 5 | **Trần Nguyễn Thanh Quý** (`TV-01`) |
| `TV-10` | Phan Phước Lộc | Frontend / QA Lead | Squad 5 | **Bùi Minh Thiện** (`TV-04`) |

---

## 5. Quy trình 5 bước hàng ngày cho Thành viên

```bash
# Bước 1: Đồng bộ code mới nhất từ nhánh develop
git checkout develop
git pull origin develop

# Bước 2: Tạo nhánh theo mã Task được giao (ví dụ TV-03 làm T-03)
git checkout -b feat/T-03-register-email-otp

# Bước 3: Lập trình, kiểm thử cục bộ & commit đúng chuẩn
git add .
git commit -m "feat(T-03): implement school email whitelist and OTP verification"

# Bước 4: Đẩy nhánh lên remote repository
git push -u origin feat/T-03-register-email-otp

# Bước 5: Mở Pull Request vào nhánh `develop`, điền checklist và gắn Reviewer theo bảng mục 4.
```
