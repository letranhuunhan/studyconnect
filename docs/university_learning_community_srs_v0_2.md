# STUDYCONNECT
## SOFTWARE REQUIREMENTS SPECIFICATION
**Đặc tả yêu cầu phần mềm – Phiên bản 0.2**  
*Cập nhật theo quyết định nghiệp vụ vòng 2*

---

## Quản lý tài liệu

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Tên sản phẩm** | studyconnect |
| **Loại tài liệu** | Software Requirements Specification (SRS) – bản làm việc |
| **Phiên bản** | 0.2 |
| **Trạng thái** | Draft – cần xác nhận các mục còn mở |
| **Phạm vi** | Website cộng đồng học tập nội bộ một trường đại học |
| **Đối tượng đọc** | Chủ sản phẩm, BA, UI/UX Designer, Developer, Tester và đại diện nhà trường |

### Lịch sử phiên bản

| Phiên bản | Nội dung |
| :--- | :--- |
| **0.1** | Tổng hợp ý tưởng ban đầu, nhóm người dùng và các module chức năng. |
| **0.2** | Bổ sung quyết định vòng 2: giới hạn 10 nhóm, danh sách chờ, thời hạn xóa nội dung, đánh giá kết hợp, lưu trữ nhóm, video call mô phỏng và ba cấp quản trị. |

---

## 1. Giới thiệu

### 1.1. Mục đích tài liệu
Tài liệu xác định phạm vi, vai trò, quy tắc nghiệp vụ, yêu cầu chức năng, yêu cầu phi chức năng và tiêu chí nghiệm thu sơ bộ cho website **University Learning Community**. Đây là cơ sở để tiếp tục thiết kế Use Case, Activity Diagram, ERD, kiến trúc hệ thống, giao diện và kế hoạch kiểm thử.

### 1.2. Mô tả sản phẩm
**University Learning Community** là website nội bộ của một trường đại học, cho phép sinh viên tìm kiếm và tham gia các nhóm học tập, trao đổi qua chat, chia sẻ tài liệu, thống nhất thời gian học và hỗ trợ lẫn nhau. Nhà trường quản lý hệ thống thông qua các cấp quản trị, phê duyệt phòng và xử lý vi phạm.

### 1.3. Mục tiêu
* Kết nối sinh viên khác lớp, khác khóa và khác ngành có nhu cầu học tập tương đồng.
* Tạo không gian học tập nhóm được tổ chức và kiểm soát.
* Khuyến khích đóng góp tích cực và xây dựng độ tin cậy của thành viên.
* Cung cấp công cụ quản trị, kiểm duyệt và thống kê cho nhà trường.

### 1.4. Phạm vi phiên bản demo
Phiên bản đầu phục vụ demo với số lượng người dùng nhỏ. Video call chỉ cần mô phỏng giao diện và luồng tương tác; không yêu cầu triển khai truyền tải âm thanh/video thực tế trong MVP. Các chức năng nền tảng như xác thực, quản lý phòng, phê duyệt, tham gia nhóm, chat và quản trị cần được ưu tiên.

---

## 2. Người dùng và phân quyền

| Vai trò | Phạm vi quyền dự kiến |
| :--- | :--- |
| **Sinh viên** | Đăng ký/đăng nhập; quản lý hồ sơ; tìm kiếm phòng; gửi yêu cầu tham gia; chat; xem tài liệu; yêu cầu tải; đăng ký giờ rảnh; báo cáo; đánh giá đóng góp. |
| **Trưởng nhóm** | Quyền sinh viên trong nhóm; quản lý thông tin nhóm; bật/tắt duyệt thành viên; duyệt thành viên; bổ nhiệm phó nhóm; chuyển giao trưởng nhóm; quản lý nội dung và tài liệu thuộc quyền sở hữu. |
| **Admin trường** | Toàn quyền quản trị; quản lý admin khoa/người kiểm duyệt; xem toàn bộ phòng và tài khoản; phê duyệt, khóa, lưu trữ hoặc giải tán phòng; cấu hình chính sách toàn hệ thống; xem báo cáo và thống kê. |
| **Admin khoa** | Quản lý các phòng và báo cáo thuộc khoa được phân công; xem hoạt động trong phạm vi khoa; xử lý hoặc chuyển cấp các trường hợp vượt quyền. |
| **Người kiểm duyệt** | Xem và xử lý hàng đợi báo cáo/nội dung theo phạm vi được giao; ghi nhận kết quả; không mặc nhiên có quyền thay đổi cấu hình hệ thống hoặc quản lý tài khoản quản trị. |

