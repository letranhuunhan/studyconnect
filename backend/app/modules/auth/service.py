from datetime import datetime, timedelta, timezone
import logging
import secrets
from typing import Any
import uuid

import bcrypt
import jwt
from psycopg import Connection
from psycopg.errors import ForeignKeyViolation, UniqueViolation
from psycopg_pool import ConnectionPool

from app.config.env import settings
from app.exceptions import AppError
from app.modules.auth.email_service import (
    EmailDeliveryError,
    send_password_reset_otp,
    send_verification_otp,
)
from app.modules.auth.schemas import (
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    VerifyEmailRequest,
)

logger = logging.getLogger(__name__)

# Hash giả cố định để cân bằng thời gian bcrypt khi email không tồn tại (chống timing attack)
DUMMY_PASSWORD_HASH = bcrypt.hashpw(
    b"dummy-password-for-timing",
    bcrypt.gensalt(rounds=settings.bcrypt_rounds),
).decode("utf-8")


def _hash_secret(value: str) -> str:
    hashed_value = bcrypt.hashpw(
        value.encode("utf-8"),
        bcrypt.gensalt(rounds=settings.bcrypt_rounds),
    )
    return hashed_value.decode("utf-8")


def _verify_secret(value: str, hashed_value: str) -> bool:
    encoded = value.encode("utf-8")
    if len(encoded) > 72:
        return False
    return bcrypt.checkpw(encoded, hashed_value.encode("utf-8"))


def _ensure_user_is_active(status: str) -> None:
    """Chặn tài khoản chưa xác thực hoặc đang bị khóa theo quy tắc FR-AUTH-04."""
    if status == "Pending Verification":
        raise AppError(403, "ACCOUNT_NOT_VERIFIED", "Tài khoản chưa xác thực OTP.")
    if status in {"Temporarily Suspended", "Disabled"}:
        raise AppError(403, "ACCOUNT_LOCKED", "Tài khoản đang bị khóa.")
    if status != "Active":
        raise AppError(403, "ACCOUNT_INACTIVE", "Tài khoản hiện không ở trạng thái hoạt động.")


def _fetch_user_role_and_faculty(
    connection: Connection,
    user_id: Any,
) -> tuple[str, str | None]:
    """Lấy vai trò hệ thống cao nhất và mã khoa (department_id) của người dùng."""
    role_row = connection.execute(
        """
        SELECT role::text, department_id
        FROM user_role_assignments
        WHERE user_id = %s
        ORDER BY CASE role
            WHEN 'SchoolAdmin' THEN 1
            WHEN 'DepartmentAdmin' THEN 2
            WHEN 'Moderator' THEN 3
            WHEN 'Student' THEN 4
            ELSE 5
        END, created_at ASC
        LIMIT 1
        """,
        (user_id,),
    ).fetchone()

    role = role_row[0] if role_row is not None else "Student"
    department_id = role_row[1] if role_row is not None else None

    if department_id is None:
        profile_row = connection.execute(
            "SELECT department_id FROM student_profiles WHERE user_id = %s",
            (user_id,),
        ).fetchone()
        if profile_row is not None:
            department_id = profile_row[0]

    faculty_id = str(department_id) if department_id is not None else None
    return role, faculty_id


