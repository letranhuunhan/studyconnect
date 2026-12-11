## 1. Thông tin Task & Người thực hiện
- **Mã Task:** `T-__` *(ví dụ: T-03)*
- **Sprint:** `Sprint __`
- **Thành viên thực hiện:** `TV-__` – Họ tên
- **Squad:** `Squad __`
- **Người phê duyệt đối ứng (Reviewer):** `TV-__` – Họ tên *(tra cứu tại `CONTRIBUTING.md`)*

---

## 2. Truy vết Đặc tả SRS v0.3
- **Mã Yêu cầu chức năng (`FR-*`):** `FR-...`
- **Quy tắc nghiệp vụ (`BR-*` / `OPEN-*`):** `BR-...`
- **Tiêu chí nghiệm thu liên quan (`AC-*`):** `AC-...`

---

## 3. Tóm tắt thay đổi chính
- [ ] Thay đổi 1: ...
- [ ] Thay đổi 2: ...

---

## 4. Checklist Tiêu chí Hoàn thành (Definition of Done - DoD)
- [ ] Mã nguồn chạy không lỗi build / lint trên môi trường local.
- [ ] *(Nếu có Backend)* Đã kiểm tra phân quyền ở phía Server (`NFR-SEC-02`) — không chỉ ẩn nút ở UI.
- [ ] *(Nếu là thao tác Quản trị/Phòng)* Đã ghi nhận đầy đủ bản ghi `AuditLog` & `Notification` (`NFR-AUD-01`, `BR-17`).
- [ ] *(Nếu có Frontend)* Giao diện hiển thị đồng bộ trên cả **Light Mode** và **Dark Mode** (`NFR-USAB-01`).
- [ ] Không commit file `.env`, khóa bí mật hoặc tệp upload người dùng lên Git.

