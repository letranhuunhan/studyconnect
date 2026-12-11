# SƠ ĐỒ HOẠT ĐỘNG (ACTIVITY DIAGRAMS) — STUDYCONNECT
**Phiên bản:** SRS v0.3 | **Mã Task:** `T-01` | **Phụ trách:** `TV-01` (BA / PM – Squad 1)

Tài liệu đặc tả **8 luồng hoạt động (Activity Diagrams)** cốt lõi của hệ thống **StudyConnect**, phản ánh đầy đủ các quy tắc nghiệp vụ đã chốt ở [SRS v0.3](../SRS_v0.3_StudyConnect.md) (`OPEN-01` → `OPEN-12`).

---

## AD-01: Luồng Đăng ký Email Trường & Xác thực OTP (`BR-01`, `BR-02`, `OPEN-10`)

```mermaid
flowchart TD
    Start(["Bắt đầu"]) --> InputReg["Khách nhập Email, Mật khẩu, Họ tên, MSSV & chọn Khoa/Ngành"]
    InputReg --> CheckDomain{"Email thuộc Whitelist\ndomain trường?"}
    CheckDomain -- "Không" --> ErrDomain["Báo lỗi: Chỉ chấp nhận email trường hợp lệ"]
    ErrDomain --> InputReg

    CheckDomain -- "Có" --> CheckExist{"Email đã tồn tại\ntrong hệ thống?"}
    CheckExist -- "Đã Active" --> ErrExist["Báo lỗi: Email đã được đăng ký"]
    ErrExist --> EndFail(["Kết thúc"])

    CheckExist -- "Chưa / Chưa xác thực" --> CreatePending["Lưu User (Pending Verification) + StudentProfile\nBăm mật khẩu & Sinh mã OTP có TTL"]
    CreatePending --> SendMail["Gửi mã OTP qua Email"]
    SendMail --> InputOTP["Người dùng nhập mã OTP"]

    InputOTP --> CheckLock{"Vượt quá số lần\nnhập sai tối đa?"}
    CheckLock -- "Có" --> LockOTP["Vô hiệu mã OTP hiện tại\nYêu cầu đợi cooldown gửi lại OTP mới"]
    LockOTP --> ResendChoice{"Người dùng nhấn\nGửi lại OTP?"}
    ResendChoice -- "Có (đủ cooldown)" --> SendMail
    ResendChoice -- "Không" --> EndFail

    CheckLock -- "Chưa" --> CheckValid{"OTP khớp &\ncòn thời hạn?"}
    CheckValid -- "Sai / Hết hạn" --> IncAttempt["Tăng bộ đếm nhập sai & Báo lỗi OTP"]
    IncAttempt --> InputOTP

    CheckValid -- "Hợp lệ" --> ActivateUser["Cập nhật trạng thái User -> Active\nXóa OTP đã dùng"]
    ActivateUser --> RedirectLogin(["Hoàn tất đăng ký & Chuyển đến Đăng nhập"])
```

---

## AD-02: Luồng Tạo Phòng & Phê Duyệt Bởi Admin Khoa / Admin Trường (`BR-04`, `BR-05`, `OPEN-08`)