def _create_access_token(user_id: str, email: str, role: str) -> str:
    """Ký JWT access token bằng khóa bí mật cấu hình trong env."""
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(minutes=settings.jwt_expire_minutes)
    payload = {
        "sub": user_id,
        "email": email,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    return jwt.encode(
        payload,
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )


def _get_allowed_email_domains(connection: Connection) -> set[str]:
    row = connection.execute(
        "SELECT config_value FROM system_configs WHERE config_key = %s",
        ("allowed_email_domains",),
    ).fetchone()

    config_value = row[0] if row is not None else None
    domains = {
        domain.strip().lower()
        for domain in (config_value or "").split(",")
        if domain.strip()
    }

    if not domains:
        fallback_value = settings.allowed_email_domains_fallback
        if not fallback_value:
            raise AppError(
                500,
                "EMAIL_DOMAIN_CONFIG_MISSING",
                "Chưa cấu hình domain email trường trong database hoặc biến fallback.",
            )
        logger.warning(
            "Using ALLOWED_EMAIL_DOMAINS_FALLBACK because system_configs.allowed_email_domains is missing"
        )
        domains = {
            domain.strip().lower()
            for domain in fallback_value.split(",")
            if domain.strip()
        }
        if not domains:
            raise AppError(
                500,
                "EMAIL_DOMAIN_CONFIG_INVALID",
                "Cấu hình domain email trường không hợp lệ.",
            )
    return domains


def register_user(pool: ConnectionPool, payload: RegisterRequest) -> dict[str, Any]:
    email = str(payload.email)
    email_domain = email.rpartition("@")[2].lower()

    with pool.connection() as connection:
        if email_domain not in _get_allowed_email_domains(connection):
            raise AppError(
                400,
                "EMAIL_DOMAIN_NOT_ALLOWED",
                "Email phải thuộc domain được trường cho phép.",
            )

        existing_user = connection.execute(
            "SELECT status FROM users WHERE email = %s",
            (email,),
        ).fetchone()

        if existing_user is not None:
            if existing_user[0] == "Pending Verification":
                raise AppError(
                    409,
                    "EMAIL_VERIFICATION_PENDING",
                    "Email đang chờ xác thực. Hãy yêu cầu gửi lại OTP.",
                )
            raise AppError(409, "EMAIL_ALREADY_REGISTERED", "Email này đã được đăng ký.")

        password_hash = _hash_secret(payload.password)
        otp_code = f"{secrets.randbelow(1_000_000):06d}"
        otp_code_hash = _hash_secret(otp_code)

        try:
            with connection.transaction():
                user_row = connection.execute(
                    """
                    INSERT INTO users (email, password_hash, full_name)
                    VALUES (%s, %s, %s)
                    RETURNING user_id
                    """,
                    (email, password_hash, payload.full_name),
                ).fetchone()
                user_id = str(user_row[0])

                # [FR-AUTH-01, OPEN-10, AC-01] Lưu MSSV & Khoa/Ngành tự khai báo khi đăng ký
                if (
                    payload.student_code is not None
                    or payload.department_id is not None
                    or payload.major is not None
                ):
                    connection.execute(
                        """
                        INSERT INTO student_profiles (
                            user_id, student_code, department_id, major
                        )
                        VALUES (%s, %s, %s, %s)
                        """,
                        (
                            user_row[0],
                            payload.student_code,
                            payload.department_id,
                            payload.major,
                        ),
                    )

                connection.execute(
                    """
                    INSERT INTO email_otps (user_id, otp_code_hash, expires_at)
                    VALUES (%s, %s, NOW() + (%s * INTERVAL '1 minute'))
                    """,
                    (user_row[0], otp_code_hash, settings.otp_ttl_minutes),
                )
        except ForeignKeyViolation as error:
            raise AppError(
                400,
                "INVALID_DEPARTMENT",
                "Khoa/Bộ môn (department_id) không tồn tại.",
            ) from error
        except UniqueViolation as error:
            constraint = getattr(getattr(error, "diag", None), "constraint_name", "") or ""
            if "student_code" in constraint or "student_profiles" in constraint:
                raise AppError(
                    409,
                    "STUDENT_CODE_ALREADY_EXISTS",
                    "Mã số sinh viên này đã được đăng ký.",
                ) from error
            raise AppError(
                409,
                "EMAIL_ALREADY_REGISTERED",
                "Email này đã được đăng ký.",
            ) from error

    try:
        send_verification_otp(
            email,
            payload.full_name,
            otp_code,
            settings.otp_ttl_minutes,
        )
    except EmailDeliveryError as error:
        logger.exception("Failed to deliver registration OTP")
        with pool.connection() as connection:
            connection.execute(
                "DELETE FROM users WHERE user_id = %s AND status = 'Pending Verification'",
                (user_row[0],),
            )
        raise AppError(
            503,
            "OTP_DELIVERY_FAILED",
            "Không thể gửi mã xác thực. Vui lòng thử lại sau.",
        ) from error

    return {"userId": user_id, "email": email}


def _verify_latest_otp_for_user(
    connection: Connection,
    user_id: Any,
    otp_code: str,
    purpose: str,
) -> AppError | None:
    """Kiểm tra OTP mới nhất theo purpose; tự ghi nhận attempt_count và khóa OTP nếu sai quá giới hạn."""
    otp_row = connection.execute(
        """
        SELECT otp_id, otp_code_hash, attempt_count, expires_at > NOW()
        FROM email_otps
        WHERE user_id = %s
          AND purpose = %s
          AND is_used = FALSE
        ORDER BY created_at DESC
        LIMIT 1
        FOR UPDATE
        """,
        (user_id, purpose),
    ).fetchone()

    if otp_row is None:
        return AppError(
            400,
            "OTP_INVALID_OR_EXPIRED",
            "Không tìm thấy OTP còn hiệu lực. Vui lòng yêu cầu gửi lại mã.",
        )

    if not otp_row[3]:
        connection.execute(
            "UPDATE email_otps SET is_used = TRUE WHERE otp_id = %s",
            (otp_row[0],),
        )
        return AppError(
            400,
            "OTP_EXPIRED",
            "Mã OTP đã hết hạn. Vui lòng yêu cầu gửi lại mã.",
        )

    if otp_row[2] >= settings.otp_max_attempts:
        connection.execute(
            "UPDATE email_otps SET is_used = TRUE WHERE otp_id = %s",
            (otp_row[0],),
        )
        connection.execute(
            """
            UPDATE users
            SET otp_locked_until = NOW() + (%s * INTERVAL '1 minute'), updated_at = NOW()
            WHERE user_id = %s
            """,
            (settings.otp_lockout_minutes, user_id),
        )
        return AppError(
            429,
            "OTP_ATTEMPTS_EXCEEDED",
            f"Bạn đã xác thực OTP thất bại quá số lần quy định. Chức năng xác thực bị khóa trong {settings.otp_lockout_minutes} phút.",
        )

    if not _verify_secret(otp_code, otp_row[1]):
        next_attempt_count = otp_row[2] + 1
        reached_limit = next_attempt_count >= settings.otp_max_attempts
        connection.execute(
            """
            UPDATE email_otps
            SET attempt_count = %s, is_used = %s
            WHERE otp_id = %s
            """,
            (next_attempt_count, reached_limit, otp_row[0]),
        )
        if reached_limit:
            connection.execute(
                """
                UPDATE users
                SET otp_locked_until = NOW() + (%s * INTERVAL '1 minute'), updated_at = NOW()
                WHERE user_id = %s
                """,
                (settings.otp_lockout_minutes, user_id),
            )
            return AppError(
                429,
                "OTP_ATTEMPTS_EXCEEDED",
                f"Bạn đã xác thực OTP thất bại quá số lần quy định. Chức năng xác thực bị khóa trong {settings.otp_lockout_minutes} phút.",
            )
        return AppError(400, "OTP_INVALID", "Mã OTP không chính xác.")

    connection.execute(
        "UPDATE email_otps SET is_used = TRUE WHERE otp_id = %s",
        (otp_row[0],),
    )
    return None


def verify_email(pool: ConnectionPool, payload: VerifyEmailRequest) -> dict[str, str]:
    email = str(payload.email)
    verification_error: AppError | None = None
    verified_user: dict[str, str] | None = None

    with pool.connection() as connection:
        with connection.transaction():
            user_row = connection.execute(
                """
                SELECT
                    user_id,
                    status,
                    (otp_locked_until IS NOT NULL AND otp_locked_until > NOW()) AS is_otp_locked
                FROM users
                WHERE email = %s
                FOR UPDATE
                """,
                (email,),
            ).fetchone()

            if user_row is None:
                raise AppError(404, "USER_NOT_FOUND", "Không tìm thấy tài khoản.")
            if user_row[1] != "Pending Verification":
                raise AppError(
                    409,
                    "EMAIL_ALREADY_VERIFIED",
                    "Email đã được xác thực hoặc tài khoản không thể kích hoạt.",
                )
            if user_row[2]:
                raise AppError(
                    429,
                    "OTP_LOCKED",
                    f"Chức năng xác thực OTP đang bị khóa trong {settings.otp_lockout_minutes} phút do nhập sai nhiều lần.",
                )

            verification_error = _verify_latest_otp_for_user(
                connection,
                user_row[0],
                payload.otp,
                purpose="verify_email",
            )
            if verification_error is None:
                connection.execute(
                    """
                    UPDATE users
                    SET status = 'Active', otp_locked_until = NULL, updated_at = NOW()
                    WHERE user_id = %s
                    """,
                    (user_row[0],),
                )
                connection.execute(
                    """
                    INSERT INTO student_profiles (user_id)
                    VALUES (%s)
                    ON CONFLICT (user_id) DO NOTHING
                    """,
                    (user_row[0],),
                )
                connection.execute(
                    """
                    INSERT INTO user_role_assignments (user_id, role)
                    SELECT %s, 'Student'
                    WHERE NOT EXISTS (
                        SELECT 1
                        FROM user_role_assignments
                        WHERE user_id = %s
                          AND role = 'Student'
                          AND department_id IS NULL
                    )
                    """,
                    (user_row[0], user_row[0]),
                )
                verified_user = {"userId": str(user_row[0]), "email": email}

    if verification_error is not None:
        raise verification_error
    if verified_user is None:
        raise AppError(500, "EMAIL_VERIFICATION_FAILED", "Không thể xác thực email.")
    return verified_user


def resend_otp(pool: ConnectionPool, email: str) -> dict[str, str]:
    otp_code = f"{secrets.randbelow(1_000_000):06d}"
    otp_code_hash = _hash_secret(otp_code)
    otp_id: Any | None = None
    resend_count = 1

    with pool.connection() as connection:
        with connection.transaction():
            user_row = connection.execute(
                """
                SELECT
                    user_id,
                    email,
                    full_name,
                    status,
                    (otp_locked_until IS NOT NULL AND otp_locked_until > NOW()) AS is_otp_locked
                FROM users
                WHERE email = %s
                FOR UPDATE
                """,
                (email,),
            ).fetchone()

            if user_row is None:
                raise AppError(404, "USER_NOT_FOUND", "Không tìm thấy tài khoản.")
            if user_row[3] != "Pending Verification":
                raise AppError(409, "EMAIL_ALREADY_VERIFIED", "Tài khoản đã được xác thực.")
            if user_row[4]:
                raise AppError(
                    429,
                    "OTP_LOCKED",
                    f"Chức năng xác thực OTP đang bị khóa trong {settings.otp_lockout_minutes} phút do nhập sai nhiều lần.",
                )

            connection.execute(
                "UPDATE users SET otp_locked_until = NULL WHERE user_id = %s AND otp_locked_until IS NOT NULL",
                (user_row[0],),
            )

            latest_otp = connection.execute(
                """
                SELECT otp_id, created_at, resend_count
                FROM email_otps
                WHERE user_id = %s
                  AND purpose = 'verify_email'
                ORDER BY created_at DESC
                LIMIT 1
                FOR UPDATE
                """,
                (user_row[0],),
            ).fetchone()

            recent_send_count = connection.execute(
                """
                SELECT COUNT(*)
                FROM email_otps
                WHERE user_id = %s
                  AND purpose = 'verify_email'
                  AND created_at >= NOW() - INTERVAL '1 hour'
                """,
                (user_row[0],),
            ).fetchone()[0]
            if recent_send_count >= settings.otp_resend_max_per_hour:
                raise AppError(
                    429,
                    "OTP_RESEND_LIMIT_REACHED",
                    "Bạn đã yêu cầu quá nhiều mã OTP trong một giờ. Vui lòng thử lại sau.",
                )

            if latest_otp is not None:
                cooldown = connection.execute(
                    """
                    SELECT NOW() - %s < (%s * INTERVAL '1 second')
                    """,
                    (latest_otp[1], settings.otp_resend_cooldown_seconds),
                ).fetchone()[0]
                if cooldown:
                    raise AppError(
                        429,
                        "OTP_RESEND_COOLDOWN",
                        "Vui lòng đợi trước khi yêu cầu gửi lại OTP.",
                    )
                resend_count = latest_otp[2] + 1

            otp_row = connection.execute(
                """
                INSERT INTO email_otps (
                    user_id,
                    otp_code_hash,
                    expires_at,
                    resend_count
                )
                VALUES (
                    %s,
                    %s,
                    NOW() + (%s * INTERVAL '1 minute'),
                    %s
                )
                RETURNING otp_id
                """,
                (
                    user_row[0],
                    otp_code_hash,
                    settings.otp_ttl_minutes,
                    resend_count,
                ),
            ).fetchone()
            otp_id = otp_row[0]

    try:
        send_verification_otp(
            user_row[1],
            user_row[2],
            otp_code,
            settings.otp_ttl_minutes,
        )
    except EmailDeliveryError as error:
        logger.exception("Failed to deliver resent OTP")
        with pool.connection() as connection:
            connection.execute(
                "DELETE FROM email_otps WHERE otp_id = %s AND is_used = FALSE",
                (otp_id,),
            )
        raise AppError(
            503,
            "OTP_DELIVERY_FAILED",
            "Không thể gửi mã xác thực. Vui lòng thử lại sau.",
        ) from error

    with pool.connection() as connection:
        connection.execute(
            """
            UPDATE email_otps
            SET is_used = TRUE
            WHERE user_id = %s
              AND purpose = 'verify_email'
              AND otp_id <> %s
              AND is_used = FALSE
            """,
            (user_row[0], otp_id),
        )

    return {"email": email}


def request_password_reset(pool: ConnectionPool, email: str) -> dict[str, str]:
    """Tạo và gửi OTP khôi phục mật khẩu cho tài khoản Active; tôn trọng cooldown và lockout."""
    otp_code = f"{secrets.randbelow(1_000_000):06d}"
    otp_code_hash = _hash_secret(otp_code)
    otp_id: Any | None = None
    resend_count = 1
    user_id_raw: Any | None = None
    full_name = ""

    with pool.connection() as connection:
        with connection.transaction():
            user_row = connection.execute(
                """
                SELECT
                    user_id,
                    email,
                    full_name,
                    status::text,
                    (otp_locked_until IS NOT NULL AND otp_locked_until > NOW()) AS is_otp_locked
                FROM users
                WHERE email = %s
                FOR UPDATE
                """,
                (email,),
            ).fetchone()

            if user_row is None:
                return {"email": email}

            user_id_raw, email, full_name, status, is_otp_locked = user_row
            _ensure_user_is_active(status)

            if is_otp_locked:
                raise AppError(
                    429,
                    "OTP_LOCKED",
                    f"Chức năng xác thực OTP đang bị khóa trong {settings.otp_lockout_minutes} phút do nhập sai nhiều lần.",
                )

            connection.execute(
                "UPDATE users SET otp_locked_until = NULL WHERE user_id = %s AND otp_locked_until IS NOT NULL",
                (user_id_raw,),
            )

            latest_otp = connection.execute(
                """
                SELECT otp_id, created_at, resend_count
                FROM email_otps
                WHERE user_id = %s
                  AND purpose = 'password_reset'
                ORDER BY created_at DESC
                LIMIT 1
                FOR UPDATE
                """,
                (user_id_raw,),
            ).fetchone()

            recent_send_count = connection.execute(
                """
                SELECT COUNT(*)
                FROM email_otps
                WHERE user_id = %s
                  AND purpose = 'password_reset'
                  AND created_at >= NOW() - INTERVAL '1 hour'
                """,
                (user_id_raw,),
            ).fetchone()[0]
            if recent_send_count >= settings.otp_resend_max_per_hour:
                raise AppError(
                    429,
                    "OTP_RESEND_LIMIT_REACHED",
                    "Bạn đã yêu cầu quá nhiều mã OTP trong một giờ. Vui lòng thử lại sau.",
                )

            if latest_otp is not None:
                cooldown = connection.execute(
                    "SELECT NOW() - %s < (%s * INTERVAL '1 second')",
                    (latest_otp[1], settings.otp_resend_cooldown_seconds),
                ).fetchone()[0]
                if cooldown:
                    raise AppError(
                        429,
                        "OTP_RESEND_COOLDOWN",
                        "Vui lòng đợi trước khi yêu cầu gửi lại OTP.",
                    )
                resend_count = latest_otp[2] + 1

            otp_row = connection.execute(
                """
                INSERT INTO email_otps (
                    user_id,
                    otp_code_hash,
                    expires_at,
                    resend_count,
                    purpose
                )
                VALUES (
                    %s,
                    %s,
                    NOW() + (%s * INTERVAL '1 minute'),
                    %s,
                    'password_reset'
                )
                RETURNING otp_id
                """,
                (
                    user_id_raw,
                    otp_code_hash,
                    settings.otp_ttl_minutes,
                    resend_count,
                ),
            ).fetchone()
            otp_id = otp_row[0]

    try:
        send_password_reset_otp(
            email,
            full_name,
            otp_code,
            settings.otp_ttl_minutes,
        )
    except EmailDeliveryError as error:
        logger.exception("Failed to deliver password reset OTP")
        with pool.connection() as connection:
            connection.execute(
                "DELETE FROM email_otps WHERE otp_id = %s AND is_used = FALSE",
                (otp_id,),
            )
        raise AppError(
            503,
            "OTP_DELIVERY_FAILED",
            "Không thể gửi mã OTP khôi phục mật khẩu. Vui lòng thử lại sau.",
        ) from error

    with pool.connection() as connection:
        connection.execute(
            """
            UPDATE email_otps
            SET is_used = TRUE
            WHERE user_id = %s
              AND purpose = 'password_reset'
              AND otp_id <> %s
              AND is_used = FALSE
            """,
            (user_id_raw, otp_id),
        )

    return {"email": email}


def reset_password_with_otp(
    pool: ConnectionPool,
    payload: ResetPasswordRequest,
) -> dict[str, str]:
    """Xác thực OTP khôi phục và cập nhật mật khẩu mới đã băm bcrypt."""
    email = str(payload.email)
    verification_error: AppError | None = None
    updated_user: dict[str, str] | None = None
    new_password_hash = _hash_secret(payload.new_password)

    with pool.connection() as connection:
        with connection.transaction():
            user_row = connection.execute(
                """
                SELECT
                    user_id,
                    status::text,
                    (otp_locked_until IS NOT NULL AND otp_locked_until > NOW()) AS is_otp_locked
                FROM users
                WHERE email = %s
                FOR UPDATE
                """,
                (email,),
            ).fetchone()

            if user_row is None:
                raise AppError(
                    400,
                    "OTP_INVALID_OR_EXPIRED",
                    "Mã OTP không đúng hoặc đã hết hạn.",
                )

            user_id_raw, status, is_otp_locked = user_row
            _ensure_user_is_active(status)

            if is_otp_locked:
                raise AppError(
                    429,
                    "OTP_LOCKED",
                    f"Chức năng xác thực OTP đang bị khóa trong {settings.otp_lockout_minutes} phút do nhập sai nhiều lần.",
                )

            verification_error = _verify_latest_otp_for_user(
                connection,
                user_id_raw,
                payload.otp,
                purpose="password_reset",
            )
            if verification_error is None:
                connection.execute(
                    """
                    UPDATE users
                    SET password_hash = %s,
                        otp_locked_until = NULL,
                        updated_at = NOW()
                    WHERE user_id = %s
                    """,
                    (new_password_hash, user_id_raw),
                )
                updated_user = {"userId": str(user_id_raw), "email": email}

    if verification_error is not None:
        raise verification_error
    if updated_user is None:
        raise AppError(500, "PASSWORD_RESET_FAILED", "Không thể đặt lại mật khẩu.")
    return updated_user


def login_user(pool: ConnectionPool, payload: LoginRequest) -> dict[str, Any]:
    """[FR-AUTH-04, AC-02] Đăng nhập bằng email/password, kiểm tra trạng thái Active và cấp JWT."""
    email = str(payload.email)

    with pool.connection() as connection:
        user_row = connection.execute(
            """
            SELECT user_id, email, password_hash, full_name, status::text
            FROM users
            WHERE email = %s
            """,
            (email,),
        ).fetchone()

        if user_row is None:
            _verify_secret(payload.password, DUMMY_PASSWORD_HASH)
            raise AppError(401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng.")

        user_id_raw, user_email, password_hash, full_name, status = user_row

        # Kiểm tra mật khẩu trước khi kiểm tra trạng thái tài khoản để tránh dò trạng thái email (User Enumeration)
        if not _verify_secret(payload.password, password_hash):
            raise AppError(401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng.")

        _ensure_user_is_active(status)

        role, faculty_id = _fetch_user_role_and_faculty(connection, user_id_raw)

    user_id = str(user_id_raw)
    access_token = _create_access_token(user_id, user_email, role)

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": {
            "id": user_id,
            "email": user_email,
            "full_name": full_name,
            "role": role,
            "faculty_id": faculty_id,
            "status": status,
        },
    }


def get_active_user_by_id(pool: ConnectionPool, user_id: str) -> dict[str, Any]:
    """Truy vấn user hiện tại từ DB theo user_id trong JWT và xác minh còn Active."""
    try:
        parsed_user_id = uuid.UUID(user_id)
    except ValueError as error:
        raise AppError(401, "INVALID_TOKEN", "Token xác thực không hợp lệ.") from error

    with pool.connection() as connection:
        user_row = connection.execute(
            """
            SELECT user_id, email, full_name, status::text
            FROM users
            WHERE user_id = %s
            """,
            (parsed_user_id,),
        ).fetchone()

        if user_row is None:
            raise AppError(
                401,
                "UNAUTHORIZED",
                "Tài khoản không tồn tại hoặc phiên đăng nhập không hợp lệ.",
            )

        user_id_raw, user_email, full_name, status = user_row
        _ensure_user_is_active(status)
        role, faculty_id = _fetch_user_role_and_faculty(connection, user_id_raw)

    return {
        "id": str(user_id_raw),
        "email": user_email,
        "full_name": full_name,
        "role": role,
        "faculty_id": faculty_id,
        "status": status,
    }
