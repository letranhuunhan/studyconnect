CREATE EXTENSION IF NOT EXISTS "pgcrypto";

DO $$ BEGIN
    CREATE TYPE account_status AS ENUM (
        'Pending Verification',
        'Active',
        'Temporarily Suspended',
        'Disabled'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE system_role_type AS ENUM (
        'Student',
        'Moderator',
        'DepartmentAdmin',
        'SchoolAdmin'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE group_privacy_type AS ENUM (
        'Public',
        'Private'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE group_status AS ENUM (
        'Pending Approval',
        'Active',
        'Full',
        'Locked',
        'Archived',
        'Rejected'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE member_group_role AS ENUM (
        'Member',
        'ViceLeader',
        'Leader'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE join_request_status AS ENUM (
        'Pending',
        'Approved',
        'Rejected',
        'Cancelled',
        'Waitlisted',
        'Expired'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE download_request_status AS ENUM (
        'Pending',
        'Approved',
        'Rejected',
        'Revoked',
        'Expired'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE report_target_type AS ENUM (
        'User',
        'Message',
        'File',
        'Group',
        'Review'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE report_status AS ENUM (
        'New',
        'In Review',
        'Escalated',
        'Resolved',
        'Rejected'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE meeting_status AS ENUM (
        'Scheduled',
        'In Progress',
        'Ended'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS system_configs (
    config_key      VARCHAR(100) PRIMARY KEY,
    config_value    TEXT NOT NULL,
    description     TEXT,
    updated_by      UUID,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS departments (
    department_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code            VARCHAR(30) UNIQUE NOT NULL,
    name            VARCHAR(150) NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
    user_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email           VARCHAR(255) UNIQUE NOT NULL,
    password_hash   TEXT NOT NULL,
    full_name       VARCHAR(150) NOT NULL,
    avatar_url      TEXT,
    status          account_status NOT NULL DEFAULT 'Pending Verification',
    otp_locked_until TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_locked_until TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS email_otps (
    otp_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    otp_code_hash   TEXT NOT NULL,
    expires_at      TIMESTAMPTZ NOT NULL,
    attempt_count   INT NOT NULL DEFAULT 0,
    resend_count    INT NOT NULL DEFAULT 0,
    is_used         BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_otps_user_id ON email_otps (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS student_profiles (
    user_id             UUID PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
    student_code        VARCHAR(30) UNIQUE,
    department_id       UUID REFERENCES departments(department_id) ON DELETE SET NULL,
    major               VARCHAR(150),
    cohort_year         INT,
    bio                 TEXT,
    privacy_settings    JSONB NOT NULL DEFAULT '{"show_student_code": false, "show_bio": true}'::jsonb,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_role_assignments (
    assignment_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    role                system_role_type NOT NULL,
    department_id       UUID REFERENCES departments(department_id) ON DELETE CASCADE,
    assigned_category   VARCHAR(100),
    assigned_by         UUID REFERENCES users(user_id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_user_role_dept UNIQUE (user_id, role, department_id)
);

CREATE TABLE IF NOT EXISTS study_groups (
    group_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                VARCHAR(200) NOT NULL,
    description         TEXT,
    subject_name        VARCHAR(150) NOT NULL,
    group_type          VARCHAR(50) NOT NULL,
    department_id       UUID REFERENCES departments(department_id) ON DELETE SET NULL,
    major               VARCHAR(150),
    purpose             TEXT NOT NULL,
    purpose_committed   BOOLEAN NOT NULL DEFAULT FALSE,
    privacy             group_privacy_type NOT NULL DEFAULT 'Public',
    invite_code_hash    TEXT,
    max_members         INT NOT NULL CHECK (max_members BETWEEN 5 AND 30),
    waitlist_limit      INT NOT NULL DEFAULT 5 CHECK (waitlist_limit BETWEEN 2 AND 5),
    require_approval    BOOLEAN NOT NULL DEFAULT TRUE,
    status              group_status NOT NULL DEFAULT 'Pending Approval',
    rejection_reason    TEXT,
    expires_at          TIMESTAMPTZ,
    created_by          UUID NOT NULL REFERENCES users(user_id),
    approved_by         UUID REFERENCES users(user_id),
    last_activity_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    inactivity_warned_at TIMESTAMPTZ,
    archived_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS group_memberships (
    membership_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id        UUID NOT NULL REFERENCES study_groups(group_id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    group_role      member_group_role NOT NULL DEFAULT 'Member',
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    joined_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    left_at         TIMESTAMPTZ,
    CONSTRAINT uq_active_group_member UNIQUE (group_id, user_id)
);

CREATE TABLE IF NOT EXISTS join_requests (
    request_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id            UUID NOT NULL REFERENCES study_groups(group_id) ON DELETE CASCADE,
    user_id             UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    status              join_request_status NOT NULL DEFAULT 'Pending',
    waitlist_position   INT,
    slot_offered_at     TIMESTAMPTZ,
    offer_expires_at    TIMESTAMPTZ,
    reviewed_by         UUID REFERENCES users(user_id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS group_messages (
    message_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id        UUID NOT NULL REFERENCES study_groups(group_id) ON DELETE CASCADE,
    sender_id       UUID NOT NULL REFERENCES users(user_id),
    content         TEXT NOT NULL,
    is_deleted      BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS group_files (
    file_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id        UUID NOT NULL REFERENCES study_groups(group_id) ON DELETE CASCADE,
    owner_id        UUID NOT NULL REFERENCES users(user_id),
    file_name       VARCHAR(255) NOT NULL,
    mime_type       VARCHAR(100) NOT NULL,
    file_size_bytes BIGINT NOT NULL,
    storage_key     TEXT NOT NULL,
    is_deleted      BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS file_download_requests (
    download_req_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_id         UUID NOT NULL REFERENCES group_files(file_id) ON DELETE CASCADE,
    requester_id    UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    status          download_request_status NOT NULL DEFAULT 'Pending',
    decided_by      UUID REFERENCES users(user_id) ON DELETE SET NULL,
    expires_at      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS availability_slots (
    slot_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id        UUID NOT NULL REFERENCES study_groups(group_id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    day_of_week     SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    start_time      TIME NOT NULL,
    end_time        TIME NOT NULL,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_valid_time_range CHECK (end_time > start_time)
);

CREATE TABLE IF NOT EXISTS simulated_meetings (
    meeting_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id        UUID NOT NULL REFERENCES study_groups(group_id) ON DELETE CASCADE,
    title           VARCHAR(200) NOT NULL,
    created_by      UUID NOT NULL REFERENCES users(user_id),
    status          meeting_status NOT NULL DEFAULT 'In Progress',
    started_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at        TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS contribution_metrics (
    metric_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id            UUID NOT NULL REFERENCES study_groups(group_id) ON DELETE CASCADE,
    user_id             UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    valid_messages_cnt  INT NOT NULL DEFAULT 0,
    files_uploaded_cnt  INT NOT NULL DEFAULT 0,
    schedule_updates_cnt INT NOT NULL DEFAULT 0,
    system_score        NUMERIC(5,2) NOT NULL DEFAULT 0.00,
    peer_score          NUMERIC(5,2) NOT NULL DEFAULT 0.00,
    final_score         NUMERIC(5,2) NOT NULL DEFAULT 0.00,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_metric_group_user UNIQUE (group_id, user_id)
);

CREATE TABLE IF NOT EXISTS member_reviews (
    review_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id        UUID NOT NULL REFERENCES study_groups(group_id) ON DELETE CASCADE,
    reviewer_id     UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    reviewee_id     UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    score           SMALLINT NOT NULL CHECK (score BETWEEN 1 AND 5),
    criteria_detail JSONB,
    comment         TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_no_self_review CHECK (reviewer_id <> reviewee_id),
    CONSTRAINT uq_one_review_per_pair UNIQUE (group_id, reviewer_id, reviewee_id)
);

CREATE TABLE IF NOT EXISTS reports (
    report_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_id         UUID NOT NULL REFERENCES users(user_id),
    target_type         report_target_type NOT NULL,
    target_id           UUID NOT NULL,
    department_id       UUID REFERENCES departments(department_id) ON DELETE SET NULL,
    reason              VARCHAR(150) NOT NULL,
    description         TEXT,
    status              report_status NOT NULL DEFAULT 'New',
    assigned_to         UUID REFERENCES users(user_id) ON DELETE SET NULL,
    resolution_note     TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS moderation_actions (
    action_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    report_id       UUID NOT NULL REFERENCES reports(report_id) ON DELETE CASCADE,
    actor_id        UUID NOT NULL REFERENCES users(user_id),
    action_type     VARCHAR(50) NOT NULL,
    note            TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
    notification_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    title           VARCHAR(200) NOT NULL,
    body            TEXT NOT NULL,
    link_url        TEXT,
    is_read         BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
    log_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id        UUID REFERENCES users(user_id) ON DELETE SET NULL,
    action          VARCHAR(100) NOT NULL,
    entity_type     VARCHAR(50) NOT NULL,
    entity_id       UUID,
    reason          TEXT,
    metadata        JSONB,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_groups_search ON study_groups (status, department_id, subject_name);
CREATE INDEX IF NOT EXISTS idx_groups_inactivity ON study_groups (status, last_activity_at);
CREATE INDEX IF NOT EXISTS idx_memberships_user_active ON group_memberships (user_id, is_active);
CREATE INDEX IF NOT EXISTS idx_join_requests_group_status ON join_requests (group_id, status, waitlist_position);
CREATE INDEX IF NOT EXISTS idx_messages_group_time ON group_messages (group_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_queue ON reports (status, department_id, assigned_to);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications (user_id, is_read, created_at DESC);

INSERT INTO system_configs (config_key, config_value, description) VALUES
('allowed_email_domains', 'student.hcmus.edu.vn,hcmus.edu.vn', 'Danh sách domain email trường được phép đăng ký (BR-01)'),
('max_active_groups_per_student', '10', 'Số nhóm hoạt động tối đa mỗi sinh viên (BR-03)'),
('default_waitlist_limit', '5', 'Sĩ số tối đa danh sách chờ (OPEN-02)'),
('waitlist_hold_hours', '24', 'Thời gian giữ chỗ khi mời từ danh sách chờ (OPEN-02)'),
('message_delete_window_minutes', '15', 'Thời hạn xóa tin nhắn sau khi gửi (OPEN-01)'),
('file_delete_window_hours', '24', 'Thời hạn xóa tài liệu sau khi tải lên (OPEN-01)'),
('inactivity_warning_days', '14', 'Số ngày không tương tác trước khi cảnh báo (BR-12)'),
('inactivity_archive_grace_days', '7', 'Số ngày ân hạn sau cảnh báo trước khi lưu trữ (BR-12)'),
('archived_retention_days', '90', 'Thời gian lưu trữ nhóm tối thiểu trước khi xóa hẳn (OPEN-12)')
ON CONFLICT (config_key) DO NOTHING;