```mermaid
flowchart TD
    Start(["Bắt đầu"]) --> CheckLimit{"Sinh viên đang tham gia\n< 10 nhóm hoạt động?"}
    CheckLimit -- "Không (Đã đủ 10 nhóm)" --> BlockCreate["Chặn tạo phòng: Đạt giới hạn tối đa 10 nhóm (BR-03)"]
    BlockCreate --> EndBlock(["Kết thúc"])

    CheckLimit -- "Có (< 10 nhóm)" --> FillForm["Nhập Tên, Môn, Khoa/Ngành, Loại, Quy mô,\nChế độ Public/Private & Tích cam kết mục đích"]
    FillForm --> ValidateForm{"Dữ liệu hợp lệ &\nđã tích cam kết?"}
    ValidateForm -- "Chưa đủ" --> FillForm

    ValidateForm -- "Hợp lệ" --> SavePending["Tạo Group trạng thái Pending Approval\n(Chưa hiển thị trên tìm kiếm chung)"]
    SavePending --> NotifyAdmin["Gửi thông báo tới Admin khoa phụ trách & Admin trường\nGhi nhận sự kiện tạo phòng"]

    NotifyAdmin --> AdminReview["Admin mở yêu cầu duyệt phòng"]
    AdminReview --> CheckScope{"Người duyệt là Admin trường\nhoặc Admin khoa đúng Khoa?"}
    CheckScope -- "Không đúng Khoa" --> Deny403["Trả về 403 Forbidden (AC-10)"]
    Deny403 --> EndBlock

    CheckScope -- "Đúng thẩm quyền" --> Decision{"Quyết định\nphê duyệt?"}
    Decision -- "Từ chối" --> InputReason["Admin bắt buộc nhập lý do từ chối"]
    InputReason --> SetRejected["Cập nhật Group -> Rejected\nLưu AuditLog & Thông báo lý do cho Sinh viên"]
    SetRejected --> EndDone(["Kết thúc"])

    Decision -- "Phê duyệt" --> ReCheckCreator{"Người tạo hiện vẫn\n< 10 nhóm hoạt động?"}
    ReCheckCreator -- "Không" --> HoldApprove["Báo lỗi không thể kích hoạt do người tạo đã đầy 10 nhóm"]
    HoldApprove --> EndBlock

    ReCheckCreator -- "Có" --> SetActive["Cập nhật Group -> Active\nGán người tạo làm Trưởng nhóm (LEADER)\nKhởi tạo mốc last_valid_activity_at"]
    SetActive --> LogApprove["Lưu AuditLog & Gửi Notification cho Trưởng nhóm"]
    LogApprove --> EndDone
```

---

## AD-03: Luồng Tìm Kiếm & Tham Gia Phòng (`BR-03`, `BR-09`, `OPEN-04`)

```mermaid
flowchart TD
    Start(["Bắt đầu"]) --> Search["Sinh viên tìm kiếm phòng (chỉ hiện phòng Active)\nhoặc mở trang chi tiết phòng"]
    Search --> ClickJoin["Nhấn Gửi yêu cầu tham gia"]
    ClickJoin --> Check10{"Sinh viên đang có\n< 10 nhóm hoạt động?"}
    Check10 -- "Không (>= 10)" --> Reject10["Báo lỗi: Đã đạt trần 10 nhóm hoạt động (AC-03)"]
    Reject10 --> EndFail(["Kết thúc"])

    Check10 -- "Có (< 10)" --> CheckStatus{"Trạng thái phòng\nhiện tại?"}
    CheckStatus -- "Full" --> RouteWaitlist["Chuyển sang luồng Đăng ký Waitlist (AD-04)"]
    RouteWaitlist --> EndFail
    CheckStatus -- "Khác Active" --> ErrState["Báo lỗi: Phòng không khả dụng để tham gia"]
    ErrState --> EndFail

    CheckStatus -- "Active (còn chỗ)" --> CheckPrivate{"Phòng ở chế độ\nRiêng tư (Private)?"}
    CheckPrivate -- "Có" --> VerifyCode{"Mã phòng / Lời mời\nhợp lệ?"}
    VerifyCode -- "Sai" --> ErrCode["Báo lỗi: Mã tham gia không hợp lệ"]
    ErrCode --> EndFail
    VerifyCode -- "Đúng" --> CheckApprovalMode
    CheckPrivate -- "Không (Public)" --> CheckApprovalMode{"Chế độ duyệt thành viên\nđang BẬT hay TẮT?"}

    CheckApprovalMode -- "TẮT (Tự động duyệt có điều kiện - OPEN-04)" --> AutoAdd["Transaction: Thêm vào GroupMembership (MEMBER)\nTăng sĩ số & Reset mốc tương tác 14 ngày"]
    CheckApprovalMode -- "BẬT (BR-09)" --> CreateReq["Tạo JoinRequest trạng thái Pending\nThông báo cho Trưởng nhóm & Phó nhóm"]

    CreateReq --> LeaderAction{"Trưởng nhóm / Phó nhóm\nxét duyệt?"}
    LeaderAction -- "Từ chối" --> ReqRejected["Cập nhật JoinRequest -> Rejected\nThông báo cho Sinh viên"]
    ReqRejected --> EndFail

    LeaderAction -- "Chấp thuận" --> ReCheckSlot{"Phòng còn chỗ &\nUser vẫn < 10 nhóm?"}
    ReCheckSlot -- "Không" --> ErrRace["Báo lỗi hết chỗ hoặc ứng viên đã đủ 10 nhóm"]
    ErrRace --> EndFail
    ReCheckSlot -- "Đủ điều kiện" --> AutoAdd

    AutoAdd --> CheckFullNow{"Sĩ số mới ==\nGiới hạn tối đa?"}
    CheckFullNow -- "Có" --> MarkFull["Chuyển Group -> Full (Ẩn khỏi tìm kiếm chung)"]
    CheckFullNow -- "Chưa" --> KeepActive["Giữ trạng thái Group -> Active"]
    MarkFull --> EndSuccess(["Gia nhập phòng thành công"])
    KeepActive --> EndSuccess
```

