import logging
import secrets
from typing import Any

import bcrypt
from psycopg import Connection
from psycopg.errors import UniqueViolation
from psycopg_pool import ConnectionPool

from app.config.env import settings
from app.exceptions import AppError
from app.modules.auth.email_service import EmailDeliveryError, send_verification_otp
from app.modules.auth.schemas import RegisterRequest, VerifyEmailRequest

logger = logging.getLogger(__name__)


def _hash_secret(value: str) -> str:
    hashed_value = bcrypt.hashpw(
        value.encode("utf-8"),
        bcrypt.gensalt(rounds=settings.bcrypt_rounds),
    )
    return hashed_value.decode("utf-8")


def _verify_secret(value: str, hashed_value: str) -> bool:
    return bcrypt.checkpw(value.encode("utf-8"), hashed_value.encode("utf-8"))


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

                connection.execute(
                    """
                    INSERT INTO email_otps (user_id, otp_code_hash, expires_at)
                    VALUES (%s, %s, NOW() + (%s * INTERVAL '1 minute'))
                    """,
                    (user_row[0], otp_code_hash, settings.otp_ttl_minutes),
                )
        except UniqueViolation as error:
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


def verify_email(pool: ConnectionPool, payload: VerifyEmailRequest) -> dict[str, str]:
    email = str(payload.email)
    verification_error: AppError | None = None
    verified_user: dict[str, str] | None = None

    with pool.connection() as connection:
        with connection.transaction():
            user_row = connection.execute(
                "SELECT user_id, status FROM users WHERE email = %s FOR UPDATE",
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

            otp_row = connection.execute(
                """
                SELECT otp_id, otp_code_hash, attempt_count, expires_at > NOW()
                FROM email_otps
                WHERE user_id = %s AND is_used = FALSE
                ORDER BY created_at DESC
                LIMIT 1
                FOR UPDATE
                """,
                (user_row[0],),
            ).fetchone()

            if otp_row is None:
                raise AppError(
                    400,
                    "OTP_INVALID_OR_EXPIRED",
                    "Không tìm thấy OTP còn hiệu lực. Vui lòng yêu cầu gửi lại mã.",
                )
            if not otp_row[3]:
                connection.execute(
                    "UPDATE email_otps SET is_used = TRUE WHERE otp_id = %s",
                    (otp_row[0],),
                )
                verification_error = AppError(
                    400,
                    "OTP_EXPIRED",
                    "Mã OTP đã hết hạn. Vui lòng yêu cầu gửi lại mã.",
                )
            elif otp_row[2] >= settings.otp_max_attempts:
                connection.execute(
                    "UPDATE email_otps SET is_used = TRUE WHERE otp_id = %s",
                    (otp_row[0],),
                )
                verification_error = AppError(
                    429,
                    "OTP_ATTEMPTS_EXCEEDED",
                    "Bạn đã vượt quá số lần thử OTP. Vui lòng yêu cầu mã mới.",
                )

            if verification_error is None:
                is_code_valid = _verify_secret(payload.otp, otp_row[1])
            else:
                is_code_valid = False

            if verification_error is None and not is_code_valid:
                next_attempt_count = otp_row[2] + 1
                connection.execute(
                    """
                    UPDATE email_otps
                    SET attempt_count = %s, is_used = %s
                    WHERE otp_id = %s
                    """,
                    (
                        next_attempt_count,
                        next_attempt_count >= settings.otp_max_attempts,
                        otp_row[0],
                    ),
                )
                verification_error = (
                    AppError(
                        429,
                        "OTP_ATTEMPTS_EXCEEDED",
                        "Bạn đã vượt quá số lần thử OTP. Vui lòng yêu cầu mã mới.",
                    )
                    if next_attempt_count >= settings.otp_max_attempts
                    else AppError(400, "OTP_INVALID", "Mã OTP không chính xác.")
                )
            elif verification_error is None:
                connection.execute(
                    "UPDATE email_otps SET is_used = TRUE WHERE otp_id = %s",
                    (otp_row[0],),
                )
                connection.execute(
                    """
                    UPDATE users
                    SET status = 'Active', updated_at = NOW()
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
                SELECT user_id, email, full_name, status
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

            latest_otp = connection.execute(
                """
                SELECT otp_id, created_at, resend_count
                FROM email_otps
                WHERE user_id = %s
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
              AND otp_id <> %s
              AND is_used = FALSE
            """,
            (user_row[0], otp_id),
        )

    return {"email": email}
