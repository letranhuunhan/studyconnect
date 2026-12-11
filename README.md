# StudyConnect — University Learning Community (ULC)

> Nền tảng cộng đồng học tập nhóm nội bộ dành cho sinh viên trường đại học — Đồ án Nhập môn Công nghệ Thông tin (HCMUS).  
> **Phiên bản đặc tả hiện tại:** [SRS v0.3 (Baseline — Đã chốt 12 mục OPEN)](./docs/SRS_v0.3_StudyConnect.md)

---

## 1. Tài liệu dự án (Documentation Hub)

| Tài liệu | Đường dẫn | Mô tả |
| :--- | :--- | :--- |
| **SRS v0.3 (Chuẩn hóa)** | [`docs/SRS_v0.3_StudyConnect.md`](./docs/SRS_v0.3_StudyConnect.md) | Đặc tả yêu cầu phần mềm v0.3 — chốt 12 mục `OPEN-01`..`OPEN-12`, 17 Business Rules, 13 nhóm FR, 18 thực thể, 12 AC. |
| **Use Case Diagrams** | [`docs/diagrams/Use_Case_Diagrams.md`](./docs/diagrams/Use_Case_Diagrams.md) | Sơ đồ Use Case tổng quan & 4 phân hệ chi tiết cho 8 tác nhân + bảng truy vết yêu cầu. |
| **Activity Diagrams** | [`docs/diagrams/Activity_Diagrams.md`](./docs/diagrams/Activity_Diagrams.md) | 8 sơ đồ Activity Diagram cho toàn bộ luồng nghiệp vụ cốt lõi (OTP, Duyệt phòng, Tham gia, Waitlist 24h, Kế nhiệm, Tài liệu/Chat, Kiểm duyệt, Lưu trữ 90 ngày). |
| **Quy chuẩn Git & PR** | [`CONTRIBUTING.md`](./CONTRIBUTING.md) | Chiến lược chia nhánh cho 10 thành viên (5 Squad), quy tắc đặt tên nhánh, commit và ma trận review chéo. |
| **Kế hoạch 4 Sprint** | [`Ke_Hoach_Phan_Cong_10_Thanh_Vien_ULC.xlsx`](./Ke_Hoach_Phan_Cong_10_Thanh_Vien_ULC.xlsx) | Bảng phân công 40 task (`T-01` → `T-40`) và Dashboard theo dõi tiến độ nhóm. |
| **SRS v0.2 (Bản lịch sử)** | [`Studyconnect.pdf`](./Studyconnect.pdf) | Tài liệu đặc tả vòng 2 (trước khi chốt 12 mục OPEN). |

---

## 2. Cấu trúc thư mục Mono-repo

```text
Study Connect/
├── .github/
│   ├── CODEOWNERS                      # Phân quyền phụ trách thư mục theo 5 Squad
│   └── PULL_REQUEST_TEMPLATE.md        # Mẫu Pull Request kiểm tra DoD & AC
├── docs/
│   ├── SRS_v0.3_StudyConnect.md        # Đặc tả yêu cầu phần mềm v0.3 (Official Baseline)
│   └── diagrams/
│       ├── Use_Case_Diagrams.md        # Hệ thống sơ đồ Use Case
│       └── Activity_Diagrams.md        # 8 sơ đồ Activity Diagram cốt lõi
├── backend/                            # Mã nguồn API Server, RBAC, DB Migrations & Cron Jobs
│   ├── storage/uploads/                # Thư mục lưu tệp riêng tư (ngoài public web root)
│   └── README.md                       # Kiến trúc phân module Backend cho 4 BE Devs
├── frontend/                           # Mã nguồn Web App Desktop (Light/Dark Mode)
│   └── README.md                       # Kiến trúc phân module Frontend cho 4 FE Devs
├── CONTRIBUTING.md                     # Quy trình làm việc nhóm 10 người trên Git
├── .gitignore                          # Cấu hình loại trừ file rác & dữ liệu nhạy cảm
└── README.md                           # Tổng quan dự án
```

---

## 3. Cơ cấu 10 Thành viên & 5 Squad

| Mã TV | Họ và tên | Vai trò | Squad phụ trách | Nhánh Squad tích hợp |
| :---: | :--- | :--- | :--- | :--- |
| `TV-01` | Trần Nguyễn Thanh Quý | BA / PM | **Squad 1** – BA, UI/UX & PM | `squad-1/ba-uiux` |
| `TV-02` | Ngô Mỹ Khánh Băng | UI/UX Designer | **Squad 1** – BA, UI/UX & PM | `squad-1/ba-uiux` |
| `TV-03` | Lê Trần Hữu Nhân | Backend Dev | **Squad 2** – Auth, User & Phân quyền | `squad-2/auth-users` |
| `TV-04` | Bùi Minh Thiện | Frontend Dev | **Squad 2** – Auth, User & Phân quyền | `squad-2/auth-users` |
| `TV-05` | Tạ Hiếu Nghĩa | Backend Dev | **Squad 3** – Phòng học, Tham gia & Waitlist | `squad-3/groups-waitlist` |
| `TV-06` | Võ Minh Trí | Frontend Dev | **Squad 3** – Phòng học, Tham gia & Waitlist | `squad-3/groups-waitlist` |
| `TV-07` | Đặng Chấn Nguyên | Backend Dev | **Squad 4** – Tương tác nhóm & Video Call Demo | `squad-4/workspace-chat` |
| `TV-08` | Phạm Nguyễn Hữu Phúc | Frontend Dev | **Squad 4** – Tương tác nhóm & Video Call Demo | `squad-4/workspace-chat` |
| `TV-09` | Nguyễn Đức Gia Bảo | Backend Dev | **Squad 5** – Đánh giá, Kiểm duyệt & Cron Job | `squad-5/moderation-qa` |
| `TV-10` | Phan Phước Lộc | Frontend / QA Lead | **Squad 5** – Đánh giá, Kiểm duyệt & Cron Job | `squad-5/moderation-qa` |

---

## 4. Lộ trình 4 Sprint (MVP)

- **Sprint 1 (`T-01` → `T-10` | Hạn: 11/12/2026):** Chốt SRS v0.3 & sơ đồ UML, Design System (Light/Dark), Base BE/FE, Đăng ký OTP domain trường, Migration 18 thực thể, Tạo/Tìm kiếm/Duyệt phòng, Hồ sơ & RBAC + `AuditLog`.
- **Sprint 2 (`T-11` → `T-20` | Hạn: 18/12/2026):** Data Dictionary & API Contract, UI không gian phòng, Khóa/Phân quyền tài khoản, Tham gia phòng (max 10 nhóm), Waitlist 5 người (giữ chỗ 24h), Kế nhiệm (`BR-10`) & Notification.
- **Sprint 3 (`T-21` → `T-30` | Hạn: 25/12/2026):** Đánh giá đóng góp 50/50 (ẩn danh), Tài liệu (Preview bảo mật, duyệt tải, xóa 24h), Chat nhóm (xóa 15p), Lịch rảnh nhóm & Video Call mô phỏng.
- **Sprint 4 (`T-31` → `T-40` | Hạn: 30/12/2026):** Báo cáo vi phạm & chuyển cấp (`Escalated`), Cron vòng đời phòng (14+7 ngày, lưu trữ/khôi phục 90 ngày), Dashboard thống kê & tra cứu `AuditLog`, Seed Data/Backup & Full Regression Test (`AC-01` → `AC-12`).