> **Lưu ý:** Phó nhóm là chức vụ nội bộ trong một phòng, không phải vai trò hệ thống độc lập. Một người dùng có thể giữ chức vụ khác nhau ở các nhóm khác nhau. Giảng viên nếu đăng ký bằng email trường sẽ sử dụng quyền người dùng thông thường, trừ khi nhà trường cấp quyền quản trị riêng.

### 2.1. Nguyên tắc phân quyền
* Áp dụng nguyên tắc quyền tối thiểu: mỗi vai trò chỉ được thực hiện các thao tác cần thiết.
* Admin khoa chỉ thao tác trong phạm vi khoa được phân công, trừ khi Admin trường cấp quyền khác.
* Người kiểm duyệt chỉ xử lý các nội dung/báo cáo được giao.
* Các hành động quản trị quan trọng phải lưu nhật ký: người thực hiện, thời gian, đối tượng, hành động và lý do.
* Cần có cơ chế chuyển cấp (*escalation*) khi báo cáo vượt thẩm quyền.

---

## 3. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| :--- | :--- |
| **BR-01** | Chỉ email thuộc danh sách domain do nhà trường cấu hình mới được đăng ký. |
| **BR-02** | Người dùng phải xác thực email bằng OTP trước khi hoàn tất đăng ký. |
| **BR-03** | Hệ thống giới hạn mỗi sinh viên tham gia tối đa 10 nhóm đang hoạt động đồng thời. |
| **BR-04** | Mọi phòng do sinh viên tạo phải được nhà trường phê duyệt trước khi hoạt động. |
| **BR-05** | Phòng công khai và riêng tư đều phải qua phê duyệt. |
| **BR-06** | Người tạo phòng mặc định là trưởng nhóm. |
| **BR-07** | Khi phòng đạt giới hạn thành viên, phòng bị ẩn khỏi kết quả tìm kiếm và mở danh sách chờ. |
| **BR-08** | Danh sách chờ có giới hạn mục tiêu 2–5 người; giá trị cụ thể cần được cấu hình/chốt. |
| **BR-09** | Trưởng nhóm có quyền bật/tắt chế độ duyệt thành viên; khi bật, trưởng nhóm hoặc phó nhóm được duyệt. |
| **BR-10** | Khi trưởng nhóm rời phòng: hệ thống yêu cầu chọn người kế nhiệm; nếu bỏ qua thì chọn phó nhóm; nếu không có phó nhóm thì chọn thành viên tham gia lâu nhất. |
| **BR-11** | Thành viên chỉ được xóa nội dung do mình tạo trong một khoảng thời gian nhất định; thời hạn cụ thể cần được cấu hình. |
| **BR-12** | Sau 14 ngày không có tương tác, hệ thống cảnh báo nhóm; sau 7 ngày tiếp theo vẫn không hoạt động, nhóm chuyển sang trạng thái lưu trữ/giải tán và thông báo admin. |
| **BR-13** | Nhóm bị nhà trường giải tán phải được lưu trữ; thành viên không còn truy cập nhưng admin có quyền xem theo chính sách. |
| **BR-14** | Tài liệu trong nhóm được phép xem trước bởi thành viên; tải xuống cần chủ sở hữu chấp thuận. |
| **BR-15** | Đánh giá đóng góp kết hợp tín hiệu hệ thống và đánh giá từ thành viên. |
| **BR-16** | Video call trong MVP chỉ mô phỏng giao diện, không yêu cầu kết nối media thực tế. |
| **BR-17** | Các thao tác tạo, xóa/giải tán phòng cần được ghi nhận và thông báo cho admin. |

---

## 4. Yêu cầu chức năng

### 4.1. Xác thực và tài khoản

| Mã yêu cầu | Mô tả |
| :--- | :--- |
| **FR-AUTH-01** | Hệ thống cho phép người dùng đăng ký bằng email trường thuộc domain được cấu hình. |
| **FR-AUTH-02** | Hệ thống gửi OTP đến email để xác thực. |
| **FR-AUTH-03** | OTP phải có thời hạn, giới hạn số lần nhập và giới hạn gửi lại để chống lạm dụng. |
| **FR-AUTH-04** | Hệ thống cho phép đăng nhập và đăng xuất bằng tài khoản đã xác thực. |
| **FR-AUTH-05** | Hệ thống lưu hồ sơ người dùng và các thông tin sinh viên được phép thu thập. |
| **FR-AUTH-06** | Hệ thống cho phép admin khóa/mở khóa tài khoản theo thẩm quyền. |

### 4.2. Hồ sơ và tìm kiếm sinh viên

