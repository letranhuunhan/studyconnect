# UNIVERSITY LEARNING COMMUNITY (STUDYCONNECT)
## SOFTWARE REQUIREMENTS SPECIFICATION (SRS) — PHIÊN BẢN 0.3

---

## Quản lý tài liệu

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Tên sản phẩm** | University Learning Community (StudyConnect) |
| **Loại tài liệu** | Software Requirements Specification (SRS) – Bản chuẩn hóa triển khai MVP |
| **Phiên bản** | **0.3** |
| **Ngày cập nhật** | 08/12/2026 |
| **Người biên soạn** | Trần Nguyễn Thanh Quý (`TV-01` – BA / PM, Squad 1) |
| **Người phê duyệt** | Ngô Mỹ Khánh Băng (`TV-02` – UI/UX Designer, Squad 1) |
| **Trạng thái** | **Baseline (Đã chốt toàn bộ 12 mục OPEN)** – Sẵn sàng thiết kế DB, API & lập trình |
| **Phạm vi** | Website cộng đồng học tập nội bộ một trường đại học |
| **Đối tượng đọc** | Chủ sản phẩm, BA/PM, UI/UX Designer, Backend Dev, Frontend Dev, QA/Tester và đại diện nhà trường |

### Lịch sử phiên bản

| Phiên bản | Ngày | Tác giả | Nội dung cập nhật |
| :---: | :---: | :--- | :--- |
| **0.1** | Trước vòng 2 | Nhóm dự án | Tổng hợp ý tưởng ban đầu, nhóm người dùng và các module chức năng. |
| **0.2** | Vòng 2 | Nhóm dự án | Bổ sung quyết định vòng 2: giới hạn 10 nhóm, danh sách chờ, thời hạn xóa nội dung, đánh giá kết hợp, lưu trữ nhóm, video call mô phỏng và ba cấp quản trị; liệt kê 12 câu hỏi mở (`OPEN-01` đến `OPEN-12`). |
| **0.3** | 08/12/2026 | `TV-01` (BA/PM) | **Chốt toàn bộ 12 mục OPEN (`OPEN-01` → `OPEN-12`)** và đồng bộ vào quy tắc nghiệp vụ, yêu cầu chức năng, trạng thái dữ liệu và tiêu chí nghiệm thu: xóa tin nhắn 15 phút / tài liệu 24h (soft-delete), waitlist tối đa 5 người & giữ chỗ 24h, truy cập phòng đầy qua link trực tiếp, tự động duyệt có điều kiện, thu hồi quyền ngay khi rời nhóm, đánh giá 50/50 ẩn danh người chấm, Admin khoa được duyệt phòng thuộc khoa, hàng đợi kiểm duyệt gắn tag + chuyển cấp, tự nhập MSSV/khoa kèm OTP domain trường, định nghĩa 4 loại tương tác hợp lệ reset 14 ngày, lưu trữ tối thiểu 90 ngày & Admin trường có quyền khôi phục. Liên kết bộ tài liệu Use Case & Activity Diagram. |

---

## 1. Giới thiệu

### 1.1. Mục đích tài liệu
Tài liệu xác định chính thức phạm vi, vai trò, quy tắc nghiệp vụ, yêu cầu chức năng, yêu cầu phi chức năng, mô hình thực thể sơ bộ và tiêu chí nghiệm thu cho website **University Learning Community (StudyConnect)**. Phiên bản **0.3** đã giải quyết triệt để 12 quyết định nghiệp vụ còn mở ở v0.2, làm cơ sở chuẩn (baseline) cho 10 thành viên (5 Squad) triển khai Use Case, Activity Diagram, ERD, API Contract, giao diện UI/UX và kiểm thử trong 4 Sprint.

### 1.2. Mô tả sản phẩm
**StudyConnect (University Learning Community)** là website nội bộ của một trường đại học, cho phép sinh viên tìm kiếm và tham gia các nhóm học tập, trao đổi qua chat thời gian thực, chia sẻ và xem trước tài liệu có kiểm soát quyền tải, thống nhất lịch rảnh chung, đánh giá mức độ đóng góp và hỗ trợ lẫn nhau. Nhà trường quản lý hệ thống thông qua mô hình quản trị phân cấp 3 tầng (**Admin trường – Admin khoa – Người kiểm duyệt**), phê duyệt phòng học và xử lý báo cáo vi phạm minh bạch có nhật ký hệ thống (`AuditLog`).

### 1.3. Mục tiêu
- Kết nối sinh viên khác lớp, khác khóa và khác ngành có nhu cầu học tập tương đồng.
- Tạo không gian học tập nhóm được tổ chức, giới hạn quy mô hợp lý và có kiểm soát chất lượng.
- Khuyến khích đóng góp tích cực, công bằng và xây dựng độ tin cậy của thành viên (kết hợp 50% tín hiệu hệ thống và 50% đánh giá thành viên).
- Cung cấp công cụ quản trị phân quyền theo khoa, kiểm duyệt chuyển cấp và bảng điều khiển thống kê trực quan cho nhà trường.

### 1.4. Phạm vi phiên bản Demo (MVP)
Phiên bản MVP phục vụ demo và bảo vệ đồ án với quy mô tải nhỏ nhưng đầy đủ luồng nghiệp vụ cốt lõi:
- **Video call** chỉ mô phỏng giao diện và luồng tương tác (camera, mic, chia sẻ màn hình, giơ tay, danh sách người tham gia, thời lượng họp); không triển khai truyền tải media (WebRTC audio/video) hay ghi hình thực tế.
- **Xác thực sinh viên** thực hiện qua whitelist domain email trường kết hợp mã OTP; sinh viên tự khai báo MSSV và Khoa/Ngành (không phụ thuộc API đào tạo của trường trong bản demo).
- Ưu tiên hoàn thiện trọn vẹn các luồng: xác thực OTP, hồ sơ, tạo & duyệt phòng, tìm kiếm/tham gia/waitlist, kế nhiệm nhóm, chat nhóm, xem trước/duyệt tải tài liệu, lịch rảnh, đánh giá 50/50, báo cáo kiểm duyệt, vòng đời phòng không hoạt động và thống kê quản trị.

### 1.5. Tài liệu thiết kế liên kết
- Sơ đồ Use Case chi tiết: [`docs/diagrams/Use_Case_Diagrams.md`](./diagrams/Use_Case_Diagrams.md)
- Sơ đồ Activity Diagram (8 luồng trọng yếu): [`docs/diagrams/Activity_Diagrams.md`](./diagrams/Activity_Diagrams.md)

---

## 2. Người dùng và phân quyền

### 2.1. Danh mục vai trò

| Vai trò | Loại vai trò | Phạm vi quyền hạn chính thức (v0.3) |
| :--- | :---: | :--- |
| **Sinh viên** (`STUDENT`) | Vai trò hệ thống | Đăng ký bằng email trường + xác thực OTP; tự nhập & cập nhật hồ sơ (MSSV, khoa/ngành); tìm kiếm phòng; mở link trực tiếp phòng đầy để vào waitlist; gửi yêu cầu tham gia (tối đa 10 nhóm hoạt động); gửi/xóa tin nhắn (trong 15 phút); tải lên/xóa tài liệu (trong 24h hoặc trước khi cấp quyền tải), xem trước tài liệu, gửi yêu cầu tải và duyệt yêu cầu tải đối với tệp mình sở hữu; đăng ký giờ rảnh; đánh giá đóng góp thành viên cùng nhóm; xem điểm/nhãn đóng góp của cá nhân; gửi báo cáo vi phạm/khiếu nại. |
| **Trưởng nhóm** (`LEADER`) | Chức vụ nội bộ phòng | Toàn bộ quyền của Sinh viên trong nhóm; chỉnh sửa thông tin phòng trong phạm vi cho phép; bật/tắt chế độ duyệt thành viên; duyệt/từ chối yêu cầu tham gia; bổ nhiệm/bãi nhiệm Phó nhóm; chuyển giao quyền Trưởng nhóm; chỉ định người kế nhiệm khi rời nhóm; xem mức đóng góp tổng quan của các thành viên trong nhóm. |
| **Phó nhóm** (`DEPUTY`) | Chức vụ nội bộ phòng | Toàn bộ quyền của Sinh viên trong nhóm; hỗ trợ Trưởng nhóm duyệt/từ chối yêu cầu tham gia khi chế độ duyệt đang bật; là ứng viên kế nhiệm ưu tiên số 1 nếu Trưởng nhóm rời phòng mà không chỉ định người thay thế. |
| **Người kiểm duyệt** (`MODERATOR`) | Vai trò hệ thống | Tiếp nhận và xử lý các báo cáo/nội dung theo hàng đợi chung hoặc batch được giao (có gắn tag Khoa & loại báo cáo); xem nội dung liên quan đến báo cáo khi có căn cứ; cập nhật trạng thái xử lý, kết quả và ghi chú; **chuyển cấp (`Escalated`)** lên Admin khoa hoặc Admin trường khi vượt thẩm quyền; không có quyền sửa cấu hình hệ thống hay quản lý tài khoản quản trị. |
| **Admin khoa** (`FACULTY_ADMIN`) | Vai trò hệ thống | Quản lý trong phạm vi Khoa được phân công: xem danh sách phòng, hoạt động và thống kê cấp khoa; **đồng thẩm quyền phê duyệt hoặc từ chối (kèm lý do) các phòng mới thuộc khoa mình quản lý**; khóa/lưu trữ phòng thuộc khoa theo quyền được cấp; xử lý báo cáo được chuyển cấp thuộc khoa hoặc chuyển cấp tiếp lên Admin trường. |
| **Admin trường** (`SUPER_ADMIN`) | Vai trò hệ thống | Toàn quyền quản trị hệ thống: tạo/quản lý tài khoản Admin khoa, Người kiểm duyệt và phân công phạm vi; khóa/mở khóa tài khoản vi phạm; tạo phòng trực tiếp (không cần chờ duyệt); phê duyệt/từ chối, chỉnh sửa, khóa, lưu trữ, giải tán và **khôi phục phòng đã lưu trữ (trong thời hạn lưu trữ ≥ 90 ngày)** trên toàn trường; cấu hình tham số hệ thống (domain email, giới hạn nhóm, thời hạn); xem Dashboard toàn trường và tra cứu `AuditLog`. |

