from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
import uuid

from fastapi import FastAPI
from fastapi.testclient import TestClient
import jwt
from psycopg_pool import ConnectionPool
import pytest

from app.config.db import check_database_connection, create_pool
from app.config.env import settings
from app.middlewares.error_handler import register_error_handlers
from app.modules.auth.routes import router as auth_router


@asynccontextmanager
async def _test_lifespan(app: FastAPI) -> AsyncIterator[None]:
    pool: ConnectionPool = create_pool()
    try:
        check_database_connection(pool)
        app.state.db_pool = pool
        yield
    finally:
        pool.close()


def _create_auth_test_app() -> FastAPI:
    app = FastAPI(title="StudyConnect Auth Test", lifespan=_test_lifespan)
    register_error_handlers(app)
    app.include_router(auth_router, prefix="/api/auth")
    return app


def _make_school_email() -> str:
    return f"tv03_{uuid.uuid4().hex[:10]}@student.hcmus.edu.vn"


def _get_pool(app: FastAPI) -> ConnectionPool:
    pool: ConnectionPool | None = getattr(app.state, "db_pool", None)
    assert pool is not None, (
        "PostgreSQL chưa sẵn sàng: cần bật DB và cấu hình DATABASE_URL để chạy test TV-03."
    )
    return pool


def _register_payload(
    email: str,
    full_name: str = "Nguyen Van A",
    password: str = "Password123!",
) -> dict[str, str]:
    return {
        "email": email,
        "full_name": full_name,
        "password": password,
    }


def _pick_wrong_otp(real_otp: str) -> str:
    return "000000" if real_otp != "000000" else "111111"


@pytest.fixture
def client() -> Iterator[TestClient]:
    """Khởi động app Auth test với lifespan để mở db_pool trong suốt test."""
    test_app = _create_auth_test_app()
    with TestClient(test_app) as test_client:
        _get_pool(test_app)
        yield test_client


@pytest.fixture
def created_emails(client: TestClient) -> Iterator[list[str]]:
    """Lưu danh sách email test đã tạo và luôn dọn sạch DB trong khối finally."""
    emails: list[str] = []
    try:
        yield emails
    finally:
        pool: ConnectionPool | None = getattr(client.app.state, "db_pool", None)
        if emails and pool is not None:
            with pool.connection() as conn:
                conn.execute("DELETE FROM users WHERE email = ANY(%s)", (emails,))


