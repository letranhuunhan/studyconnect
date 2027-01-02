from typing import Any

from fastapi import APIRouter, Depends, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.config.env import settings
from app.modules.auth import service
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.revocation import revoke_token
from app.modules.auth.schemas import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResendOtpRequest,
    ResetPasswordRequest,
    VerifyEmailRequest,
)

router = APIRouter()
_optional_bearer = HTTPBearer(auto_error=False)


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    user = service.register_user(pool, payload)
    return {
        "success": True,
        "message": "Đăng ký thành công. Vui lòng kiểm tra email để xác thực tài khoản.",
        "data": {**user, "status": "Pending Verification"},
    }


@router.post("/verify-otp", status_code=status.HTTP_200_OK)
@router.post("/verify-email", status_code=status.HTTP_200_OK, include_in_schema=False)
def verify_email(
    payload: VerifyEmailRequest,
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    user = service.verify_email(pool, payload)
    return {
        "success": True,
        "message": "Xác thực email thành công.",
        "data": {**user, "status": "Active"},
    }


@router.post("/resend-otp", status_code=status.HTTP_200_OK)
def resend_otp(
    payload: ResendOtpRequest,
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    result = service.resend_otp(pool, str(payload.email))
    return {
        "success": True,
        "message": "Đã gửi lại mã xác thực.",
        "data": result,
    }


@router.post("/login", status_code=status.HTTP_200_OK)
def login(
    payload: LoginRequest,
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    result = service.login_user(pool, payload)
    return {
        "success": True,
        "message": "Đăng nhập thành công.",
        "data": result,
    }


@router.post("/forgot-password", status_code=status.HTTP_200_OK)
def forgot_password(
    payload: ForgotPasswordRequest,
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    """Gửi mã OTP khôi phục mật khẩu tới email đã kích hoạt."""
    result = service.request_password_reset(pool, str(payload.email))
    return {
        "success": True,
        "message": "Nếu email tồn tại và đã kích hoạt, mã OTP khôi phục mật khẩu đã được gửi.",
        "data": result,
    }


@router.post("/reset-password", status_code=status.HTTP_200_OK)
def reset_password(
    payload: ResetPasswordRequest,
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    """Xác thực mã OTP và đặt lại mật khẩu mới cho tài khoản."""
    result = service.reset_password_with_otp(pool, payload)
    return {
        "success": True,
        "message": "Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới.",
        "data": result,
    }


@router.post("/change-password", status_code=status.HTTP_200_OK)
def change_password(
    payload: ChangePasswordRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    """Đổi mật khẩu cho tài khoản đang đăng nhập bằng mật khẩu cũ."""
    result = service.change_password(pool, str(current_user["id"]), payload)
    return {
        "success": True,
        "message": "Đổi mật khẩu thành công.",
        "data": result,
    }


@router.post("/logout", status_code=status.HTTP_200_OK)
def logout(
    credentials: HTTPAuthorizationCredentials | None = Depends(_optional_bearer),
) -> dict[str, object]:
    """[FR-AUTH-04] Đăng xuất và thu hồi ngay Bearer token hiện tại trong phiên máy chủ."""
    if credentials is not None and credentials.scheme.lower() == "bearer":
        token = credentials.credentials.strip()
        if token:
            try:
                decoded = jwt.decode(
                    token,
                    settings.jwt_secret_key,
                    algorithms=[settings.jwt_algorithm],
                    options={"require": ["exp", "sub"]},
                )
                exp_val = decoded.get("exp")
                if isinstance(exp_val, (int, float)):
                    revoke_token(token, float(exp_val))
            except jwt.PyJWTError:
                pass
    return {
        "success": True,
        "message": "Đăng xuất thành công.",
        "data": None,
    }


@router.get("/me", status_code=status.HTTP_200_OK)
def get_me(
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, object]:
    """Lấy thông tin tài khoản hiện tại từ Bearer JWT."""
    return {
        "success": True,
        "message": "Lấy thông tin người dùng thành công.",
        "data": current_user,
    }