> **Lưu ý:** Một sinh viên có thể đồng thời là `Trưởng nhóm` ở nhóm A, `Phó nhóm` ở nhóm B và `Thành viên` ở nhóm C. Giảng viên nếu đăng ký bằng email trường mặc định sử dụng quyền người dùng thông thường trừ khi được Admin trường cấp vai trò quản trị riêng.

### 2.2. Nguyên tắc phân quyền
1. **Nguyên tắc quyền tối thiểu (Least Privilege):** Mỗi vai trò chỉ được phép thực thi đúng các API và giao diện cần thiết cho nhiệm vụ của mình, kiểm tra bắt buộc ở tầng Backend Middleware.
2. **Giới hạn phạm vi theo Khoa:** `Admin khoa` chỉ thao tác được trên dữ liệu phòng và báo cáo gắn với Khoa được phân công; mọi truy cập trái khoa phải bị chặn (`HTTP 403`).
3. **Giới hạn phạm vi theo Nhóm:** Chỉ thành viên đang ở trạng thái `ACTIVE` trong phòng mới xem được tin nhắn, tài liệu, lịch rảnh và danh sách thành viên chi tiết. Khi rời nhóm, quyền này bị thu hồi ngay lập tức.
4. **Kiểm toán bắt buộc (`AuditLog`):** Mọi hành động quản trị quan trọng (duyệt/từ chối phòng, khóa/giải tán/lưu trữ/khôi phục phòng, khóa/mở khóa tài khoản, phân công quyền, xử lý/chuyển cấp báo cáo) đều phải lưu: *người thực hiện, thời gian, đối tượng, hành động, dữ liệu thay đổi và lý do*.
5. **Cơ chế chuyển cấp (`Escalation`):** `Người kiểm duyệt` → `Admin khoa` (vấn đề học thuật/phòng thuộc khoa) → `Admin trường` (vi phạm nghiêm trọng, khóa tài khoản, giải tán/khôi phục phòng hoặc liên khoa).

---

## 3. Quy tắc nghiệp vụ (Business Rules — Đã chuẩn hóa v0.3)

| Mã | Quy tắc nghiệp vụ chính thức | Tham chiếu chốt |
| :---: | :--- | :---: |
| **BR-01** | Chỉ email thuộc danh sách whitelist domain do nhà trường cấu hình mới được phép đăng ký tài khoản. Sinh viên tự nhập MSSV và chọn Khoa/Ngành khi đăng ký/cập nhật hồ sơ (không phụ thuộc API đào tạo của trường trong MVP). | `OPEN-10` |
| **BR-02** | Người dùng bắt buộc xác thực email bằng mã OTP (có thời hạn hiệu lực, giới hạn số lần nhập sai và giới hạn tần suất gửi lại) trước khi tài khoản chuyển sang trạng thái `Active`. | — |
| **BR-03** | Mỗi sinh viên chỉ được tham gia tối đa **10 nhóm đang hoạt động** (`Active` / `Full`) tại cùng một thời điểm (bao gồm cả nhóm do sinh viên đó làm Trưởng/Phó nhóm). | — |
| **BR-04** | Mọi phòng học do sinh viên tạo đều có trạng thái ban đầu là `Pending Approval` và phải được **Admin trường** hoặc **Admin khoa phụ trách khoa của phòng đó** phê duyệt trước khi hoạt động. Khi từ chối bắt buộc nhập lý do. | `OPEN-08` |
| **BR-05** | Cả phòng công khai (`Public`) và phòng riêng tư (`Private`) do sinh viên tạo đều phải qua quy trình phê duyệt ở `BR-04`. Riêng `Admin trường` có thể tạo phòng trực tiếp ở trạng thái `Active`. | `OPEN-08` |
| **BR-06** | Người tạo phòng mặc định trở thành `Trưởng nhóm` ngay khi phòng được phê duyệt (và được tính vào giới hạn 10 nhóm của người tạo). | — |
| **BR-07** | Khi số lượng thành viên đạt giới hạn tối đa của phòng, phòng chuyển sang trạng thái `Full`, **tự động ẩn khỏi danh sách tìm kiếm thông thường**, nhưng **vẫn cho phép người dùng mở trang chi tiết phòng qua đường dẫn (link) trực tiếp** để đăng ký vào Danh sách chờ (`Waitlist`) nếu người dùng chưa chạm trần 10 nhóm. | `OPEN-03` |
| **BR-08** | Danh sách chờ (`Waitlist`) của mỗi phòng đầy có giới hạn tối đa chính thức là **5 người**. Khi phòng có chỗ trống, hệ thống tự động gửi thông báo mời người đứng đầu danh sách chờ và **giữ chỗ trong 24 giờ**. Quá 24 giờ không xác nhận tham gia, lời mời chuyển sang `Expired` và hệ thống tự động mời người kế tiếp. | `OPEN-02` |
| **BR-09** | Trưởng nhóm có quyền bật/tắt chế độ duyệt thành viên. Khi **bật**, Trưởng nhóm hoặc Phó nhóm xét duyệt yêu cầu. Khi **tắt**, hệ thống thực hiện **tự động duyệt có điều kiện** (không duyệt mù): kiểm tra phòng đang `Active`, còn chỗ trống, người xin vào đang có `< 10` nhóm hoạt động, và nhập đúng mã/lời mời hợp lệ (nếu là phòng riêng tư). | `OPEN-04` |
| **BR-10** | Khi Trưởng nhóm rời phòng (mà phòng vẫn còn thành viên khác): hệ thống yêu cầu chọn người kế nhiệm; nếu bỏ qua thì tự động chuyển quyền Trưởng nhóm cho **Phó nhóm** (nếu có nhiều Phó nhóm, chọn người giữ chức/tham gia sớm nhất); nếu không có Phó nhóm thì chọn **thành viên tham gia phòng lâu nhất**. Nếu Trưởng nhóm là thành viên cuối cùng rời phòng, phòng chuyển sang `Archived`. | — |
| **BR-11** | Thành viên chỉ được xóa nội dung do chính mình tạo trong thời hạn quy định: **Tin nhắn chat: trong vòng 15 phút** kể từ lúc gửi; **Tài liệu: trong vòng 24 giờ** kể từ lúc tải lên **và chưa có thành viên nào được duyệt cấp quyền tải**. Thao tác xóa là **xóa mềm (`Soft-delete`)** trên giao diện người dùng; bản ghi/metadata gốc vẫn được giữ ở CSDL để phục vụ kiểm duyệt và `AuditLog`. | `OPEN-01` |
| **BR-12** | **Tương tác hợp lệ** để tính hoạt động phòng bao gồm 4 hành động: *(1) gửi tin nhắn chat, (2) đăng tài liệu mới, (3) cập nhật lịch rảnh nhóm, (4) duyệt/thêm thành viên mới* (không tính thao tác chỉ mở xem trang hoặc spam lặp liên tục). Sau **14 ngày** liên tiếp không có tương tác hợp lệ, hệ thống gửi cảnh báo cho nhóm; sau **7 ngày tiếp theo** (tổng 21 ngày) vẫn không có tương tác hợp lệ, phòng tự động chuyển sang `Archived` và thông báo cho Admin. | `OPEN-11` |
| **BR-13** | Phòng bị giải tán hoặc tự động lưu trữ (`Archived`) được hệ thống lưu giữ dữ liệu **tối thiểu 90 ngày**. Thành viên thông thường không thể truy cập phòng `Archived`; Admin được phép tra cứu lịch sử theo thẩm quyền và **Admin trường có quyền khôi phục (`Restore`) phòng về trạng thái `Active`** (ví dụ khi giải quyết khiếu nại chính đáng). | `OPEN-12` |
| **BR-14** | Tài liệu trong phòng chỉ cho phép thành viên đang trong nhóm xem trước (`Preview`) qua luồng bảo mật (không dùng URL tĩnh công khai). Để tải tệp gốc về máy, thành viên phải gửi yêu cầu và được **chủ sở hữu tệp chấp thuận**. Khi một thành viên rời nhóm, **toàn bộ quyền truy cập phòng, lịch sử chat và xem/tải tài liệu trên hệ thống bị thu hồi ngay lập tức** (không thu hồi các tệp người đó đã được duyệt tải về máy cá nhân trước khi rời). | `OPEN-05` |
| **BR-15** | Điểm đánh giá đóng góp của thành viên trong nhóm được tính theo công thức **50% tín hiệu hệ thống** (số tin nhắn hợp lệ, tài liệu chia sẻ, mức độ tham gia lịch rảnh nhóm) + **50% đánh giá từ thành viên cùng nhóm**. Về quyền hiển thị: **cá nhân** xem được điểm/nhãn đóng góp của chính mình; **Trưởng nhóm và Admin** xem được mức tổng quan của nhóm; **ẩn danh danh tính người đánh giá chi tiết** giữa các thành viên để chống trả đũa. | `OPEN-06`, `OPEN-07` |
| **BR-16** | Tính năng Video Call trong phiên bản MVP chỉ mô phỏng giao diện phòng họp trực tuyến và các trạng thái tương tác trên UI, không kết nối luồng âm thanh/hình ảnh thực tế. | — |
| **BR-17** | Mọi thao tác tạo, chỉnh sửa cấu hình trọng yếu, duyệt/từ chối, khóa, lưu trữ, giải tán và khôi phục phòng đều phải ghi vào `AuditLog` và gửi thông báo (`Notification`) cho các bên liên quan. | — |