| Mã yêu cầu | Mô tả |
| :--- | :--- |
| **FR-PROFILE-01** | Người dùng có trang hồ sơ cá nhân. |
| **FR-PROFILE-02** | Người dùng có thể cập nhật các trường thông tin được cho phép. |
| **FR-PROFILE-03** | Hệ thống chỉ hiển thị thông tin cá nhân theo chính sách quyền riêng tư. |
| **FR-PROFILE-04** | Có thể xem hồ sơ thành viên trong phạm vi phù hợp để hỗ trợ quyết định tham gia nhóm. |

### 4.3. Tạo và quản lý phòng

| Mã yêu cầu | Mô tả |
| :--- | :--- |
| **FR-GROUP-01** | Sinh viên gửi yêu cầu tạo phòng với tên, mô tả, loại phòng, khoa/ngành, mục đích, chế độ riêng tư, quy mô và thời hạn. |
| **FR-GROUP-02** | Người tạo phải xác nhận cam kết sử dụng phòng đúng mục đích. |
| **FR-GROUP-03** | Phòng mới có trạng thái Chờ phê duyệt và chưa được tham gia trước khi duyệt. |
| **FR-GROUP-04** | Admin có thể phê duyệt hoặc từ chối phòng; khi từ chối phải ghi lý do. |
| **FR-GROUP-05** | Admin trường có thể tạo phòng trực tiếp. |
| **FR-GROUP-06** | Trưởng nhóm có thể chỉnh sửa thông tin phòng trong phạm vi được phép. |
| **FR-GROUP-07** | Admin có thể khóa, giải tán hoặc lưu trữ phòng và ghi lý do. |
| **FR-GROUP-08** | Hệ thống hỗ trợ phòng công khai và riêng tư; phòng riêng có thể sử dụng mã/mật khẩu hoặc lời mời. |
| **FR-GROUP-09** | Hệ thống hỗ trợ quy mô nhóm nhỏ 5–10 và phòng lớn 10–30; admin có thể cấu hình giới hạn cụ thể. |
| **FR-GROUP-10** | Khi phòng đầy, hệ thống ẩn phòng khỏi tìm kiếm và mở danh sách chờ. |
| **FR-GROUP-11** | Hệ thống hỗ trợ thời hạn cụ thể hoặc không thời hạn. |
| **FR-GROUP-12** | Hệ thống ghi nhận các sự kiện tạo, chỉnh sửa, khóa, giải tán và lưu trữ phòng. |

### 4.4. Tìm kiếm và tham gia phòng

| Mã yêu cầu | Mô tả |
| :--- | :--- |
| **FR-JOIN-01** | Người dùng tìm phòng theo môn học, khoa, ngành và loại phòng. |
| **FR-JOIN-02** | Người dùng xem thông tin phòng trước khi gửi yêu cầu tham gia. |
| **FR-JOIN-03** | Hệ thống kiểm tra giới hạn tối đa 10 nhóm đang hoạt động của người dùng. |
| **FR-JOIN-04** | Hệ thống kiểm tra trạng thái phòng và số chỗ trước khi nhận yêu cầu. |
| **FR-JOIN-05** | Trưởng nhóm có thể bật/tắt chế độ duyệt thành viên. |
| **FR-JOIN-06** | Khi bật duyệt, trưởng nhóm hoặc phó nhóm có thể chấp thuận/từ chối yêu cầu. |
| **FR-JOIN-07** | Khi tắt duyệt, hệ thống tự động chấp thuận nếu người dùng đủ điều kiện và phòng còn chỗ. |
| **FR-JOIN-08** | Khi phòng đầy, người dùng có thể đăng ký danh sách chờ; hệ thống ghi thứ tự chờ. |
| **FR-JOIN-09** | Khi có chỗ trống, hệ thống xử lý mời người tiếp theo trong danh sách chờ theo quy tắc được cấu hình. |

### 4.5. Quản lý thành viên và chức vụ nhóm

| Mã yêu cầu | Mô tả |
| :--- | :--- |
| **FR-MEMBER-01** | Trưởng nhóm có thể bổ nhiệm hoặc thay đổi phó nhóm. |
| **FR-MEMBER-02** | Trưởng nhóm có thể chuyển quyền trưởng nhóm cho thành viên khác. |
| **FR-MEMBER-03** | Khi trưởng nhóm rời nhóm, hệ thống thực hiện quy tắc kế nhiệm BR-10. |
| **FR-MEMBER-04** | Thành viên có thể chủ động rời nhóm. |
| **FR-MEMBER-05** | Hệ thống cập nhật số lượng thành viên và danh sách chờ khi có người rời nhóm. |
| **FR-MEMBER-06** | Thành viên có thể yêu cầu xóa nội dung do mình tạo trong thời hạn cấu hình. |

