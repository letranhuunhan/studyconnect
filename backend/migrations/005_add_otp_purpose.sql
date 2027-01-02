-- Tách mục đích mã OTP (xác thực email đăng ký vs khôi phục mật khẩu)
ALTER TABLE email_otps
    ADD COLUMN IF NOT EXISTS purpose VARCHAR(32) NOT NULL DEFAULT 'verify_email';

CREATE INDEX IF NOT EXISTS idx_email_otps_user_purpose
    ON email_otps (user_id, purpose, created_at DESC);