---

## 4. Yêu cầu chức năng (Functional Requirements)

### 4.1. Xác thực và tài khoản (`FR-AUTH`)

| Mã yêu cầu | Mô tả chi tiết |
| :---: | :--- |
| `FR-AUTH-01` | Hệ thống cho phép đăng ký tài khoản bằng email thuộc danh sách whitelist domain trường được cấu hình; người dùng nhập mật khẩu, họ tên, MSSV và Khoa/Ngành (`OPEN-10`). |
| `FR-AUTH-02` | Hệ thống sinh và gửi mã OTP xác thực đến email đăng ký. |
| `FR-AUTH-03` | Mã OTP có thời hạn hiệu lực (ví dụ 5 phút), giới hạn số lần nhập sai (ví dụ tối đa 5 lần) và thời gian chờ gửi lại (cooldown 60 giây) để chống lạm dụng. |
| `FR-AUTH-04` | Hệ thống cho phép đăng nhập (cấp JWT/Session) và đăng xuất đối với tài khoản ở trạng thái `Active`. Chặn đăng nhập nếu tài khoản `Pending Verification`, `Temporarily Suspended` hoặc `Disabled`. |
| `FR-AUTH-05` | Hệ thống lưu trữ hồ sơ tài khoản, vai trò hệ thống và phạm vi Khoa được phân công (nếu là `Admin khoa` hoặc `Người kiểm duyệt`). |
| `FR-AUTH-06` | Hệ thống cho phép `Admin trường` khóa tạm thời (`Temporarily Suspended`), vô hiệu hóa (`Disabled`) hoặc mở khóa tài khoản kèm ghi chú lý do vào `AuditLog`. |

### 4.2. Hồ sơ và tìm kiếm sinh viên (`FR-PROFILE`)

| Mã yêu cầu | Mô tả chi tiết |
| :---: | :--- |
| `FR-PROFILE-01` | Mỗi người dùng có trang hồ sơ cá nhân hiển thị thông tin cơ bản, Khoa/Ngành, giới thiệu học tập và nhãn đóng góp của bản thân. |
| `FR-PROFILE-02` | Người dùng có thể cập nhật các trường thông tin hồ sơ được phép (ảnh đại diện, mô tả bản thân, môn học quan tâm, cài đặt hiển thị riêng tư, MSSV/Khoa khi cần hiệu chỉnh). |
| `FR-PROFILE-03` | Hệ thống ẩn/hiện thông tin nhạy cảm (MSSV đầy đủ, email cá nhân) theo thiết lập quyền riêng tư của người dùng và vai trò người xem. |
| `FR-PROFILE-04` | Trưởng nhóm/Phó nhóm và thành viên có thể xem hồ sơ tóm tắt và nhãn đóng góp chung của ứng viên/thành viên để hỗ trợ quyết định duyệt vào nhóm. |

### 4.3. Tạo và quản lý phòng (`FR-GROUP`)

| Mã yêu cầu | Mô tả chi tiết |
| :---: | :--- |
| `FR-GROUP-01` | Sinh viên gửi yêu cầu tạo phòng với các thông tin: tên phòng, môn học, mô tả, loại phòng, Khoa/Ngành, mục đích học tập, chế độ riêng tư (`Public`/`Private`), quy mô thành viên tối đa và thời hạn hoạt động. *(Kiểm tra người tạo đang có `< 10` nhóm hoạt động)*. |
| `FR-GROUP-02` | Người tạo bắt buộc đánh dấu xác nhận cam kết sử dụng phòng đúng mục đích học tập và nội quy nhà trường trước khi gửi yêu cầu. |
| `FR-GROUP-03` | Phòng do sinh viên tạo mặc định ở trạng thái `Pending Approval`, chưa xuất hiện trên trang tìm kiếm công khai và chưa nhận thành viên. |
| `FR-GROUP-04` | **Admin trường** hoặc **Admin khoa quản lý khoa của phòng** có quyền phê duyệt (chuyển sang `Active`, gán người tạo làm `Trưởng nhóm`) hoặc từ chối (chuyển sang `Rejected`, bắt buộc nhập lý do và gửi thông báo cho người tạo) (`OPEN-08`). |
| `FR-GROUP-05` | `Admin trường` có thể tạo phòng trực tiếp ở trạng thái `Active` và chỉ định Trưởng nhóm mà không cần bước chờ duyệt. |
| `FR-GROUP-06` | `Trưởng nhóm` có thể chỉnh sửa mô tả, mục tiêu, chế độ bật/tắt duyệt thành viên và mã mời (đối với phòng riêng tư) trong phạm vi quy định. |
| `FR-GROUP-07` | Admin theo thẩm quyền có thể khóa (`Locked`), lưu trữ/giải tán (`Archived`) kèm lý do. Riêng `Admin trường` có chức năng **khôi phục (`Restore`)** phòng từ trạng thái `Archived` về `Active` trong thời hạn lưu trữ tối thiểu 90 ngày (`OPEN-12`). |
| `FR-GROUP-08` | Hỗ trợ phòng `Public` và `Private`; phòng `Private` yêu cầu nhập đúng mã/mật khẩu phòng hoặc sử dụng link/lời mời hợp lệ khi xin gia nhập. |
| `FR-GROUP-09` | Hỗ trợ quy mô nhóm nhỏ (`5–10` thành viên) và phòng học lớn (`10–30` thành viên); `Admin trường` có thể cấu hình ngưỡng giới hạn hệ thống. |
| `FR-GROUP-10` | Khi số thành viên đạt tối đa, phòng tự động chuyển sang trạng thái `Full`, ẩn khỏi trang tìm kiếm chung và kích hoạt tính năng Danh sách chờ (`Waitlist`). |
| `FR-GROUP-11` | Hỗ trợ phòng có ngày kết thúc cụ thể hoặc không thời hạn. |
| `FR-GROUP-12` | Ghi nhận đầy đủ vào `AuditLog` mọi sự kiện: tạo, duyệt, từ chối, chỉnh sửa, khóa, lưu trữ/giải tán và khôi phục phòng. |