### 4.6. Chat nhóm

| Mã yêu cầu | Mô tả |
| :--- | :--- |
| **FR-CHAT-01** | Thành viên phòng có thể gửi và nhận tin nhắn trong phòng. |
| **FR-CHAT-02** | Hệ thống hiển thị người gửi và thời điểm gửi. |
| **FR-CHAT-03** | Hệ thống lưu lịch sử chat theo phòng. |
| **FR-CHAT-04** | Người dùng có thể xóa nội dung do mình tạo trong thời hạn được cấu hình. |
| **FR-CHAT-05** | Admin/người kiểm duyệt được truy cập nội dung khi có căn cứ và quyền phù hợp để xử lý báo cáo. |

### 4.7. Tài liệu

| Mã yêu cầu | Mô tả |
| :--- | :--- |
| **FR-FILE-01** | Thành viên có thể tải tài liệu lên phòng. |
| **FR-FILE-02** | Hệ thống lưu chủ sở hữu, tên, loại, kích thước, thời điểm tải lên và trạng thái tài liệu. |
| **FR-FILE-03** | Thành viên trong phòng có thể xem trước tài liệu theo quyền được cấp. |
| **FR-FILE-04** | Người muốn tải tài liệu phải gửi yêu cầu đến chủ sở hữu. |
| **FR-FILE-05** | Chủ sở hữu có thể chấp thuận hoặc từ chối yêu cầu tải. |
| **FR-FILE-06** | Hệ thống ghi nhận lịch sử yêu cầu và quyết định cấp quyền tải. |
| **FR-FILE-07** | Khi người dùng rời nhóm, quyền truy cập tài liệu được xử lý theo chính sách thành viên đã rời. |

### 4.8. Lịch rảnh nhóm

| Mã yêu cầu | Mô tả |
| :--- | :--- |
| **FR-TIME-01** | Thành viên có thể chọn các khung thời gian rảnh. |
| **FR-TIME-02** | Hệ thống tổng hợp số thành viên rảnh theo từng khung giờ. |
| **FR-TIME-03** | Hệ thống hiển thị các khung giờ có nhiều thành viên rảnh nhất. |
| **FR-TIME-04** | Thành viên có thể cập nhật lựa chọn thời gian rảnh. |

### 4.9. Đánh giá đóng góp

| Mã yêu cầu | Mô tả |
| :--- | :--- |
| **FR-RATE-01** | Hệ thống ghi nhận các chỉ số hoạt động học tập phù hợp. |
| **FR-RATE-02** | Thành viên có thể đánh giá đóng góp của thành viên khác theo tiêu chí được định nghĩa. |
| **FR-RATE-03** | Hệ thống kết hợp điểm/thông tin do hệ thống ghi nhận với đánh giá cộng đồng. |
| **FR-RATE-04** | Hệ thống cần hạn chế đánh giá lặp, đánh giá trả đũa hoặc thao túng. |
| **FR-RATE-05** | Người dùng có thể xem kết quả/nhãn đóng góp theo chính sách hiển thị. |
| **FR-RATE-06** | Cần có cơ chế báo cáo hoặc khiếu nại đánh giá không phù hợp. |

### 4.10. Báo cáo và kiểm duyệt

| Mã yêu cầu | Mô tả |
| :--- | :--- |
| **FR-REPORT-01** | Người dùng có thể báo cáo thành viên, tin nhắn, tài liệu hoặc phòng. |
| **FR-REPORT-02** | Báo cáo có lý do, mô tả và đối tượng bị báo cáo. |
| **FR-REPORT-03** | Hệ thống tạo hàng đợi báo cáo cho người có quyền xử lý. |
| **FR-REPORT-04** | Người xử lý có thể cập nhật trạng thái, kết quả và ghi chú. |
| **FR-REPORT-05** | Báo cáo vượt thẩm quyền có thể chuyển Admin khoa hoặc Admin trường. |
| **FR-REPORT-06** | Hệ thống lưu lịch sử xử lý và người chịu trách nhiệm. |

### 4.11. Quản trị và thống kê

