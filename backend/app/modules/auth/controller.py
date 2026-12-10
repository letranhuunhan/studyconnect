from fastapi import APIRouter, Depends, status
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.modules.auth import service
from app.modules.auth.schemas import RegisterRequest, ResendOtpRequest, VerifyEmailRequest

router = APIRouter()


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