### 4.4. Tìm kiếm, tham gia phòng và Danh sách chờ (`FR-JOIN`)

| Mã yêu cầu | Mô tả chi tiết |
| :---: | :--- |
| `FR-JOIN-01` | Người dùng tìm kiếm và lọc các phòng đang `Active` theo từ khóa/môn học, Khoa, Ngành và loại phòng. (Không trả về các phòng `Pending Approval`, `Full`, `Locked`, `Archived`, `Rejected`). |
| `FR-JOIN-02` | Người dùng xem trang chi tiết thông tin phòng (mục tiêu, khoa, sĩ số hiện tại, chế độ duyệt). Khi phòng ở trạng thái `Full`, người dùng có đường dẫn trực tiếp vẫn mở được trang này để đăng ký Waitlist (`OPEN-03`). |
| `FR-JOIN-03` | Trước mọi yêu cầu tham gia hoặc đăng ký Waitlist, hệ thống kiểm tra người dùng hiện có **dưới 10 nhóm đang hoạt động** (`BR-03`). |
| `FR-JOIN-04` | Hệ thống kiểm tra trạng thái phòng (`Active` để xin vào nhóm, hoặc `Full` để vào Waitlist) và điều kiện mã phòng/lời mời (nếu là phòng `Private`). |
| `FR-JOIN-05` | `Trưởng nhóm` có thể bật hoặc tắt chế độ duyệt thành viên bất kỳ lúc nào. |
| `FR-JOIN-06` | Khi chế độ duyệt **bật**, yêu cầu tham gia ở trạng thái `Pending`; `Trưởng nhóm` hoặc `Phó nhóm` có quyền chấp thuận (`Approved`) hoặc từ chối (`Rejected`). |
| `FR-JOIN-07` | Khi chế độ duyệt **tắt**, hệ thống **tự động chấp thuận có điều kiện** (`Approved`) ngay lập tức nếu thỏa mãn: phòng `Active`, còn chỗ trống, người dùng `< 10` nhóm, và hợp lệ mã/lời mời phòng riêng (`OPEN-04`). |
| `FR-JOIN-08` | Khi phòng `Full`, người dùng đủ điều kiện có thể đăng ký vào `Waitlist` với sĩ số chờ tối đa **5 người/phòng**; hệ thống ghi nhận thứ tự chờ FIFO (`1` đến `5`) (`OPEN-02`). |
| `FR-JOIN-09` | Khi phòng có chỗ trống, nếu `Waitlist` có người, hệ thống ưu tiên gửi thông báo mời người đầu hàng đợi và **giữ chỗ trong 24 giờ**. Trong 24 giờ, người được mời nhấn xác nhận để vào phòng (nếu lúc đó vẫn `< 10` nhóm). Quá 24 giờ không phản hồi, bản ghi chuyển sang `Expired` và Cron job tự động mời người tiếp theo (`OPEN-02`). |

### 4.5. Quản lý thành viên và chức vụ nhóm (`FR-MEMBER`)

| Mã yêu cầu | Mô tả chi tiết |
| :---: | :--- |
| `FR-MEMBER-01` | `Trưởng nhóm` có thể bổ nhiệm thành viên trong nhóm làm `Phó nhóm` hoặc bãi nhiệm về thành viên thường. |
| `FR-MEMBER-02` | `Trưởng nhóm` có thể chủ động chuyển giao chức vụ `Trưởng nhóm` cho một thành viên khác đang hoạt động trong phòng. |
| `FR-MEMBER-03` | Khi `Trưởng nhóm` thực hiện rời nhóm, hệ thống hiển thị lựa chọn chỉ định người kế nhiệm; nếu bỏ qua, hệ thống tự động thực thi quy tắc kế nhiệm `BR-10` (Phó nhóm → thành viên tham gia lâu nhất). |
| `FR-MEMBER-04` | Thành viên có thể chủ động rời nhóm bất kỳ lúc nào. Ngay sau khi rời, hệ thống **thu hồi tức thì** toàn bộ quyền truy cập vào không gian phòng, lịch sử chat và tài liệu nhóm (`OPEN-05`). |
| `FR-MEMBER-05` | Khi có thành viên rời nhóm, hệ thống cập nhật lại sĩ số phòng; nếu phòng đang `Full` sẽ kích hoạt luồng giữ chỗ `Waitlist` 24h (nếu có người chờ) hoặc mở lại trạng thái `Active` trên tìm kiếm (nếu `Waitlist` trống). |
| `FR-MEMBER-06` | Thành viên có thể xóa mềm nội dung do mình tạo trong khung thời gian cho phép (15 phút với tin nhắn, 24h chưa cấp tải với tài liệu). |

### 4.6. Chat nhóm (`FR-CHAT`)

| Mã yêu cầu | Mô tả chi tiết |
| :---: | :--- |
| `FR-CHAT-01` | Thành viên đang hoạt động trong phòng có thể gửi và nhận tin nhắn văn bản theo thời gian thực (WebSocket hoặc Polling tối ưu). Việc gửi tin nhắn hợp lệ được tính vào tương tác reset bộ đếm 14 ngày (`OPEN-11`). |
| `FR-CHAT-02` | Mỗi tin nhắn hiển thị rõ tên/ảnh đại diện người gửi, chức vụ trong nhóm và dấu thời gian. |
| `FR-CHAT-03` | Hệ thống lưu trữ lịch sử chat theo từng phòng; thành viên đã rời nhóm không còn quyền truy cập lịch sử này (`OPEN-05`). |
| `FR-CHAT-04` | Người gửi chỉ có thể xóa tin nhắn của chính mình **trong vòng 15 phút đầu sau khi gửi**. Tin nhắn bị xóa hiển thị trạng thái *"Tin nhắn đã được thu hồi"* trên UI (soft-delete), nhưng vẫn giữ nội dung gốc trong DB phục vụ kiểm duyệt khi có báo cáo (`OPEN-01`). |
| `FR-CHAT-05` | `Người kiểm duyệt`, `Admin khoa` (trong khoa) và `Admin trường` được phép truy xuất ngữ cảnh tin nhắn bị báo cáo (kể cả tin đã soft-delete) để xử lý vi phạm. |

### 4.7. Tài liệu học tập (`FR-FILE`)

| Mã yêu cầu | Mô tả chi tiết |
| :---: | :--- |
| `FR-FILE-01` | Thành viên trong phòng có thể tải tài liệu học tập lên phòng (kiểm tra định dạng cho phép như PDF, DOCX, PPTX, PNG/JPG... và giới hạn dung lượng). Hành động đăng tài liệu mới reset bộ đếm 14 ngày (`OPEN-11`). |
| `FR-FILE-02` | Hệ thống lưu chủ sở hữu (`Owner`), tên tệp, định dạng, kích thước, thời điểm tải lên và trạng thái xóa mềm. Chủ sở hữu chỉ được xóa mềm tài liệu **trong vòng 24 giờ sau khi đăng VÀ khi chưa duyệt cấp quyền tải cho bất kỳ ai** (`OPEN-01`). |
| `FR-FILE-03` | Thành viên đang hoạt động trong phòng được phép **xem trước (`Preview`)** tài liệu ngay trên trình duyệt thông qua endpoint bảo mật kiểm tra phiên đăng nhập (không lộ URL tĩnh công khai). |
| `FR-FILE-04` | Thành viên muốn tải tệp gốc về máy phải nhấn gửi **Yêu cầu tải tài liệu (`DownloadRequest`)** tới chủ sở hữu tệp. |
| `FR-FILE-05` | Chủ sở hữu tệp nhận thông báo và có thể **Chấp thuận (`Approved`)** hoặc **Từ chối (`Rejected`)** yêu cầu tải (hoặc thu hồi `Revoked` quyền tải đã cấp). |
| `FR-FILE-06` | Hệ thống lưu toàn bộ lịch sử yêu cầu tải, quyết định của chủ sở hữu và thời điểm tải xuống thực tế. |
| `FR-FILE-07` | Ngay khi thành viên rời nhóm, hệ thống chặn mọi quyền xem trước và vô hiệu hóa toàn bộ quyền tải trên hệ thống của người đó đối với tài liệu trong phòng; các tệp người dùng đã tải hợp lệ về thiết bị cá nhân trước thời điểm rời nhóm không bị ảnh hưởng (`OPEN-05`). |

### 4.8. Lịch rảnh nhóm (`FR-TIME`)