| Mã yêu cầu | Mô tả |
| :--- | :--- |
| **FR-ADMIN-01** | Admin trường quản lý tài khoản quản trị và phân công phạm vi. |
| **FR-ADMIN-02** | Admin khoa xem và quản lý dữ liệu trong phạm vi khoa được giao. |
| **FR-ADMIN-03** | Người kiểm duyệt xử lý báo cáo/nội dung được phân công. |
| **FR-ADMIN-04** | Admin có thể xem danh sách phòng theo trạng thái, khoa, ngành và loại. |
| **FR-ADMIN-05** | Admin có thể phê duyệt, chỉnh sửa, khóa, lưu trữ hoặc giải tán phòng theo quyền. |
| **FR-ADMIN-06** | Admin có thể khóa tạm thời tài khoản vi phạm. |
| **FR-ADMIN-07** | Admin có thể xem lịch sử hoạt động nhóm theo quyền. |
| **FR-ADMIN-08** | Dashboard thống kê số người dùng, số phòng, phòng hoạt động và chỉ số tương tác. |
| **FR-ADMIN-09** | Hệ thống lưu nhật ký các hành động quản trị quan trọng. |

### 4.12. Vòng đời phòng và cảnh báo không hoạt động

| Mã yêu cầu | Mô tả |
| :--- | :--- |
| **FR-LIFE-01** | Hệ thống xác định tương tác hợp lệ để tính trạng thái hoạt động của phòng. |
| **FR-LIFE-02** | Sau 14 ngày không có tương tác hợp lệ, hệ thống gửi cảnh báo. |
| **FR-LIFE-03** | Sau 7 ngày tiếp theo vẫn không có tương tác, hệ thống chuyển phòng sang lưu trữ/giải tán theo chính sách. |
| **FR-LIFE-04** | Khi tự động lưu trữ, hệ thống thông báo Admin. |
| **FR-LIFE-05** | Admin có thể xem dữ liệu phòng đã lưu trữ; thành viên không còn quyền truy cập phòng đã giải tán. |

### 4.13. Video call mô phỏng

| Mã yêu cầu | Mô tả |
| :--- | :--- |
| **FR-CALL-01** | Giao diện phòng chat có thể mở màn hình video call demo. |
| **FR-CALL-02** | Giao diện mô phỏng trạng thái camera, microphone, chia sẻ màn hình và giơ tay. |
| **FR-CALL-03** | Giao diện mô phỏng danh sách người tham gia và thông tin thời gian cuộc họp. |
| **FR-CALL-04** | Không yêu cầu truyền tải audio/video thực tế hoặc ghi hình thực tế trong MVP. |

---

## 5. Quy trình nghiệp vụ trọng yếu

### 5.1. Quy trình tạo phòng
1. Sinh viên nhập thông tin phòng và xác nhận cam kết sử dụng đúng mục đích.
2. Hệ thống kiểm tra dữ liệu bắt buộc và tạo yêu cầu ở trạng thái *Chờ duyệt*.
3. Admin trường hoặc Admin khoa có thẩm quyền xem xét yêu cầu.
4. Nếu từ chối, admin nhập lý do và hệ thống thông báo người tạo.
5. Nếu phê duyệt, phòng chuyển sang trạng thái *Hoạt động*; người tạo trở thành trưởng nhóm.

### 5.2. Quy trình tham gia phòng
1. Sinh viên tìm kiếm và xem thông tin phòng.
2. Hệ thống kiểm tra phòng có đang hoạt động, còn chỗ và người dùng chưa vượt giới hạn 10 nhóm.
3. Sinh viên gửi yêu cầu tham gia hoặc đăng ký danh sách chờ nếu phòng đầy.
4. Nếu chế độ duyệt bật, trưởng nhóm/phó nhóm xử lý yêu cầu; nếu tắt, hệ thống tự động duyệt khi đủ điều kiện.
5. Hệ thống cập nhật thành viên, số chỗ và trạng thái phòng.

### 5.3. Quy trình phòng đầy và danh sách chờ
1. Khi số thành viên đạt giới hạn, hệ thống đánh dấu phòng *Đầy* và ẩn khỏi kết quả tìm kiếm thông thường.
2. Người dùng vẫn có thể truy cập trang thông tin phòng nếu có đường dẫn phù hợp và đăng ký danh sách chờ.
3. Danh sách chờ có giới hạn cấu hình, dự kiến 2–5 người.
4. Khi có chỗ trống, hệ thống thông báo/mời người đầu danh sách; thời gian giữ chỗ và thời hạn phản hồi cần được chốt.

### 5.4. Quy trình xử lý phòng không hoạt động
1. Hệ thống xác định lần tương tác hợp lệ gần nhất.
2. Đủ 14 ngày không tương tác: gửi cảnh báo.
3. Nếu trong 7 ngày tiếp theo có tương tác hợp lệ, bộ đếm được đặt lại theo chính sách.
4. Nếu tiếp tục không hoạt động, phòng chuyển sang trạng thái lưu trữ; Admin được thông báo.
5. Admin có thể xem lịch sử và dữ liệu lưu trữ; thành viên không thể tiếp tục truy cập phòng.