@pytest.fixture
def capture_otp(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    """Thay thế send_verification_otp bằng hàm giả để bắt lại otp_code."""
    captured_otps: list[str] = []

    def fake_send_verification_otp(
        email: str,
        full_name: str,
        otp_code: str,
        expires_in_minutes: int,
    ) -> None:
        captured_otps.append(otp_code)

    monkeypatch.setattr(
        "app.modules.auth.service.send_verification_otp",
        fake_send_verification_otp,
    )
    return captured_otps


@pytest.fixture
def capture_reset_otp(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    """Thay thế send_password_reset_otp bằng hàm giả để bắt lại otp_code khôi phục."""
    captured_otps: list[str] = []

    def fake_send_reset_otp(
        email: str,
        full_name: str,
        otp_code: str,
        expires_in_minutes: int,
    ) -> None:
        captured_otps.append(otp_code)

    monkeypatch.setattr(
        "app.modules.auth.service.send_password_reset_otp",
        fake_send_reset_otp,
    )
    return captured_otps


def test_register_rejects_non_school_domain(
    client: TestClient,
    capture_otp: list[str],
) -> None:
    """[BR-01] Email ngoài domain được cấu hình bị từ chối với mã 400."""
    res = client.post(
        "/api/auth/register",
        json=_register_payload("nguoila@gmail.com"),
    )

    assert res.status_code == 400
    body = res.json()
    assert body["success"] is False
    assert body["errorCode"] == "EMAIL_DOMAIN_NOT_ALLOWED"
    assert capture_otp == []


def test_register_valid_and_duplicate_pending_email(
    client: TestClient,
    created_emails: list[str],
    capture_otp: list[str],
) -> None:
    """[BR-01, BR-02] Đăng ký hợp lệ trả 201; đăng ký trùng email chờ xác thực trả 409."""
    email = _make_school_email()
    created_emails.append(email)

    first_res = client.post("/api/auth/register", json=_register_payload(email))
    assert first_res.status_code == 201
    first_body = first_res.json()
    assert first_body["success"] is True
    assert first_body["data"]["email"] == email
    assert first_body["data"]["status"] == "Pending Verification"
    assert len(capture_otp) == 1
    assert len(capture_otp[0]) == 6

    duplicate_res = client.post("/api/auth/register", json=_register_payload(email))
    assert duplicate_res.status_code == 409
    duplicate_body = duplicate_res.json()
    assert duplicate_body["success"] is False
    assert duplicate_body["errorCode"] == "EMAIL_VERIFICATION_PENDING"


def test_verify_otp_wrong_then_exceeds_max_attempts(
    client: TestClient,
    created_emails: list[str],
    capture_otp: list[str],
) -> None:
    """[FR-AUTH-03] OTP hiệu lực 2 phút; sai 5 lần trả 429 và khóa xác thực/gửi lại trong 5 phút."""
    assert settings.otp_ttl_minutes == 2
    assert settings.otp_lockout_minutes == 5

    email = _make_school_email()
    created_emails.append(email)

    register_res = client.post("/api/auth/register", json=_register_payload(email))
    assert register_res.status_code == 201
    real_otp = capture_otp[-1]

    with _get_pool(client.app).connection() as conn:
        ttl_row = conn.execute(
            """
            SELECT EXTRACT(EPOCH FROM (expires_at - created_at))
            FROM email_otps
            WHERE user_id = (SELECT user_id FROM users WHERE email = %s)
            """,
            (email,),
        ).fetchone()
    assert ttl_row is not None
    assert 115 <= float(ttl_row[0]) <= 125

    wrong_otp = _pick_wrong_otp(real_otp)

    for _ in range(settings.otp_max_attempts - 1):
        res = client.post(
            "/api/auth/verify-otp",
            json={"email": email, "otp": wrong_otp},
        )
        assert res.status_code == 400
        assert res.json()["errorCode"] == "OTP_INVALID"

    lockout_res = client.post(
        "/api/auth/verify-otp",
        json={"email": email, "otp": wrong_otp},
    )
    assert lockout_res.status_code == 429
    assert lockout_res.json()["errorCode"] == "OTP_ATTEMPTS_EXCEEDED"

    # Kiểm tra trong thời gian khóa 5 phút: cả verify-otp và resend-otp đều bị chặn 429 OTP_LOCKED
    with _get_pool(client.app).connection() as conn:
        lock_row = conn.execute(
            """
            SELECT EXTRACT(EPOCH FROM (otp_locked_until - NOW()))
            FROM users
            WHERE email = %s
            """,
            (email,),
        ).fetchone()
    assert lock_row is not None and lock_row[0] is not None
    assert 280 <= float(lock_row[0]) <= 305

    blocked_verify = client.post(
        "/api/auth/verify-otp",
        json={"email": email, "otp": real_otp},
    )
    assert blocked_verify.status_code == 429
    assert blocked_verify.json()["errorCode"] == "OTP_LOCKED"

    blocked_resend = client.post("/api/auth/resend-otp", json={"email": email})
    assert blocked_resend.status_code == 429
    assert blocked_resend.json()["errorCode"] == "OTP_LOCKED"

    # Sau khi hết 5 phút khóa và hết cooldown gửi lại -> xin mã mới và kích hoạt thành công
    with _get_pool(client.app).connection() as conn:
        conn.execute(
            """
            UPDATE users
            SET otp_locked_until = NOW() - INTERVAL '5 seconds'
            WHERE email = %s
            """,
            (email,),
        )
        conn.execute(
            """
            UPDATE email_otps
            SET created_at = NOW() - (%s * INTERVAL '1 second') - INTERVAL '5 seconds'
            WHERE user_id = (SELECT user_id FROM users WHERE email = %s)
            """,
            (settings.otp_resend_cooldown_seconds, email),
        )

    resend_after_unlock = client.post("/api/auth/resend-otp", json={"email": email})
    assert resend_after_unlock.status_code == 200
    assert len(capture_otp) == 2

    verify_after_unlock = client.post(
        "/api/auth/verify-otp",
        json={"email": email, "otp": capture_otp[-1]},
    )
    assert verify_after_unlock.status_code == 200
    assert verify_after_unlock.json()["data"]["status"] == "Active"


def test_verify_otp_success_activates_user(
    client: TestClient,
    created_emails: list[str],
    capture_otp: list[str],
) -> None:
    """[BR-02] Nhập đúng OTP chuyển trạng thái tài khoản sang Active và khởi tạo hồ sơ/role."""
    email = _make_school_email()
    created_emails.append(email)

    register_res = client.post("/api/auth/register", json=_register_payload(email))
    assert register_res.status_code == 201
    real_otp = capture_otp[-1]

    verify_res = client.post(
        "/api/auth/verify-otp",
        json={"email": email, "otp": real_otp},
    )
    assert verify_res.status_code == 200
    verify_body = verify_res.json()
    assert verify_body["success"] is True
    assert verify_body["data"]["status"] == "Active"

    with _get_pool(client.app).connection() as conn:
        user_row = conn.execute(
            "SELECT user_id, status FROM users WHERE email = %s",
            (email,),
        ).fetchone()
        assert user_row is not None
        assert user_row[1] == "Active"

        profile_row = conn.execute(
            "SELECT user_id FROM student_profiles WHERE user_id = %s",
            (user_row[0],),
        ).fetchone()
        assert profile_row is not None

        role_row = conn.execute(
            "SELECT role FROM user_role_assignments WHERE user_id = %s",
            (user_row[0],),
        ).fetchone()
        assert role_row is not None
        assert role_row[0] == "Student"


def test_verify_otp_expired_returns_400(
    client: TestClient,
    created_emails: list[str],
    capture_otp: list[str],
) -> None:
    """[FR-AUTH-03] OTP hết hạn (sửa expires_at trong DB) bị từ chối với mã 400."""
    email = _make_school_email()
    created_emails.append(email)

    register_res = client.post("/api/auth/register", json=_register_payload(email))
    assert register_res.status_code == 201
    real_otp = capture_otp[-1]

    with _get_pool(client.app).connection() as conn:
        conn.execute(
            """
            UPDATE email_otps
            SET expires_at = NOW() - INTERVAL '1 minute'
            WHERE user_id = (SELECT user_id FROM users WHERE email = %s)
            """,
            (email,),
        )

    verify_res = client.post(
        "/api/auth/verify-otp",
        json={"email": email, "otp": real_otp},
    )
    assert verify_res.status_code == 400
    assert verify_res.json()["errorCode"] == "OTP_EXPIRED"


def test_resend_otp_within_cooldown_returns_429_and_succeeds_after_cooldown(
    client: TestClient,
    created_emails: list[str],
    capture_otp: list[str],
) -> None:
    """[FR-AUTH-03] Gửi lại OTP trong 60 giây trả 429; hết cooldown gửi lại thành công."""
    email = _make_school_email()
    created_emails.append(email)

    register_res = client.post("/api/auth/register", json=_register_payload(email))
    assert register_res.status_code == 201
    first_otp = capture_otp[-1]

    cooldown_res = client.post("/api/auth/resend-otp", json={"email": email})
    assert cooldown_res.status_code == 429
    assert cooldown_res.json()["errorCode"] == "OTP_RESEND_COOLDOWN"

    with _get_pool(client.app).connection() as conn:
        conn.execute(
            """
            UPDATE email_otps
            SET created_at = NOW() - (%s * INTERVAL '1 second') - INTERVAL '5 seconds'
            WHERE user_id = (SELECT user_id FROM users WHERE email = %s)
            """,
            (settings.otp_resend_cooldown_seconds, email),
        )

    resend_res = client.post("/api/auth/resend-otp", json={"email": email})
    assert resend_res.status_code == 200
    assert len(capture_otp) == 2
    new_otp = capture_otp[-1]

    # Mã OTP cũ đã bị vô hiệu hóa nếu khác mã mới; chỉ mã mới kích hoạt được tài khoản
    if first_otp != new_otp:
        old_verify_res = client.post(
            "/api/auth/verify-otp",
            json={"email": email, "otp": first_otp},
        )
        assert old_verify_res.status_code == 400

    new_verify_res = client.post(
        "/api/auth/verify-otp",
        json={"email": email, "otp": new_otp},
    )
    assert new_verify_res.status_code == 200
    assert new_verify_res.json()["data"]["status"] == "Active"


def _create_verified_account(
    client: TestClient,
    created_emails: list[str],
    capture_otp: list[str],
    email: str | None = None,
    password: str = "Password123!",
) -> str:
    account_email = email or _make_school_email()
    created_emails.append(account_email)

    reg_res = client.post(
        "/api/auth/register",
        json=_register_payload(account_email, password=password),
    )
    assert reg_res.status_code == 201

    verify_res = client.post(
        "/api/auth/verify-otp",
        json={"email": account_email, "otp": capture_otp[-1]},
    )
    assert verify_res.status_code == 200
    return account_email


def test_login_success_me_and_logout(
    client: TestClient,
    created_emails: list[str],
    capture_otp: list[str],
) -> None:
    """[FR-AUTH-04, AC-02] Đăng nhập thành công trả JWT; GET /me xác thực Bearer token; logout trả 200."""
    email = _create_verified_account(client, created_emails, capture_otp)

    login_res = client.post(
        "/api/auth/login",
        json={"email": f"  {email.upper()}  ", "password": "Password123!"},
    )
    assert login_res.status_code == 200
    body = login_res.json()
    assert body["success"] is True
    data = body["data"]
    assert data["token_type"] == "bearer"
    token = data["access_token"]
    assert isinstance(token, str) and len(token) > 20
    assert data["user"]["email"] == email
    assert data["user"]["role"] == "Student"
    assert data["user"]["status"] == "Active"
    assert data["user"]["full_name"] == "Nguyen Van A"

    decoded = jwt.decode(
        token,
        settings.jwt_secret_key,
        algorithms=[settings.jwt_algorithm],
    )
    assert decoded["sub"] == data["user"]["id"]
    assert decoded["email"] == email
    assert decoded["role"] == "Student"
    assert "exp" in decoded

    me_res = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_res.status_code == 200
    me_data = me_res.json()["data"]
    assert me_data["id"] == data["user"]["id"]
    assert me_data["email"] == email
    assert me_data["role"] == "Student"
    assert me_data["status"] == "Active"
    assert "faculty_id" in me_data

    logout_res = client.post("/api/auth/logout")
    assert logout_res.status_code == 200
    assert logout_res.json()["success"] is True


def test_login_rejects_unknown_email_and_wrong_password(
    client: TestClient,
    created_emails: list[str],
    capture_otp: list[str],
) -> None:
    """[FR-AUTH-04] Sai email hoặc sai mật khẩu trả 401 với thông báo chung."""
    unknown_res = client.post(
        "/api/auth/login",
        json={"email": _make_school_email(), "password": "Password123!"},
    )
    assert unknown_res.status_code == 401
    assert unknown_res.json()["errorCode"] == "INVALID_CREDENTIALS"

    email = _create_verified_account(client, created_emails, capture_otp)
    wrong_pw_res = client.post(
        "/api/auth/login",
        json={"email": email, "password": "WrongPassword!"},
    )
    assert wrong_pw_res.status_code == 401
    assert wrong_pw_res.json()["errorCode"] == "INVALID_CREDENTIALS"


def test_login_rejects_pending_and_locked_accounts(
    client: TestClient,
    created_emails: list[str],
    capture_otp: list[str],
) -> None:
    """[FR-AUTH-04] Tài khoản Pending Verification / Temporarily Suspended / Disabled bị từ chối với 403."""
    pending_email = _make_school_email()
    created_emails.append(pending_email)
    reg_res = client.post("/api/auth/register", json=_register_payload(pending_email))
    assert reg_res.status_code == 201

    pending_wrong_pw = client.post(
        "/api/auth/login",
        json={"email": pending_email, "password": "WrongPassword!"},
    )
    assert pending_wrong_pw.status_code == 401
    assert pending_wrong_pw.json()["errorCode"] == "INVALID_CREDENTIALS"

    pending_login = client.post(
        "/api/auth/login",
        json={"email": pending_email, "password": "Password123!"},
    )
    assert pending_login.status_code == 403
    assert pending_login.json()["errorCode"] == "ACCOUNT_NOT_VERIFIED"

    active_email = _create_verified_account(client, created_emails, capture_otp)
    for locked_status in ("Temporarily Suspended", "Disabled"):
        with _get_pool(client.app).connection() as conn:
            conn.execute(
                "UPDATE users SET status = %s WHERE email = %s",
                (locked_status, active_email),
            )
        locked_wrong_pw = client.post(
            "/api/auth/login",
            json={"email": active_email, "password": "WrongPassword!"},
        )
        assert locked_wrong_pw.status_code == 401
        assert locked_wrong_pw.json()["errorCode"] == "INVALID_CREDENTIALS"

        locked_login = client.post(
            "/api/auth/login",
            json={"email": active_email, "password": "Password123!"},
        )
        assert locked_login.status_code == 403
        assert locked_login.json()["errorCode"] == "ACCOUNT_LOCKED"


def test_me_rejects_missing_invalid_expired_token_and_locked_user(
    client: TestClient,
    created_emails: list[str],
    capture_otp: list[str],
) -> None:
    """[get_current_user] Thiếu/sai/hết hạn JWT trả 401; user vừa bị khóa trả 403."""
    no_header_res = client.get("/api/auth/me")
    assert no_header_res.status_code == 401
    assert no_header_res.json()["errorCode"] == "UNAUTHORIZED"

    bad_token_res = client.get(
        "/api/auth/me",
        headers={"Authorization": "Bearer invalid.jwt.token"},
    )
    assert bad_token_res.status_code == 401
    assert bad_token_res.json()["errorCode"] == "INVALID_TOKEN"

    email = _create_verified_account(client, created_emails, capture_otp)
    login_res = client.post(
        "/api/auth/login",
        json={"email": email, "password": "Password123!"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["data"]["access_token"]
    user_id = login_res.json()["data"]["user"]["id"]

    expired_token = jwt.encode(
        {
            "sub": user_id,
            "email": email,
            "role": "Student",
            "exp": int((datetime.now(timezone.utc) - timedelta(minutes=5)).timestamp()),
        },
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    expired_res = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {expired_token}"},
    )
    assert expired_res.status_code == 401
    assert expired_res.json()["errorCode"] == "TOKEN_EXPIRED"

    missing_exp_token = jwt.encode(
        {"sub": user_id, "email": email, "role": "Student"},
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    missing_exp_res = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {missing_exp_token}"},
    )
    assert missing_exp_res.status_code == 401
    assert missing_exp_res.json()["errorCode"] == "INVALID_TOKEN"

    missing_sub_token = jwt.encode(
        {
            "email": email,
            "role": "Student",
            "exp": int((datetime.now(timezone.utc) + timedelta(minutes=5)).timestamp()),
        },
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    missing_sub_res = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {missing_sub_token}"},
    )
    assert missing_sub_res.status_code == 401
    assert missing_sub_res.json()["errorCode"] == "INVALID_TOKEN"

    with _get_pool(client.app).connection() as conn:
        conn.execute(
            "UPDATE users SET status = 'Disabled' WHERE user_id = %s",
            (user_id,),
        )

    disabled_me_res = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert disabled_me_res.status_code == 403
    assert disabled_me_res.json()["errorCode"] == "ACCOUNT_LOCKED"


def test_login_unknown_email_runs_dummy_bcrypt_timing_guard(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """[Timing Attack] Email không tồn tại vẫn chạy bcrypt với DUMMY_PASSWORD_HASH trước khi trả 401."""
    from app.modules.auth import service as auth_service

    verify_calls: list[tuple[str, str]] = []
    original_verify = auth_service._verify_secret

    def spy_verify(value: str, hashed_value: str) -> bool:
        verify_calls.append((value, hashed_value))
        return original_verify(value, hashed_value)

    monkeypatch.setattr(auth_service, "_verify_secret", spy_verify)

    res = client.post(
        "/api/auth/login",
        json={"email": _make_school_email(), "password": "SomePassword123!"},
    )
    assert res.status_code == 401
    assert res.json()["errorCode"] == "INVALID_CREDENTIALS"
    assert len(verify_calls) == 1
    assert verify_calls[0][1] == auth_service.DUMMY_PASSWORD_HASH


def test_forgot_and_reset_password_happy_path(
    client: TestClient,
    created_emails: list[str],
    capture_otp: list[str],
    capture_reset_otp: list[str],
) -> None:
    """Khôi phục mật khẩu bằng OTP thành công, mật khẩu cũ bị từ chối và mật khẩu mới đăng nhập được."""
    unknown_res = client.post(
        "/api/auth/forgot-password",
        json={"email": _make_school_email()},
    )
    assert unknown_res.status_code == 200
    assert len(capture_reset_otp) == 0

    email = _make_school_email()
    created_emails.append(email)
    old_password = "OldPassword123!"
    new_password = "NewPassword456!"

    reg_res = client.post(
        "/api/auth/register",
        json=_register_payload(email, password=old_password),
    )
    assert reg_res.status_code == 201
    verify_res = client.post(
        "/api/auth/verify-otp",
        json={"email": email, "otp": capture_otp[-1]},
    )
    assert verify_res.status_code == 200

    forgot_res = client.post("/api/auth/forgot-password", json={"email": email})
    assert forgot_res.status_code == 200
    assert len(capture_reset_otp) == 1

    reset_res = client.post(
        "/api/auth/reset-password",
        json={
            "email": email,
            "otp": capture_reset_otp[-1],
            "newPassword": new_password,
        },
    )
    assert reset_res.status_code == 200
    assert reset_res.json()["data"]["email"] == email

    old_login = client.post(
        "/api/auth/login",
        json={"email": email, "password": old_password},
    )
    assert old_login.status_code == 401

    new_login = client.post(
        "/api/auth/login",
        json={"email": email, "password": new_password},
    )
    assert new_login.status_code == 200
    assert new_login.json()["data"]["access_token"]


def test_reset_password_lockout_after_five_wrong_attempts(
    client: TestClient,
    created_emails: list[str],
    capture_otp: list[str],
    capture_reset_otp: list[str],
) -> None:
    """Nhập sai OTP khôi phục 5 lần liên tiếp -> khóa chức năng OTP 5 phút."""
    email = _make_school_email()
    created_emails.append(email)

    assert client.post("/api/auth/register", json=_register_payload(email)).status_code == 201
    assert (
        client.post(
            "/api/auth/verify-otp",
            json={"email": email, "otp": capture_otp[-1]},
        ).status_code
        == 200
    )
    assert client.post("/api/auth/forgot-password", json={"email": email}).status_code == 200

    real_otp = capture_reset_otp[-1]
    wrong_otp = _pick_wrong_otp(real_otp)

    for _ in range(4):
        res = client.post(
            "/api/auth/reset-password",
            json={"email": email, "otp": wrong_otp, "newPassword": "NewPassword456!"},
        )
        assert res.status_code == 400
        assert res.json()["errorCode"] == "OTP_INVALID"

    fifth = client.post(
        "/api/auth/reset-password",
        json={"email": email, "otp": wrong_otp, "newPassword": "NewPassword456!"},
    )
    assert fifth.status_code == 429
    assert fifth.json()["errorCode"] == "OTP_ATTEMPTS_EXCEEDED"

    locked = client.post(
        "/api/auth/reset-password",
        json={"email": email, "otp": real_otp, "newPassword": "NewPassword456!"},
    )
    assert locked.status_code == 429
    assert locked.json()["errorCode"] == "OTP_LOCKED"


def test_reset_password_expired_otp_rejected(
    client: TestClient,
    created_emails: list[str],
    capture_otp: list[str],
    capture_reset_otp: list[str],
) -> None:
    """OTP khôi phục hết hạn 2 phút bị từ chối với 400 OTP_EXPIRED."""
    email = _make_school_email()
    created_emails.append(email)

    assert client.post("/api/auth/register", json=_register_payload(email)).status_code == 201
    assert (
        client.post(
            "/api/auth/verify-otp",
            json={"email": email, "otp": capture_otp[-1]},
        ).status_code
        == 200
    )
    assert client.post("/api/auth/forgot-password", json={"email": email}).status_code == 200

    with _get_pool(client.app).connection() as conn:
        conn.execute(
            """
            UPDATE email_otps
            SET expires_at = NOW() - INTERVAL '1 second'
            WHERE user_id = (SELECT user_id FROM users WHERE email = %s)
              AND purpose = 'password_reset'
            """,
            (email,),
        )

    res = client.post(
        "/api/auth/reset-password",
        json={
            "email": email,
            "otp": capture_reset_otp[-1],
            "newPassword": "NewPassword456!",
        },
    )
    assert res.status_code == 400
    assert res.json()["errorCode"] == "OTP_EXPIRED"