| Mã yêu cầu | Mô tả chi tiết |
| :---: | :--- |
| `FR-TIME-01` | Thành viên trong phòng có thể đánh dấu chọn các khung thời gian rảnh trong tuần trên bảng lịch nhóm. |
| `FR-TIME-02` | Hệ thống tự động tổng hợp số lượng và danh sách thành viên rảnh theo từng ô khung giờ. |
| `FR-TIME-03` | Hệ thống làm nổi bật (highlight) các khung giờ tối ưu có nhiều thành viên rảnh chung nhất để nhóm chốt lịch học. |
| `FR-TIME-04` | Thành viên có thể cập nhật lại lịch rảnh của mình; thao tác cập nhật thực chất (có thay đổi dữ liệu, không spam liên tục) được ghi nhận là tương tác hợp lệ reset mốc 14 ngày (`OPEN-11`). |

### 4.9. Đánh giá đóng góp (`FR-RATE`)

| Mã yêu cầu | Mô tả chi tiết |
| :---: | :--- |
| `FR-RATE-01` | Hệ thống tự động thu thập 3 nhóm chỉ số hoạt động học tập của từng thành viên trong phòng: *(1) số tin nhắn thảo luận hợp lệ, (2) số tài liệu chia sẻ, (3) việc tham gia cập nhật lịch rảnh nhóm* (`OPEN-06`). |
| `FR-RATE-02` | Thành viên trong nhóm có thể gửi đánh giá đóng góp cho thành viên khác cùng nhóm theo bộ tiêu chí chuẩn (thang điểm 1–5 kèm nhận xét tùy chọn). |
| `FR-RATE-03` | Hệ thống tính điểm đóng góp tổng hợp theo trọng số cố định: **50% điểm tín hiệu hệ thống + 50% điểm trung bình đánh giá từ thành viên** (`OPEN-06`). |
| `FR-RATE-04` | Giới hạn tần suất đánh giá (ví dụ mỗi chu kỳ/tuần chỉ chấm hoặc cập nhật 1 lần cho cùng 1 đối tượng, yêu cầu thời gian tham gia tối thiểu) nhằm ngăn spam, thao túng điểm hoặc đánh giá trả đũa. |
| `FR-RATE-05` | Quyền hiển thị phân tầng: **Cá nhân** xem chi tiết điểm tổng hợp và nhãn đóng góp (ví dụ *Tích cực, Đóng góp tốt, Cần cố gắng*) của chính mình; **Trưởng nhóm & Admin** xem bảng tổng quan mức đóng góp của cả nhóm; **ẩn danh hoàn toàn người chấm điểm** giữa các thành viên (`OPEN-07`). |
| `FR-RATE-06` | Thành viên có thể gửi khiếu nại/báo cáo nếu phát hiện dấu hiệu đánh giá bất thường để Admin/Moderator kiểm tra log gốc. |

### 4.10. Báo cáo và kiểm duyệt (`FR-REPORT`)

| Mã yêu cầu | Mô tả chi tiết |
| :---: | :--- |
| `FR-REPORT-01` | Người dùng có thể gửi báo cáo vi phạm đối với: thành viên, tin nhắn chat, tài liệu, phòng học hoặc khiếu nại đánh giá đóng góp. |
| `FR-REPORT-02` | Biểu mẫu báo cáo bắt buộc có: loại đối tượng, phân loại lý do vi phạm, mô tả chi tiết và tự động gắn tag Khoa liên quan (nếu đối tượng thuộc một phòng/khoa cụ thể). |
| `FR-REPORT-03` | Hệ thống đẩy báo cáo mới (`New`) vào **hàng đợi kiểm duyệt chung hoặc theo lô (batch) được phân công** cho `Người kiểm duyệt`, hỗ trợ lọc nhanh theo tag Khoa và loại báo cáo (`OPEN-09`). |
| `FR-REPORT-04` | Người xử lý tiếp nhận (`In Review`), xem bằng chứng và cập nhật kết quả (`Resolved` hoặc `Rejected/No Violation`) kèm ghi chú xử lý. |
| `FR-REPORT-05` | Khi báo cáo vượt thẩm quyền (ví dụ cần khóa phòng cấp khoa, khóa tài khoản sinh viên, hoặc giải tán phòng), người xử lý thực hiện **Chuyển cấp (`Escalated`)** lên `Admin khoa` tương ứng hoặc `Admin trường` (`OPEN-09`). |
| `FR-REPORT-06` | Lưu vết toàn bộ lịch sử chuyển trạng thái, người chịu trách nhiệm từng bước và quyết định cuối cùng vào `ModerationAction` & `AuditLog`. |

### 4.11. Quản trị và thống kê (`FR-ADMIN`)

| Mã yêu cầu | Mô tả chi tiết |
| :---: | :--- |
| `FR-ADMIN-01` | `Admin trường` tạo/cập nhật tài khoản quản trị và gán vai trò + phạm vi Khoa cho `Admin khoa`, gán phạm vi/batch hàng đợi cho `Người kiểm duyệt`. |
| `FR-ADMIN-02` | `Admin khoa` truy cập cổng quản trị giới hạn đúng trong Khoa được giao (duyệt phòng của khoa, xem thống kê khoa, xử lý báo cáo cấp khoa) (`OPEN-08`). |
| `FR-ADMIN-03` | `Người kiểm duyệt` truy cập giao diện hàng đợi kiểm duyệt theo đúng phạm vi được phân công (`OPEN-09`). |
| `FR-ADMIN-04` | Admin tra cứu, lọc danh sách phòng theo trạng thái (`Pending Approval`, `Active`, `Full`, `Locked`, `Archived`, `Rejected`), theo Khoa, Ngành và loại phòng. |
| `FR-ADMIN-05` | Admin thực hiện phê duyệt, từ chối, chỉnh sửa, khóa, lưu trữ hoặc giải tán phòng theo đúng ma trận quyền; `Admin trường` có thêm quyền **khôi phục phòng `Archived`** trong vòng 90 ngày (`OPEN-12`). |
| `FR-ADMIN-06` | `Admin trường` khóa tạm thời hoặc mở khóa tài khoản người dùng vi phạm. |
| `FR-ADMIN-07` | Admin xem lịch sử hoạt động nhóm và dữ liệu phòng đã `Archived` theo thẩm quyền. |
| `FR-ADMIN-08` | Trang **Dashboard thống kê** hiển thị KPI cards và biểu đồ: tổng số người dùng, tổng số phòng theo trạng thái, phân bố phòng theo Khoa, tỷ lệ phòng hoạt động và chỉ số tương tác theo thời gian. |
| `FR-ADMIN-09` | Giao diện tra cứu **Nhật ký hệ thống (`AuditLog`)** theo người thực hiện, loại hành động, đối tượng và khoảng thời gian. |

### 4.12. Vòng đời phòng và cảnh báo không hoạt động (`FR-LIFE`)

| Mã yêu cầu | Mô tả chi tiết |
| :---: | :--- |
| `FR-LIFE-01` | Hệ thống cập nhật trường `last_valid_activity_at` của phòng mỗi khi phát sinh 1 trong 4 tương tác hợp lệ: *gửi tin nhắn, đăng tài liệu, cập nhật lịch rảnh có thay đổi, duyệt/thêm thành viên* (`OPEN-11`). |
| `FR-LIFE-02` | Cron job hàng ngày quét các phòng `Active`/`Full`: nếu đủ **14 ngày** không có tương tác hợp lệ, hệ thống gửi thông báo cảnh báo tới Trưởng nhóm và toàn bộ thành viên phòng. |
| `FR-LIFE-03` | Nếu trong **7 ngày tiếp theo** có phát sinh tương tác hợp lệ, bộ đếm không hoạt động được đặt lại từ đầu. Nếu hết 7 ngày (tổng 21 ngày) vẫn không có tương tác, hệ thống tự động chuyển phòng sang trạng thái `Archived`. |
| `FR-LIFE-04` | Khi phòng bị tự động chuyển sang `Archived`, hệ thống gửi thông báo cho Admin phụ trách và ghi `AuditLog`. |
| `FR-LIFE-05` | Dữ liệu phòng `Archived` được bảo toàn tối thiểu **90 ngày**; thành viên không còn truy cập được trên giao diện nhóm, nhưng Admin xem được dữ liệu lưu trữ và `Admin trường` có thể khôi phục (`Restore`) phòng về `Active` khi cần (`OPEN-12`). |

### 4.13. Video call mô phỏng (`FR-CALL`)