### 5.5. Quy trình yêu cầu tải tài liệu
1. Thành viên xem trước tài liệu trong phòng.
2. Khi chọn tải xuống, hệ thống tạo yêu cầu gửi chủ sở hữu.
3. Chủ sở hữu chấp thuận hoặc từ chối.
4. Nếu chấp thuận, hệ thống cấp quyền tải cho người yêu cầu theo phạm vi/thời hạn được cấu hình.
5. Hệ thống lưu quyết định và lịch sử tải xuống.

---

## 6. Trạng thái dữ liệu đề xuất

| Đối tượng | Các trạng thái đề xuất |
| :--- | :--- |
| **Phòng** | `Pending Approval`; `Active`; `Full`; `Locked`; `Archived`; `Rejected`. |
| **Yêu cầu tham gia** | `Pending`; `Approved`; `Rejected`; `Cancelled`; `Waitlisted`; `Expired`. |
| **Yêu cầu tải tài liệu** | `Pending`; `Approved`; `Rejected`; `Revoked`; `Expired`. |
| **Báo cáo** | `New`; `In Review`; `Escalated`; `Resolved`; `Rejected/No Violation`. |
| **Tài khoản** | `Pending Verification`; `Active`; `Temporarily Suspended`; `Disabled`. |
| **Cuộc họp demo** | `Scheduled`; `In Progress (Simulated)`; `Ended`. |

> *Ghi chú:* Tên trạng thái có thể được Việt hóa ở giao diện. Cần thống nhất quy tắc chuyển trạng thái và quyền thực hiện trước khi lập trình.

---

## 7. Mô hình dữ liệu sơ bộ (thực thể đề xuất)

| Thực thể | Vai trò dữ liệu chính |
| :--- | :--- |
| **User** | Tài khoản, email, trạng thái, thông tin hồ sơ. |
| **StudentProfile** | MSSV và thông tin học tập được phép lưu. |
| **Department / Faculty** | Khoa, ngành và cấu trúc tổ chức. |
| **Role / Permission** | Vai trò hệ thống, quyền và phạm vi phân công. |
| **Group** | Thông tin phòng, loại, mục đích, giới hạn, thời hạn, trạng thái. |
| **GroupMembership** | Quan hệ người dùng–phòng, chức vụ nội bộ, ngày tham gia. |
| **JoinRequest / Waitlist** | Yêu cầu tham gia và thứ tự chờ. |
| **Message** | Nội dung chat, người gửi, thời điểm và trạng thái xóa. |
| **File** | Tệp, chủ sở hữu, metadata và quyền xem. |
| **DownloadRequest** | Yêu cầu tải và quyết định của chủ sở hữu. |
| **AvailabilitySlot** | Khung giờ rảnh của thành viên. |
| **ContributionMetric** | Chỉ số hoạt động do hệ thống tổng hợp. |
| **MemberReview** | Đánh giá từ thành viên. |
| **Report** | Báo cáo vi phạm và đối tượng bị báo cáo. |
| **ModerationAction** | Hành động xử lý và người thực hiện. |
| **MeetingSession** | Thông tin buổi họp; trong MVP là dữ liệu mô phỏng. |
| **Notification** | Thông báo theo ngữ cảnh. |
| **AuditLog** | Nhật ký thao tác quan trọng. |

> *Ghi chú:* Đây là danh sách thực thể sơ bộ, chưa phải ERD cuối cùng. Quan hệ, khóa chính/ngoại, chỉ mục, ràng buộc và chính sách lưu trữ sẽ được xác định trong bước thiết kế cơ sở dữ liệu.

---

## 8. Yêu cầu phi chức năng

| Mã | Yêu cầu |
| :--- | :--- |
| **NFR-SEC-01** | Mật khẩu phải được băm an toàn; OTP có hạn dùng và giới hạn thử. |
| **NFR-SEC-02** | Kiểm tra quyền ở phía máy chủ cho mọi thao tác nhạy cảm; không chỉ ẩn nút ở giao diện. |
| **NFR-SEC-03** | Tệp tải lên cần kiểm tra loại, dung lượng và quyền truy cập; không dùng URL công khai lâu dài cho tệp riêng tư. |
| **NFR-SEC-04** | Thông tin MSSV/email và dữ liệu hồ sơ cần được giới hạn truy cập. |
| **NFR-PRIV-01** | Chỉ thu thập dữ liệu cần thiết và có chính sách lưu trữ/xóa dữ liệu. |
| **NFR-AUD-01** | Các hành động quản trị, phê duyệt, khóa và giải tán phải có audit log. |
| **NFR-USAB-01** | Giao diện desktop rõ ràng, nhất quán, hỗ trợ Dark Mode. |
| **NFR-REL-01** | Có xử lý lỗi khi gửi OTP, tải tệp, gửi tin nhắn và cập nhật dữ liệu. |
| **NFR-SCALE-01** | MVP hướng đến tải nhỏ; kiến trúc không nên giả định có thể phục vụ đồng thời quy mô toàn trường ngay lập tức. |
| **NFR-BACKUP-01** | Cần có kế hoạch sao lưu dữ liệu và khôi phục cho bản demo nếu dùng dữ liệu thật. |

