-- [T-39] Migration tối ưu truy vấn & index cho các truy vấn nóng trên PostgreSQL 16.
-- Idempotent 100% (CREATE INDEX IF NOT EXISTS), không thay đổi bảng/cột/ràng buộc hiện có.
-- Lưu ý: idx_email_otps_user_id (email_otps: user_id, created_at DESC) đã có sẵn ở 001_init_schema.sql.

-- Lịch rảnh nhóm (FR-TIME-01..04, contributions/repository.py)
CREATE INDEX IF NOT EXISTS idx_availability_group_user
    ON availability_slots (group_id, user_id);

CREATE INDEX IF NOT EXISTS idx_availability_group_day_time
    ON availability_slots (group_id, day_of_week, start_time, end_time);

-- Phiên họp mô phỏng đang diễn ra (FR-CALL-01..03, AC-12)
CREATE INDEX IF NOT EXISTS idx_meetings_group_active
    ON simulated_meetings (group_id, started_at DESC, meeting_id DESC)
    WHERE status = 'In Progress';

-- Tài liệu nhóm & yêu cầu tải tệp (FR-FILE-01..07, contributions/repository.py)
CREATE INDEX IF NOT EXISTS idx_group_files_group_active
    ON group_files (group_id, created_at DESC)
    WHERE is_deleted = FALSE;

-- Đếm cả tệp active lẫn đã xóa mềm khi đồng bộ contribution_metrics
CREATE INDEX IF NOT EXISTS idx_group_files_group_owner
    ON group_files (group_id, owner_id);

CREATE INDEX IF NOT EXISTS idx_download_requests_file_req
    ON file_download_requests (file_id, requester_id, status);

-- Cron quét hết hạn giữ chỗ Waitlist 24h (OPEN-02, waitlist/repository.py)
CREATE INDEX IF NOT EXISTS idx_join_requests_waitlist_expiring
    ON join_requests (offer_expires_at, group_id)
    WHERE status = 'Waitlisted' AND offer_expires_at IS NOT NULL;

-- Tổng hợp tin nhắn hợp lệ & đánh giá đóng góp 50/50 (FR-RATE-01..05, contributions/repository.py)
CREATE INDEX IF NOT EXISTS idx_group_messages_group_sender_time
    ON group_messages (group_id, sender_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_member_reviews_group_reviewee
    ON member_reviews (group_id, reviewee_id, created_at DESC);

-- Hộp thư thông báo mặc định không lọc is_read (notifications/repository.py)
CREATE INDEX IF NOT EXISTS idx_notifications_user_created
    ON notifications (user_id, created_at DESC, notification_id DESC);

-- Chống báo cáo trùng, rate-limit theo người gửi & tra cứu báo cáo của tôi (FR-REPORT-01..02)
CREATE INDEX IF NOT EXISTS idx_reports_reporter_created
    ON reports (reporter_id, created_at DESC);

-- Nhật ký kiểm duyệt khớp subquery lấy hành động ESCALATE mới nhất (reports/repository.py)
CREATE INDEX IF NOT EXISTS idx_moderation_actions_report
    ON moderation_actions (report_id, created_at DESC, action_id DESC);

-- Tra cứu nhật ký hệ thống (FR-ADMIN-09, NFR-AUD-01)
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at
    ON audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity
    ON audit_logs (entity_type, entity_id, created_at DESC);