| Mã yêu cầu | Mô tả chi tiết |
| :---: | :--- |
| `FR-CALL-01` | Từ giao diện phòng học/khung chat, thành viên có thể nhấn mở màn hình phòng họp Video Call Demo. |
| `FR-CALL-02` | Màn hình mô phỏng trực quan các nút bật/tắt Camera, bật/tắt Microphone, Chia sẻ màn hình (Share Screen), Giơ tay phát biểu (Raise Hand) và Rời cuộc họp với hiệu ứng chuyển trạng thái mượt mà. |
| `FR-CALL-03` | Hiển thị lưới ô người tham gia mô phỏng, danh sách thành viên đang trong phiên họp và đồng hồ đếm thời lượng cuộc họp. |
| `FR-CALL-04` | Không yêu cầu kết nối WebRTC audio/video thực tế hay ghi hình lưu tệp video trong phạm vi MVP. |

---

## 5. Quy trình nghiệp vụ trọng yếu

> Sơ đồ Activity Diagram trực quan cho toàn bộ các quy trình dưới đây được đặc tả tại [`docs/diagrams/Activity_Diagrams.md`](./diagrams/Activity_Diagrams.md).

### 5.1. Quy trình tạo và phê duyệt phòng
1. Sinh viên (đã xác thực OTP, đang tham gia `< 10` nhóm) nhập thông tin phòng và tích chọn cam kết sử dụng đúng mục đích.
2. Hệ thống kiểm tra dữ liệu hợp lệ và lưu phòng ở trạng thái `Pending Approval`.
3. `Admin khoa` (thuộc khoa của phòng) hoặc `Admin trường` xem xét yêu cầu trong danh sách chờ duyệt.
4. Nếu **Từ chối**: Admin bắt buộc nhập lý do → phòng chuyển sang `Rejected` → ghi `AuditLog` & gửi thông báo cho sinh viên.
5. Nếu **Phê duyệt**: Phòng chuyển sang `Active`, người tạo được thêm vào `GroupMembership` với chức vụ `Trưởng nhóm` → ghi `AuditLog` & thông báo cho người tạo.

### 5.2. Quy trình tìm kiếm và tham gia phòng
1. Sinh viên tìm kiếm phòng `Active` hoặc mở link phòng trực tiếp.
2. Hệ thống kiểm tra điều kiện tiên quyết: tài khoản `Active` và số nhóm đang tham gia `< 10`.
3. Nếu là phòng `Private`, hệ thống kiểm tra mã phòng hoặc lời mời hợp lệ.
4. Nếu phòng còn chỗ (`Active`):
   - Trường hợp **Tắt duyệt**: Hệ thống tự động duyệt có điều kiện → thêm thành viên ngay → cập nhật sĩ số (nếu chạm trần thì chuyển phòng sang `Full`) & reset mốc tương tác 14 ngày.
   - Trường hợp **Bật duyệt**: Tạo `JoinRequest` ở trạng thái `Pending` → `Trưởng nhóm` hoặc `Phó nhóm` duyệt/từ chối → cập nhật thành viên & trạng thái phòng.

### 5.3. Quy trình phòng đầy và Danh sách chờ (Waitlist 5 người / 24h)
1. Khi phòng đạt sĩ số tối đa, hệ thống chuyển trạng thái phòng sang `Full` và ẩn khỏi kết quả tìm kiếm chung.
2. Sinh viên có link trực tiếp vẫn mở được trang thông tin phòng; nếu đang `< 10` nhóm và `Waitlist` hiện tại `< 5` người, sinh viên được đăng ký vào `Waitlist` (trạng thái `Waitlisted`, ghi nhận thứ tự `1..5`).
3. Khi có thành viên rời phòng, hệ thống lấy người đứng đầu `Waitlist`, chuyển trạng thái sang `Invited` (hoặc `Pending` xác nhận giữ chỗ), gửi thông báo và đặt hạn chót `expires_at = now + 24h`.
4. Nếu người được mời xác nhận trong vòng 24h (và vẫn `< 10` nhóm): chính thức gia nhập phòng.
5. Nếu từ chối hoặc quá 24h không phản hồi: Cron job chuyển bản ghi sang `Expired` và tự động gửi lời mời 24h cho người tiếp theo trong `Waitlist`. Nếu hết người chờ và phòng còn chỗ, phòng trở lại trạng thái `Active` và hiển thị lại trên tìm kiếm.

### 5.4. Quy trình xử lý phòng không hoạt động & lưu trữ 90 ngày
1. Hệ thống theo dõi `last_valid_activity_at` (chỉ cập nhật khi có chat, upload file, đổi lịch rảnh, hoặc thêm thành viên).
2. Cron job phát hiện đủ **14 ngày** không có tương tác hợp lệ → đánh dấu đã cảnh báo và gửi `Notification` cho cả nhóm.
3. Nếu trong **7 ngày kế tiếp** có ít nhất 1 tương tác hợp lệ → xóa cờ cảnh báo, đặt lại bộ đếm 14 ngày.
4. Nếu đủ **21 ngày** (14 + 7) vẫn không tương tác → chuyển phòng sang `Archived`, thu hồi quyền truy cập giao diện nhóm của thành viên, gửi thông báo cho Admin và lưu `AuditLog`.
5. Dữ liệu phòng `Archived` được giữ tối thiểu **90 ngày**. Nếu có khiếu nại hợp lệ, `Admin trường` thực hiện thao tác **Khôi phục (`Restore`)** đưa phòng trở lại `Active` và đặt lại mốc tương tác.

### 5.5. Quy trình xem trước, yêu cầu tải và xóa mềm tài liệu
1. Thành viên tải tệp lên phòng → các thành viên khác trong nhóm xem trước (`Preview`) trực tiếp qua trình xem bảo mật.
2. Trong 24h đầu, nếu chưa duyệt cấp tải cho ai, chủ sở hữu có thể xóa mềm (`Soft-delete`) tệp.
3. Thành viên muốn lấy tệp gốc nhấn **Yêu cầu tải** → tạo `DownloadRequest` (`Pending`) gửi chủ sở hữu.
4. Chủ sở hữu nhấn **Chấp thuận (`Approved`)** hoặc **Từ chối (`Rejected`)**.
5. Nếu được chấp thuận, người yêu cầu tải tệp qua token/endpoint có kiểm soát quyền; hệ thống ghi lịch sử tải xuống. Khi thành viên rời nhóm, mọi quyền xem/tải trên hệ thống bị cắt ngay lập tức.

### 5.6. Quy trình báo cáo vi phạm và chuyển cấp kiểm duyệt
1. Người dùng gửi báo cáo (chọn đối tượng, lý do, mô tả) → tạo `Report` (`New`) gắn tag Khoa & loại vi phạm.
2. `Người kiểm duyệt` nhận báo cáo từ hàng đợi (`In Review`), kiểm tra nội dung/lịch sử liên quan.
3. Nếu nằm trong thẩm quyền (nhắc nhở, ẩn nội dung vi phạm rõ ràng theo quy chế, hoặc bác bỏ báo cáo sai): cập nhật `Resolved` hoặc `Rejected/No Violation`.
4. Nếu vượt thẩm quyền: nhấn **Chuyển cấp (`Escalated`)** kèm ghi chú phân tích gửi lên `Admin khoa` hoặc `Admin trường` để ra quyết định khóa phòng, giải tán phòng hoặc khóa tài khoản.

---

## 6. Trạng thái dữ liệu chính thức (v0.3)

| Đối tượng | Tập trạng thái chuẩn | Quy tắc chuyển trạng thái nổi bật (v0.3) |
| :--- | :--- | :--- |
| **Phòng (`Group`)** | `Pending Approval`, `Active`, `Full`, `Locked`, `Archived`, `Rejected` | `Pending Approval` → `Active` / `Rejected` (Admin khoa/trường); `Active` ↔ `Full` (theo sĩ số & waitlist); `Active`/`Full` → `Locked` ↔ `Active`; `Active`/`Full`/`Locked` → `Archived` (giải tán hoặc 14+7 ngày không tương tác); **`Archived` → `Active` (chỉ Admin trường khôi phục trong 90 ngày)**. |
| **Yêu cầu tham gia & Waitlist (`JoinRequest`)** | `Pending`, `Waitlisted`, `Invited`, `Approved`, `Rejected`, `Cancelled`, `Expired` | Bổ sung trạng thái trung gian `Invited` (đang giữ chỗ 24h từ `Waitlisted`); quá 24h không nhận chỗ chuyển sang `Expired`. |
| **Yêu cầu tải tài liệu (`DownloadRequest`)** | `Pending`, `Approved`, `Rejected`, `Revoked`, `Expired` | Tự động vô hiệu (`Revoked`/`Expired`) nếu người yêu cầu rời khỏi nhóm. |
| **Báo cáo (`Report`)** | `New`, `In Review`, `Escalated`, `Resolved`, `Rejected` (`No Violation`) | `In Review` → `Escalated` khi chuyển từ Moderator lên Admin khoa / Admin trường. |
| **Tài khoản (`User`)** | `Pending Verification`, `Active`, `Temporarily Suspended`, `Disabled` | Chỉ `Active` mới đăng nhập và thao tác được các API nghiệp vụ. |
| **Cuộc họp demo (`MeetingSession`)** | `Scheduled`, `In Progress (Simulated)`, `Ended` | Phục vụ lưu vết phiên họp mô phỏng và hiển thị trạng thái trong phòng. |

