-- Lưu tạm thông tin đăng ký chờ xác thực OTP; chỉ ghi vào users/student_profiles khi nhập đúng OTP
CREATE TABLE IF NOT EXISTS pending_registrations (
    email            VARCHAR(255) PRIMARY KEY,
    full_name        VARCHAR(150) NOT NULL,
    password_hash    TEXT NOT NULL,
    student_code     VARCHAR(30),
    department_id    UUID REFERENCES departments(department_id) ON DELETE SET NULL,
    major            VARCHAR(150),
    otp_code_hash    TEXT NOT NULL,
    expires_at       TIMESTAMPTZ NOT NULL,
    attempt_count    INT NOT NULL DEFAULT 0,
    resend_count     INT NOT NULL DEFAULT 1,
    otp_locked_until TIMESTAMPTZ,
    last_sent_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