---

## AD-04: Luồng Phòng Đầy, Danh Sách Chờ (Max 5) & Giữ Chỗ 24 Giờ (`OPEN-02`, `OPEN-03`)

```mermaid
flowchart TD
    Start(["Sinh viên mở link trực tiếp của phòng Full"]) --> ViewPage["Hiển thị trang thông tin phòng & trạng thái Đầy (OPEN-03)"]
    ViewPage --> ClickWL["Nhấn Đăng ký Danh sách chờ (Waitlist)"]
    ClickWL --> CheckCond{"User < 10 nhóm &\nSố người chờ < 5?"}
    CheckCond -- "Không thỏa" --> BlockWL["Báo lỗi: Vượt 10 nhóm hoặc Danh sách chờ đã đủ 5 người"]
    BlockWL --> End1(["Kết thúc"])

    CheckCond -- "Thỏa mãn" --> Enqueue["Tạo bản ghi Waitlisted theo thứ tự FIFO (1..5)"]
    Enqueue --> WaitSlot["Chờ sự kiện có thành viên rời phòng"]

    WaitSlot --> SlotFreed["Sự kiện: Phòng có chỗ trống"]
    SlotFreed --> HasQueue{"Còn người trạng thái\nWaitlisted trong hàng đợi?"}
    HasQueue -- "Không còn" --> ReopenRoom["Chuyển trạng thái phòng Full -> Active\nHiển thị lại trên kết quả tìm kiếm"]
    ReopenRoom --> End2(["Kết thúc"])

    HasQueue -- "Còn" --> InviteNext["Lấy người đầu hàng đợi -> Chuyển sang Invited\nĐặt hạn giữ chỗ expires_at = now + 24h\nGửi Notification mời vào nhóm"]
    InviteNext --> UserResp{"Phản hồi trong\nvòng 24 giờ?"}

    UserResp -- "Xác nhận tham gia (và < 10 nhóm)" --> AddMember["Thêm vào GroupMembership (ACTIVE)\nCập nhật lời mời -> Approved\nGiữ trạng thái Full nếu đã lấp đầy chỗ"]
    AddMember --> End2

    UserResp -- "Từ chối / Quá 24h (Cron quét)" --> ExpireInvite["Cập nhật lời mời -> Expired / Cancelled"]
    ExpireInvite --> HasQueue
```

---

## AD-05: Luồng Rời Nhóm, Thu Hồi Quyền Tức Thì & Kế Nhiệm Trưởng Nhóm (`BR-10`, `OPEN-05`)

```mermaid
flowchart TD
    Start(["Thành viên nhấn Rời nhóm"]) --> IsLeader{"Người rời đang là\nTrưởng nhóm (LEADER)?"}

    IsLeader -- "Không (Phó nhóm / Thành viên)" --> RevokeAccess

    IsLeader -- "Có (Trưởng nhóm)" --> CountRemain{"Trong phòng còn\nthành viên nào khác?"}
    CountRemain -- "Không (Người cuối cùng)" --> ArchiveEmpty["Cập nhật Group -> Archived\nGhi AuditLog & Thông báo Admin"]
    ArchiveEmpty --> RevokeAccess

    CountRemain -- "Còn thành viên khác" --> PromptPick{"Trưởng nhóm có chủ động\nchọn người kế nhiệm?"}
    PromptPick -- "Có chọn" --> PromotePicked["Gán thành viên được chọn -> LEADER"]
    PromptPick -- "Bỏ qua" --> HasDeputy{"Trong phòng có\nPhó nhóm (DEPUTY)?"}
    HasDeputy -- "Có" --> PromoteDeputy["Tự động chọn Phó nhóm (sớm nhất) -> LEADER"]
    HasDeputy -- "Không" --> PromoteOldest["Tự động chọn thành viên tham gia lâu nhất -> LEADER"]

    PromotePicked --> NotifyNewLeader["Thông báo cho Trưởng nhóm mới"]
    PromoteDeputy --> NotifyNewLeader
    PromoteOldest --> NotifyNewLeader
    NotifyNewLeader --> RevokeAccess

    RevokeAccess["Cập nhật GroupMembership -> LEFT\nThu hồi NGAY LẬP TỨC quyền xem phòng, lịch sử chat & tài liệu\nVô hiệu các DownloadRequest trên hệ thống (OPEN-05)"]
    RevokeAccess --> UpdateSlot["Giảm sĩ số hiện tại của phòng"]
    UpdateSlot --> WasFull{"Trước khi rời phòng\ncó đang Full?"}
    WasFull -- "Có" --> TriggerWL["Kích hoạt kiểm tra Waitlist 24h / Mở lại Active (AD-04)"]
    WasFull -- "Không" --> EndFlow(["Kết thúc"])
    TriggerWL --> EndFlow
```