---

## 7. Mô hình dữ liệu sơ bộ (18 Thực thể chuẩn cho ERD & Migration)

| STT | Thực thể | Vai trò dữ liệu chính & Ghi chú cập nhật v0.3 |
| :---: | :--- | :--- |
| 1 | `User` | Tài khoản, email trường, password hash, trạng thái xác thực OTP/khóa, vai trò hệ thống. |
| 2 | `StudentProfile` | MSSV (sinh viên tự khai báo), Khoa/Ngành, năm học, giới thiệu, cài đặt quyền riêng tư. |
| 3 | `Department` (`Faculty`) | Danh mục Khoa, Ngành, mã khoa phục vụ phân quyền phạm vi cho `Admin khoa` và gắn tag phòng/báo cáo. |
| 4 | `RolePermission` / `AdminScope` | Phân quyền hệ thống và bảng gán phạm vi Khoa/hàng đợi cho `Admin khoa` & `Moderator`. |
| 5 | `Group` | Thông tin phòng, khoa, loại, chế độ riêng tư, mã mời, bật/tắt duyệt, giới hạn thành viên, `last_valid_activity_at`, `warned_inactive_at`, `archived_at`, trạng thái. |
| 6 | `GroupMembership` | Quan hệ User–Group, chức vụ nội bộ (`LEADER`, `DEPUTY`, `MEMBER`), trạng thái (`ACTIVE`, `LEFT`), `joined_at`, `left_at`. |
| 7 | `JoinRequest` (`Waitlist`) | Yêu cầu xin vào phòng & hàng đợi chờ (tối đa 5 slot `Waitlisted`), thứ tự chờ, `invited_at`, `expires_at` (+24h), trạng thái. |
| 8 | `Message` | Tin nhắn phòng chat, người gửi, `created_at`, `is_deleted` (soft-delete trong 15 phút), `deleted_at`. |
| 9 | `File` | Metadata tệp tải lên, chủ sở hữu, đường dẫn lưu trữ nội bộ (private storage key), kích thước, `is_deleted` (soft-delete trong 24h nếu chưa có `Approved` download). |
| 10 | `DownloadRequest` | Yêu cầu xin tải tệp, người yêu cầu, quyết định của chủ sở hữu, thời điểm duyệt và lịch sử tải. |
| 11 | `AvailabilitySlot` | Lịch rảnh theo thứ/khung giờ của từng thành viên trong phòng. |
| 12 | `ContributionMetric` | Chỉ số hệ thống tổng hợp theo thành viên–phòng (số tin nhắn hợp lệ, số tệp chia sẻ, tham gia lịch rảnh) chiếm **50% trọng số**. |
| 13 | `MemberReview` | Điểm & nhận xét đánh giá giữa các thành viên cùng phòng (chiếm **50% trọng số**; ẩn danh `reviewer_id` trên API trả về cho thành viên). |
| 14 | `Report` | Báo cáo vi phạm/khiếu nại, loại đối tượng, ID đối tượng, tag Khoa, cấp xử lý hiện tại, trạng thái. |
| 15 | `ModerationAction` | Lịch sử các bước xử lý, ghi chú kiểm duyệt, hành động chuyển cấp (`Escalated`) và người thực hiện. |
| 16 | `MeetingSession` | Dữ liệu phiên gọi Video Call mô phỏng của phòng. |
| 17 | `Notification` | Thông báo trong hệ thống (duyệt phòng, mời giữ chỗ waitlist 24h, yêu cầu tải file, cảnh báo 14 ngày không hoạt động, kết quả báo cáo...). |
| 18 | `AuditLog` | Nhật ký bất biến ghi nhận mọi hành động quản trị & thay đổi trạng thái trọng yếu trên toàn hệ thống. |

---

## 8. Yêu cầu phi chức năng (Non-Functional Requirements)

| Mã | Yêu cầu phi chức năng |
| :---: | :--- |
| `NFR-SEC-01` | Mật khẩu bắt buộc băm an toàn (`bcrypt` / `argon2`); mã OTP lưu dạng băm/TTL ngắn, giới hạn số lần nhập sai và chống brute-force. |
| `NFR-SEC-02` | Mọi kiểm tra phân quyền (RBAC hệ thống, phạm vi Khoa của Admin khoa, tư cách thành viên `ACTIVE` trong nhóm, thời hạn 15p/24h, giới hạn 10 nhóm) phải thực thi chặt chẽ ở **Backend API**, tuyệt đối không chỉ ẩn nút ở Frontend. |
| `NFR-SEC-03` | Tệp tải lên phải kiểm tra MIME type, phần mở rộng và kích thước tối đa; lưu ngoài thư mục public tĩnh; xem trước và tải xuống bắt buộc đi qua API kiểm tra quyền/signed token ngắn hạn. |
| `NFR-SEC-04` | Bảo vệ dữ liệu cá nhân (MSSV, email) theo cài đặt quyền riêng tư; API đánh giá đóng góp tuyệt đối không trả về danh tính người chấm cho các thành viên thường. |
| `NFR-PRIV-01` | Chỉ thu thập dữ liệu phục vụ học tập; thực hiện cơ chế soft-delete có kiểm soát và chính sách lưu trữ phòng `Archived` tối thiểu 90 ngày. |
| `NFR-AUD-01` | 100% thao tác quản trị (duyệt/từ chối/khóa/giải tán/khôi phục phòng, khóa tài khoản, phân quyền, xử lý báo cáo) phải sinh bản ghi `AuditLog`. |
| `NFR-USAB-01` | Giao diện Web Desktop rõ ràng, đồng bộ Design System, hỗ trợ chuyển đổi mượt mà **Light Mode & Dark Mode**. |
| `NFR-REL-01` | Xử lý lỗi và race-condition an toàn (đặc biệt khi tranh chấp slot cuối cùng của phòng hoặc chuyển lượt Waitlist 24h bằng database transaction). |
| `NFR-SCALE-01` | Kiến trúc hướng đến quy mô MVP rõ ràng, dễ triển khai, dễ bảo trì cho nhóm 10 thành viên (Modular Monolith REST API + SPA Frontend). |
| `NFR-BACKUP-01` | Có script Seed Data đầy đủ 5 vai trò hệ thống + kịch bản backup và restore cơ sở dữ liệu phục vụ buổi bảo vệ/demo. |

---

## 9. Tiêu chí nghiệm thu chính thức (Acceptance Criteria — v0.3)