---

## 9. Tiêu chí nghiệm thu sơ bộ

| Mã | Tiêu chí nghiệm thu |
| :--- | :--- |
| **AC-01** | Người dùng có email thuộc domain được phép có thể nhận OTP và hoàn tất đăng ký. |
| **AC-02** | Người dùng không xác thực email không thể sử dụng các chức năng yêu cầu đăng nhập. |
| **AC-03** | Sinh viên không thể tham gia nhóm thứ 11 khi đang có 10 nhóm hoạt động. |
| **AC-04** | Phòng do sinh viên tạo không xuất hiện cho người dùng tham gia trước khi được phê duyệt. |
| **AC-05** | Phòng đạt giới hạn bị ẩn khỏi tìm kiếm và cho phép đăng ký danh sách chờ. |
| **AC-06** | Khi chế độ duyệt bật, chỉ trưởng nhóm/phó nhóm có quyền mới xử lý yêu cầu. |
| **AC-07** | Khi trưởng nhóm rời phòng, quy tắc kế nhiệm được thực hiện đúng thứ tự. |
| **AC-08** | Thành viên có thể xem trước tài liệu nhưng không tải được khi chưa được chủ sở hữu chấp thuận. |
| **AC-09** | Nhóm bị giải tán được lưu trữ; thành viên không truy cập được, admin có thể xem theo quyền. |
| **AC-10** | Admin khoa không thể thao tác ngoài phạm vi khoa được phân công. |
| **AC-11** | Người kiểm duyệt chỉ xử lý được nội dung/báo cáo trong phạm vi được cấp. |
| **AC-12** | Video call demo hiển thị được giao diện và trạng thái mô phỏng mà không cần media thực tế. |

---

## 10. Ngoài phạm vi MVP
* Video call truyền tải âm thanh/video thực tế.
* Ghi hình cuộc họp thực tế và lưu trữ video.
* Chặn tuyệt đối chụp màn hình hoặc sao chép tài liệu – không thể bảo đảm bằng website thông thường.
* Ứng dụng native cho iOS/Android hoặc tối ưu mobile hoàn chỉnh.
* Tích hợp sâu với hệ thống quản lý đào tạo của trường nếu chưa có API/dữ liệu được cấp.
* Các tính năng mạng xã hội không phục vụ trực tiếp mục tiêu học tập.

---

## 11. Rủi ro và lưu ý triển khai
* Email trường không nhất thiết chứa MSSV theo cùng một định dạng. Cần xác minh cấu trúc thực tế và được nhà trường cho phép trước khi trích xuất.
* Không nên mặc định domain `edu.vn` là quy chuẩn chung; cần cấu hình domain email chính xác của trường.
* Đánh giá đóng góp có nguy cơ bị thao túng hoặc trả đũa. Cần giới hạn tần suất, tiêu chí rõ ràng và cơ chế khiếu nại.
* Quyền xem trước tài liệu có thể bị ghi lại bằng thiết bị ngoài; watermark và kiểm soát truy cập chỉ giúp giảm rủi ro, không ngăn sao chép tuyệt đối.
* Cần định nghĩa thế nào là một tương tác hợp lệ để tính 14 ngày không hoạt động; không nên coi mọi hành động nhỏ hoặc spam là tương tác.
* Danh sách chờ cần quy định thời gian giữ chỗ và cách xử lý khi người được mời không phản hồi.
* Admin khoa và người kiểm duyệt cần có quy trình chuyển cấp, tránh chồng chéo quyền.
* Các thao tác xóa nội dung cần làm rõ khác biệt giữa xóa khỏi giao diện và xóa vật lý khỏi hệ thống/audit.

---

## 12. Các quyết định còn cần xác nhận