---

## AD-06: Luồng Tài Liệu (Xem Trước / Duyệt Tải) & Xóa Mềm Có Thời Hạn (`OPEN-01`, `BR-11`, `BR-14`)

```mermaid
flowchart TD
    Start(["Thành viên ACTIVE trong phòng"]) --> ActionType{"Loại thao tác\nnội dung?"}

    %% Nhánh xóa tin nhắn 15p
    ActionType -- "Xóa tin nhắn của mình" --> Check15m{"Thời gian từ lúc gửi\n<= 15 phút?"}
    Check15m -- "Quá 15 phút" --> BlockDelMsg["Chặn xóa: Đã quá hạn 15 phút (OPEN-01)"]
    Check15m -- "Trong 15 phút" --> SoftDelMsg["Soft-delete tin nhắn trên UI\n(Giữ bản ghi DB cho kiểm duyệt/Audit)"]
    BlockDelMsg --> EndFlow(["Kết thúc"])
    SoftDelMsg --> EndFlow

    %% Nhánh xóa tài liệu 24h
    ActionType -- "Xóa tài liệu mình đã đăng" --> Check24h{"Thời gian đăng <= 24h VÀ\nchưa duyệt tải cho ai?"}
    Check24h -- "Không thỏa" --> BlockDelFile["Chặn xóa: Quá 24h hoặc đã có người được cấp quyền tải"]
    Check24h -- "Thỏa mãn" --> SoftDelFile["Soft-delete tài liệu trên UI\n(Giữ metadata phục vụ AuditLog)"]
    BlockDelFile --> EndFlow
    SoftDelFile --> EndFlow

    %% Nhánh xem trước & xin tải tài liệu
    ActionType -- "Xem & Tải tài liệu của người khác" --> Preview["Xem trước tài liệu qua Secure Preview API\n(Kiểm tra thành viên ACTIVE, không lộ URL tĩnh)"]
    Preview --> WantDownload{"Muốn tải tệp gốc\nvề máy?"}
    WantDownload -- "Không" --> EndFlow
    WantDownload -- "Có" --> SendDLReq["Tạo DownloadRequest (Pending) gửi Chủ sở hữu tệp"]
    SendDLReq --> OwnerDecide{"Chủ sở hữu tệp\nphản hồi?"}
    OwnerDecide -- "Từ chối" --> RejectDL["Cập nhật DownloadRequest -> Rejected & Thông báo"]
    RejectDL --> EndFlow
    OwnerDecide -- "Chấp thuận" --> ApproveDL["Cập nhật DownloadRequest -> Approved\nCấp quyền tải qua endpoint kiểm tra quyền & Ghi lịch sử tải"]
    ApproveDL --> EndFlow
```

---

## AD-07: Luồng Báo Cáo Vi Phạm & Kiểm Duyệt Chuyển Cấp (`OPEN-09`, `FR-REPORT`)