| Mã AC | Tiêu chí nghiệm thu chuẩn hóa |
| :---: | :--- |
| **AC-01** | Chỉ người dùng sử dụng email thuộc whitelist domain trường mới nhận được OTP, tự khai báo MSSV/Khoa và hoàn tất kích hoạt tài khoản. |
| **AC-02** | Tài khoản chưa xác thực OTP (`Pending Verification`) hoặc đang bị khóa không thể đăng nhập hay gọi các API yêu cầu xác thực. |
| **AC-03** | Sinh viên đang có **10 nhóm hoạt động** bị hệ thống chặn không cho tạo thêm phòng, không cho xin tham gia nhóm thứ 11 và không cho đăng ký thêm Waitlist. |
| **AC-04** | Phòng mới do sinh viên tạo ở trạng thái `Pending Approval`, không hiển thị trên tìm kiếm cho đến khi được `Admin khoa` (đúng khoa) hoặc `Admin trường` phê duyệt. Từ chối bắt buộc có lý do. |
| **AC-05** | Khi phòng đạt giới hạn thành viên (`Full`), phòng tự động ẩn khỏi kết quả tìm kiếm chung nhưng người dùng mở qua **link trực tiếp** vẫn đăng ký được vào `Waitlist` (tối đa **5 người**); khi có chỗ trống, người đầu hàng đợi được giữ chỗ **24 giờ** trước khi tự động chuyển lượt. |
| **AC-06** | Khi chế độ duyệt bật, chỉ `Trưởng nhóm` hoặc `Phó nhóm` mới duyệt/từ chối được yêu cầu. Khi chế độ duyệt tắt, hệ thống chỉ tự động duyệt nếu thỏa đủ điều kiện (phòng Active, còn chỗ, user `< 10` nhóm, đúng mã phòng riêng). |
| **AC-07** | Khi `Trưởng nhóm` rời phòng, hệ thống thực thi đúng thứ tự kế nhiệm: người được chỉ định → `Phó nhóm` → thành viên tham gia lâu nhất; đồng thời người vừa rời nhóm bị **thu hồi ngay lập tức** quyền xem phòng, chat và tài liệu. |
| **AC-08** | Thành viên trong nhóm xem trước (`Preview`) được tài liệu nhưng không thể tải tệp gốc nếu chưa được chủ sở hữu duyệt yêu cầu tải. Tin nhắn chỉ xóa mềm được trong **15 phút**, tài liệu chỉ xóa mềm được trong **24 giờ** (khi chưa duyệt tải cho ai). |
| **AC-09** | Phòng không có tương tác hợp lệ được cảnh báo ở ngày thứ **14** và tự động chuyển sang `Archived` sau **+7 ngày** (hoặc khi bị giải tán); thành viên bị chặn truy cập, Admin xem được dữ liệu lưu trữ (giữ tối thiểu **90 ngày**) và `Admin trường` khôi phục lại được phòng. |
| **AC-10** | `Admin khoa` phê duyệt/quản lý được phòng và báo cáo thuộc đúng Khoa được phân công, nhưng bị chặn hoàn toàn (`403 Forbidden`) khi thao tác sang Khoa khác. |
| **AC-11** | `Người kiểm duyệt` chỉ xử lý được các báo cáo trong hàng đợi/phạm vi được giao và thực hiện chuyển cấp (`Escalated`) thành công lên `Admin khoa` hoặc `Admin trường`. |
| **AC-12** | Màn hình Video Call Demo mở được từ phòng học, tương tác mượt các trạng thái mô phỏng (camera, mic, chia sẻ màn hình, giơ tay, danh sách thành viên, đồng hồ phiên họp) trên cả Light/Dark Mode mà không cần media thực tế. |

---

## 10. Ngoài phạm vi MVP (Out of Scope)
- Truyền tải luồng âm thanh/hình ảnh thời gian thực (WebRTC/SFU) và ghi hình lưu trữ video cuộc họp.
- Chống chụp màn hình vật lý hoặc quay lại màn hình bằng thiết bị ngoài khi xem trước tài liệu.
- Ứng dụng di động gốc (Native iOS/Android).
- Kết nối đồng bộ hai chiều với hệ thống quản lý đào tạo/portal thật của trường (sử dụng cơ chế whitelist domain + OTP + tự nhập MSSV/Khoa trong MVP).
- Các tính năng mạng xã hội ngoài mục đích học tập (newsfeed giải trí, kết bạn đại trà, livestream...).

---

## 11. Rủi ro và giải pháp kiểm soát kỹ thuật
- **Tranh chấp chỗ trống cuối cùng (Race Condition):** Sử dụng Database Transaction / Row-level locking khi duyệt thành viên cuối cùng hoặc khi người trong Waitlist xác nhận lời mời 24h.
- **Thao túng hoặc trả đũa trong đánh giá 50/50:** Khóa ẩn danh người chấm ở tầng API Serializer, giới hạn tần suất chấm điểm và cho phép gửi báo cáo khiếu nại điểm bất thường.
- **Lộ đường dẫn tệp riêng tư:** Không phục vụ thư mục upload qua static web server công khai; bắt buộc stream hoặc cấp signed URL ngắn hạn qua Backend sau khi kiểm tra `GroupMembership` (`ACTIVE`) và trạng thái `DownloadRequest` (`Approved`).
- **Spam thao tác giả để né mốc 14 ngày:** Chỉ cập nhật `last_valid_activity_at` trên 4 nghiệp vụ thực chất đã chốt ở `OPEN-11`, kết hợp rate-limit chống spam tin nhắn/lịch rảnh lặp.

---

## 12. Bảng tổng hợp 12 quyết định nghiệp vụ đã chốt (CLOSED)

| Mã OPEN | Chủ đề nghiệp vụ | Quyết định chính thức (SRS v0.3) | Ghi chú triển khai kỹ thuật | Trạng thái |
| :---: | :--- | :--- | :--- | :---: |
| **OPEN-01** | Thời hạn xóa nội dung sau khi gửi | **Tin nhắn:** 15 phút.<br>**Tài liệu:** 24 giờ (và chưa có người được duyệt quyền tải). | Thực hiện `Soft-delete` trên UI; giữ nguyên bản ghi & metadata trong CSDL phục vụ kiểm duyệt và `AuditLog`. | **ĐÃ CHỐT** |
| **OPEN-02** | Danh sách chờ & thời gian giữ chỗ | **Sĩ số chờ tối đa:** 5 người/phòng.<br>**Thời gian giữ chỗ:** 24 giờ từ lúc gửi lời mời. | Cron job quét các lời mời quá 24h chuyển sang `Expired` và tự động mời người kế tiếp trong hàng đợi. | **ĐÃ CHỐT** |
| **OPEN-03** | Truy cập phòng đầy qua link trực tiếp | **Cho phép** mở trang chi tiết phòng qua link trực tiếp để đăng ký vào Danh sách chờ. | Phòng `Full` vẫn ẩn khỏi tìm kiếm chung; kiểm tra user `< 10` nhóm hoạt động trước khi cho vào Waitlist. | **ĐÃ CHỐT** |
| **OPEN-04** | Tắt chế độ duyệt thành viên | **Tự động duyệt có điều kiện** (không duyệt mù). | Backend kiểm tra đủ 4 điều kiện: phòng `Active`, còn chỗ, user `< 10` nhóm, đúng mã/lời mời (nếu phòng `Private`). | **ĐÃ CHỐT** |
| **OPEN-05** | Quyền truy cập sau khi rời nhóm | **Thu hồi ngay lập tức** quyền xem phòng, chat và tài liệu trên hệ thống khi rời nhóm. | Không tác động tới các tệp người dùng đã được chủ sở hữu duyệt tải và lưu về máy cá nhân trước khi rời. | **ĐÃ CHỐT** |
| **OPEN-06** | Công thức đánh giá đóng góp | **50% tín hiệu hệ thống + 50% đánh giá thành viên.** | Tín hiệu hệ thống gồm: tin nhắn hợp lệ, tài liệu chia sẻ, và tham gia cập nhật lịch rảnh nhóm. | **ĐÃ CHỐT** |
| **OPEN-07** | Quyền xem điểm/đánh giá chi tiết | **Cá nhân** xem điểm/nhãn của mình; **Trưởng nhóm & Admin** xem mức tổng quan nhóm. | **Ẩn danh** người đánh giá chi tiết giữa các thành viên trên API response để tránh trả đũa. | **ĐÃ CHỐT** |
| **OPEN-08** | Quyền duyệt phòng của Admin khoa | **Admin khoa được quyền phê duyệt / từ chối** các phòng thuộc Khoa mình quản lý. | Đồng thẩm quyền với `Admin trường` trong phạm vi khoa được phân công; khi từ chối bắt buộc nhập lý do. | **ĐÃ CHỐT** |
| **OPEN-09** | Phân công Người kiểm duyệt | Phân công theo **hàng đợi chung / batch được giao**, có gắn **tag Khoa & loại báo cáo**. | Hỗ trợ nút **Chuyển cấp (`Escalated`)** lên `Admin khoa` hoặc `Admin trường` khi vượt thẩm quyền. | **ĐÃ CHỐT** |
| **OPEN-10** | Dữ liệu email/MSSV & nguồn trường | Xác thực bằng **whitelist domain email trường + OTP**; sinh viên **tự nhập MSSV & Khoa**. | Loại bỏ sự phụ thuộc vào API đào tạo của nhà trường trong giai đoạn demo MVP. | **ĐÃ CHỐT** |
| **OPEN-11** | Tương tác hợp lệ reset mốc 14 ngày | Gồm 4 hành động: **gửi tin nhắn, đăng tài liệu, cập nhật lịch rảnh, duyệt/thêm thành viên**. | Bỏ qua hành động chỉ mở xem trang (`GET`) hoặc spam thao tác lặp liên tục không đổi dữ liệu. | **ĐÃ CHỐT** |
| **OPEN-12** | Thời gian lưu trữ & khôi phục nhóm | Lưu trữ tối thiểu **90 ngày**; **Admin trường có quyền khôi phục (`Restore`)** phòng. | Thành viên bị chặn truy cập phòng `Archived`; tính năng khôi phục dùng khi giải quyết khiếu nại hợp lệ. | **ĐÃ CHỐT** |