| Mã OPEN | Chủ đề nghiệp vụ | Quyết định đã chốt cho MVP | Thông số kỹ thuật / Ghi chú triển khai |
| :--- | :--- | :--- | :--- |
| **OPEN-01** | Thời hạn xóa nội dung sau khi gửi | **Tin nhắn:** 15 phút.<br>**Tài liệu:** 24 giờ (hoặc trước khi có người được cấp quyền tải). | Soft-delete trên UI; giữ bản ghi/metadata phục vụ kiểm duyệt & AuditLog. |
| **OPEN-02** | Danh sách chờ & thời gian giữ chỗ | **Sĩ số chờ tối đa:** 5 người.<br>**Thời gian giữ chỗ:** 24 giờ kể từ lúc gửi lời mời. | Quá 24h không phản hồi tự động chuyển `Expired` và mời người kế tiếp. |
| **OPEN-03** | Truy cập phòng đầy qua link trực tiếp | Cho phép mở trang phòng qua link trực tiếp để đăng ký danh sách chờ. | Vẫn ẩn khỏi tìm kiếm chung; check đủ điều kiện (`< 10` nhóm) mới cho vào waitlist. |
| **OPEN-04** | Tắt chế độ duyệt thành viên | Tự động duyệt có điều kiện (không duyệt mù). | Kiểm tra: phòng `Active`, còn chỗ, user `< 10` nhóm, đúng mã/lời mời (nếu phòng riêng). |
| **OPEN-05** | Quyền truy cập sau khi rời nhóm | Thu hồi quyền xem chat, tài liệu & phòng ngay lập tức khi rời nhóm. | Không thu hồi các tệp người dùng đã được duyệt tải và lưu về máy trước đó. |
| **OPEN-06** | Công thức đánh giá đóng góp | 50% tín hiệu hệ thống + 50% đánh giá thành viên. | Tín hiệu hệ thống: tin nhắn hợp lệ, tài liệu chia sẻ, tham gia lịch rảnh nhóm. |
| **OPEN-07** | Quyền xem điểm/đánh giá chi tiết | Cá nhân xem điểm/nhãn của mình; Trưởng nhóm & Admin xem mức tổng quan. | Ẩn danh người đánh giá chi tiết giữa các thành viên để tránh trả đũa. |
| **OPEN-08** | Quyền duyệt phòng của Admin khoa | Admin khoa được phê duyệt/từ chối phòng thuộc khoa mình quản lý. | Đồng thẩm quyền với Admin trường trong phạm vi khoa; từ chối phải ghi lý do. |
| **OPEN-09** | Phân công Người kiểm duyệt (Moderator) | Phân công theo hàng đợi chung / batch được giao, có gắn tag khoa & loại báo cáo. | Hỗ trợ chuyển cấp (`Escalated`) lên Admin khoa hoặc Admin trường. |
| **OPEN-10** | Dữ liệu email/MSSV & nguồn trường | Xác thực qua whitelist domain email trường + OTP; sinh viên tự nhập MSSV/khoa. | Không phụ thuộc API đào tạo của trường trong bản demo. |
| **OPEN-11** | Tương tác hợp lệ reset mốc 14 ngày | Gửi tin nhắn, đăng tài liệu, cập nhật lịch rảnh, duyệt/thêm thành viên. | Bỏ qua hành động chỉ mở xem trang hoặc spam thao tác lặp liên tục. |
| **OPEN-12** | Thời gian lưu trữ & khôi phục nhóm | Lưu trữ tối thiểu 90 ngày; Admin trường có quyền khôi phục phòng. | Thành viên không truy cập được phòng `Archived`; khôi phục dùng khi giải quyết khiếu nại. |

---

## 13. Các bước tiếp theo
1. Chốt các mục còn mở ở Mục 12.
2. Xây dựng Use Case Diagram cho từng tác nhân và nhóm chức năng.
3. Xây dựng Activity Diagram cho các luồng: đăng ký, tạo phòng, duyệt phòng, tham gia, danh sách chờ, rời nhóm, báo cáo và xử lý vi phạm.
4. Thiết kế ERD và từ điển dữ liệu.
5. Thiết kế ma trận quyền chi tiết cho Admin trường, Admin khoa, Người kiểm duyệt, Trưởng nhóm, Phó nhóm và Sinh viên.
6. Thiết kế wireframe/UI cho các màn hình MVP.
7. Chọn công nghệ, kiến trúc triển khai và lập kế hoạch kiểm thử.

---

## 14. Kết luận
Phiên bản SRS 0.2 đã chuyển các quyết định ban đầu thành quy tắc nghiệp vụ và yêu cầu có mã định danh để thuận tiện truy vết, thiết kế và kiểm thử. Tài liệu vẫn là bản làm việc: các mục ở phần OPEN cần được xác nhận trước khi khóa đặc tả và thiết kế cơ sở dữ liệu cuối cùng.
