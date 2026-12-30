from typing import Any

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.config.env import settings
from app.exceptions import AppError
from app.modules.auth import service
from app.modules.auth.revocation import is_token_revoked

_bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, Any]:
    """
    Dependency dùng chung cho toàn BE: giải mã Bearer JWT và truy vấn user thật từ DB,
    đồng thời kiểm tra tài khoản vẫn đang ở trạng thái Active.
    """
    if (
        credentials is None
        or credentials.scheme.lower() != "bearer"
        or not credentials.credentials.strip()
    ):
        raise AppError(
            401,
            "UNAUTHORIZED",
            "Thiếu hoặc sai định dạng token xác thực.",
        )

    token = credentials.credentials.strip()
    if is_token_revoked(token):
        raise AppError(
            401,
            "TOKEN_REVOKED",
            "Phiên đăng nhập đã được đăng xuất. Vui lòng đăng nhập lại.",
        )
    try:
        decoded = jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["exp", "sub"]},
        )
    except jwt.ExpiredSignatureError as error:
        raise AppError(
            401,
            "TOKEN_EXPIRED",
            "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
        ) from error
    except jwt.PyJWTError as error:
        raise AppError(
            401,
            "INVALID_TOKEN",
            "Token xác thực không hợp lệ.",
        ) from error

    user_id = decoded.get("sub")
    if not isinstance(user_id, str) or not user_id.strip():
        raise AppError(401, "INVALID_TOKEN", "Token xác thực không hợp lệ.")

    return service.get_active_user_by_id(pool, user_id.strip())