```mermaid
flowchart TD
    Start(["Người dùng gửi Báo cáo vi phạm / Khiếu nại"]) --> CreateReport["Nhập lý do, mô tả & đối tượng (User/Chat/File/Phòng/Điểm)\nTự động gắn Tag Khoa & Tạo Report trạng thái New"]
    CreateReport --> QueueMod["Đẩy vào Hàng đợi chung / Batch phân công cho Moderator"]

    QueueMod --> ModClaim["Người kiểm duyệt nhận xử lý -> Trạng thái In Review\nTruy xuất bằng chứng liên quan"]
    ModClaim --> ModAuthCheck{"Nằm trong thẩm quyền\ncủa Moderator?"}

    ModAuthCheck -- "Trong thẩm quyền" --> ModVerdict{"Kết luận\nvi phạm?"}
    ModVerdict -- "Không vi phạm" --> MarkNoVio["Cập nhật Report -> Rejected (No Violation)\nLưu ModerationAction"]
    ModVerdict -- "Có vi phạm nhẹ / Nội dung" --> ResolveMod["Xử lý nội dung / Nhắc nhở\nCập nhật Report -> Resolved & Lưu ModerationAction"]
    MarkNoVio --> NotifyReporter(["Thông báo kết quả & Kết thúc"])
    ResolveMod --> NotifyReporter

    ModAuthCheck -- "Vượt thẩm quyền" --> EscalateTarget{"Loại vấn đề cần\nchuyển cấp (Escalated)?"}
    EscalateTarget -- "Quản lý phòng thuộc Khoa" --> ToFacAdmin["Chuyển trạng thái Escalated -> Admin khoa tương ứng"]
    EscalateTarget -- "Khóa tài khoản / Liên khoa / Giải tán" --> ToUniAdmin["Chuyển trạng thái Escalated -> Admin trường"]

    ToFacAdmin --> FacReview{"Admin khoa đủ quyền\nxử lý dứt điểm?"}
    FacReview -- "Đủ quyền (Khóa/Xử lý phòng thuộc Khoa)" --> FacResolve["Thực thi chế tài cấp Khoa\nCập nhật Report -> Resolved + Ghi AuditLog"]
    FacReview -- "Cần khóa User / Toàn trường" --> ToUniAdmin

    ToUniAdmin --> UniResolve["Admin trường thực thi chế tài (Khóa User / Giải tán phòng...)\nCập nhật Report -> Resolved + Ghi AuditLog"]
    FacResolve --> NotifyReporter
    UniResolve --> NotifyReporter
```

---

## AD-08: Luồng Vòng Đời Phòng Không Hoạt Động (14 + 7 Ngày) & Khôi Phục 90 Ngày (`OPEN-11`, `OPEN-12`)

```mermaid
flowchart TD
    Start(["Phòng đang hoạt động (Active / Full)"]) --> TrackAct{"Phát sinh 1 trong 4 tương tác hợp lệ?\n(Chat / Đăng file / Đổi lịch rảnh / Thêm TV)"}
    TrackAct -- "Có (Bỏ qua xem trang & spam)" --> ResetTimer["Cập nhật last_valid_activity_at = now\nXóa cờ cảnh báo không hoạt động (nếu có)"]
    ResetTimer --> CronCheck

    TrackAct -- "Không" --> CronCheck["Cron Job quét định kỳ hàng ngày"]
    CronCheck --> Check14{"Số ngày không tương tác\n>= 14 ngày?"}
    Check14 -- "Chưa (< 14 ngày)" --> EndCycle(["Chờ chu kỳ quét tiếp theo"])

    Check14 -- "Đủ 14..20 ngày" --> AlreadyWarned{"Đã gửi cảnh báo\nmốc 14 ngày chưa?"}
    AlreadyWarned -- "Chưa" --> SendWarn["Gửi Notification cảnh báo sắp lưu trữ tới cả nhóm\nĐánh dấu warned_inactive_at"]
    AlreadyWarned -- "Rồi" --> EndCycle
    SendWarn --> EndCycle

    Check14 -- "Đủ >= 21 ngày (14 + 7 ngày)" --> AutoArchive["Tự động chuyển trạng thái Group -> Archived\nChặn quyền truy cập phòng của thành viên\nThông báo Admin & Ghi AuditLog"]
    AutoArchive --> Retain90["Lưu trữ dữ liệu tối thiểu 90 ngày (OPEN-12)\nAdmin được quyền tra cứu lịch sử"]

    Retain90 --> AppealCheck{"Có khiếu nại được Admin trường\nchấp thuận khôi phục (<= 90 ngày)?"}
    AppealCheck -- "Có" --> RestoreRoom["Admin trường nhấn Khôi phục (Restore)\nGroup -> Active, đặt lại last_valid_activity_at = now\nGhi AuditLog & Thông báo nhóm"]
    AppealCheck -- "Không" --> KeepArchived(["Tiếp tục lưu trữ theo chính sách"])
    RestoreRoom --> EndCycle
```
