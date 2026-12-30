import base64
import binascii
import hashlib
import hmac
import json
import math
import re
import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.config.env import settings
from app.exceptions import AppError
from app.modules.auth.revocation import is_token_revoked

_bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class RoleAssignment:
    role: str
    department_id: str | None = None
    assigned_category: str | None = None


@dataclass(frozen=True)
class CurrentUser:
    user_id: str
    email: str
    full_name: str
    status: str
    assignments: tuple[RoleAssignment, ...]

    def has_role(self, *roles: str) -> bool:
        return any(item.role in roles for item in self.assignments)

    def is_school_admin(self) -> bool:
        return self.has_role("SchoolAdmin")

    def get_managed_department_ids(self) -> set[str]:
        return {
            item.department_id
            for item in self.assignments
            if item.role == "DepartmentAdmin" and item.department_id is not None
        }

    def can_manage_department(self, department_id: str | None) -> bool:
        if self.is_school_admin():
            return True
        if department_id is None:
            return False
        return department_id in self.get_managed_department_ids()


@dataclass(frozen=True)
class GroupRoleCheckContext:
    user_id: str
    group_id: str
    allowed_roles: tuple[str, ...]


_B64URL_SEGMENT_RE = re.compile(r"^[A-Za-z0-9_-]+$")


def _decode_base64url_bytes(segment: str) -> bytes:
    if not _B64URL_SEGMENT_RE.fullmatch(segment):
        raise AppError(401, "INVALID_TOKEN", "Token xác thực không hợp lệ.")
    padding = "=" * (-len(segment) % 4)
    try:
        return base64.urlsafe_b64decode(f"{segment}{padding}".encode("ascii"))
    except (binascii.Error, UnicodeEncodeError) as error:
        raise AppError(401, "INVALID_TOKEN", "Token xác thực không hợp lệ.") from error


def _decode_base64url_json(segment: str) -> dict[str, Any]:
    raw_bytes = _decode_base64url_bytes(segment)
    try:
        parsed = json.loads(raw_bytes.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise AppError(401, "INVALID_TOKEN", "Token xác thực không hợp lệ.") from error
    if not isinstance(parsed, dict):
        raise AppError(401, "INVALID_TOKEN", "Token xác thực không hợp lệ.")
    return parsed


def decode_hs256_jwt(token: str, secret: str) -> dict[str, Any]:
    parts = token.split(".")
    if len(parts) != 3 or not all(_B64URL_SEGMENT_RE.fullmatch(part) for part in parts):
        raise AppError(401, "INVALID_TOKEN", "Token xác thực không hợp lệ.")

    header = _decode_base64url_json(parts[0])
    if header.get("alg") != "HS256":
        raise AppError(401, "INVALID_TOKEN", "Thuật toán token không được hỗ trợ.")

    signing_input = f"{parts[0]}.{parts[1]}".encode("ascii")
    expected_sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    actual_sig = _decode_base64url_bytes(parts[2])
    if not hmac.compare_digest(actual_sig, expected_sig):
        raise AppError(401, "INVALID_TOKEN", "Chữ ký token không hợp lệ.")

    claims = _decode_base64url_json(parts[1])
    now = time.time()
    nbf = claims.get("nbf")
    if nbf is not None:
        if isinstance(nbf, bool) or not isinstance(nbf, (int, float)) or not math.isfinite(nbf):
            raise AppError(401, "INVALID_TOKEN", "Thời điểm hiệu lực token không hợp lệ.")
        if float(nbf) > now:
            raise AppError(401, "INVALID_TOKEN", "Token chưa tới thời điểm có hiệu lực.")

    exp = claims.get("exp")
    if exp is None:
        raise AppError(401, "INVALID_TOKEN", "Token thiếu thời hạn sử dụng.")
    if isinstance(exp, bool) or not isinstance(exp, (int, float)) or not math.isfinite(exp):
        raise AppError(401, "INVALID_TOKEN", "Thời hạn token không hợp lệ.")
    if float(exp) <= now:
        raise AppError(401, "TOKEN_EXPIRED", "Phiên đăng nhập đã hết hạn.")
    return claims


def _parse_uuid(value: object) -> str | None:
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        return str(uuid.UUID(value.strip()))
    except ValueError:
        return None


def _extract_bearer_user_id(auth_header: str) -> str:
    scheme, _, token = auth_header.partition(" ")
    cleaned_token = token.strip()
    if scheme.lower() != "bearer" or not cleaned_token:
        raise AppError(401, "INVALID_TOKEN", "Định dạng Authorization Bearer không hợp lệ.")
    if is_token_revoked(cleaned_token):
        raise AppError(401, "TOKEN_REVOKED", "Phiên đăng nhập đã được đăng xuất. Vui lòng đăng nhập lại.")

    # [P1] Thống nhất dùng jwt_secret_key & jwt_algorithm chuẩn của toàn BE (chỉ fallback jwt_secret khi test set riêng)
    secret = (
        settings.jwt_secret
        if settings.jwt_secret is not None
        else settings.jwt_secret_key
    ).strip()
    if not secret:
        raise AppError(401, "INVALID_TOKEN", "Hệ thống chưa cấu hình khóa xác thực JWT.")

    try:
        claims = jwt.decode(
            cleaned_token,
            secret,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["exp", "sub"]},
        )
    except jwt.ExpiredSignatureError as error:
        raise AppError(401, "TOKEN_EXPIRED", "Phiên đăng nhập đã hết hạn.") from error
    except jwt.PyJWTError as error:
        raise AppError(401, "INVALID_TOKEN", "Token xác thực không hợp lệ.") from error

    user_id = _parse_uuid(claims.get("sub"))
    if user_id is None:
        raise AppError(401, "INVALID_TOKEN", "Token không chứa mã người dùng hợp lệ.")
    return user_id


def extract_user_id_from_request(request: Request) -> str:
    auth_header = request.headers.get("Authorization")
    if auth_header:
        return _extract_bearer_user_id(auth_header)

    # [P0 / NFR-SEC-02] Chỉ cho phép X-User-Id trong APP_ENV=test để chặn tuyệt đối fake Admin ở dev/prod
    allow_dev_header = settings.app_env == "test" and bool(
        settings.allow_dev_user_header
    )
    dev_header = request.headers.get("X-User-Id")
    if allow_dev_header and dev_header:
        dev_user_id = _parse_uuid(dev_header)
        if dev_user_id is None:
            raise AppError(401, "INVALID_AUTH_HEADER", "Header X-User-Id không hợp lệ.")
        return dev_user_id

    raise AppError(401, "UNAUTHORIZED", "Bạn cần đăng nhập để thực hiện thao tác này.")


def _load_user_and_roles(
    pool: ConnectionPool,
    user_id: str,
) -> tuple[tuple[Any, ...], list[tuple[Any, ...]]]:
    with pool.connection() as connection:
        user_row = connection.execute(
            """
            SELECT user_id::text, email, full_name, status::text
            FROM users
            WHERE user_id = %s::uuid
            """,
            (user_id,),
        ).fetchone()
        if user_row is None:
            raise AppError(401, "UNAUTHORIZED", "Không tìm thấy tài khoản hợp lệ.")

        # [AC-02] Chặn mọi tài khoản chưa xác thực email hoặc đang bị khóa
        if user_row[3] != "Active":
            raise AppError(
                403,
                "ACCOUNT_NOT_ACTIVE",
                "Tài khoản chưa được kích hoạt hoặc đang bị hạn chế.",
            )

        role_rows = connection.execute(
            """
            SELECT role::text, department_id::text, assigned_category
            FROM user_role_assignments
            WHERE user_id = %s::uuid
            """,
            (user_id,),
        ).fetchall()
    return user_row, role_rows


def get_current_user(
    request: Request,
    pool: ConnectionPool = Depends(get_db_pool),
    _credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
) -> CurrentUser:
    user_id = extract_user_id_from_request(request)
    user_row, role_rows = _load_user_and_roles(pool, user_id)

    # [AC-02] Fallback mặc định 'Student' theo SRS (Mục 3.1) khi tài khoản Active chưa có bản ghi phân quyền riêng
    assignments = tuple(
        RoleAssignment(role=r[0], department_id=r[1], assigned_category=r[2])
        for r in role_rows
    ) or (RoleAssignment(role="Student"),)

    return CurrentUser(
        user_id=user_row[0],
        email=user_row[1],
        full_name=user_row[2],
        status=user_row[3],
        assignments=assignments,
    )


def require_roles(*allowed_roles: str) -> Callable[..., CurrentUser]:
    def _verify_roles(current_user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
        if not current_user.has_role(*allowed_roles):
            raise AppError(403, "FORBIDDEN", "Bạn không có quyền thực hiện thao tác này.")
        return current_user

    return _verify_roles


def check_department_scope(current_user: CurrentUser, department_id: str | None) -> None:
    # [OPEN-08] [AC-10] Admin trường quản lý mọi khoa; Admin khoa chỉ thao tác đúng khoa được giao
    if not current_user.can_manage_department(department_id):
        raise AppError(
            403,
            "DEPARTMENT_SCOPE_FORBIDDEN",
            "Bạn không có quyền thao tác ngoài phạm vi khoa được phân công.",
        )


def _extract_department_param(request: Request, param_name: str) -> str | None:
    if param_name in request.path_params:
        return str(request.path_params[param_name])
    if param_name != "department_id":
        values = request.query_params.getlist(param_name)
        if len(values) > 1:
            raise AppError(400, "INVALID_REQUEST", f"Tham số {param_name} không được lặp lại.")
        return values[0] if values else None

    snake_vals = request.query_params.getlist("department_id")
    camel_vals = request.query_params.getlist("departmentId")
    if len(snake_vals) > 1 or len(camel_vals) > 1:
        raise AppError(400, "INVALID_REQUEST", "Tham số khoa không được truyền lặp lại.")
    if snake_vals and camel_vals and snake_vals[0] != camel_vals[0]:
        raise AppError(400, "INVALID_REQUEST", "Tham số department_id và departmentId không khớp nhau.")
    return snake_vals[0] if snake_vals else (camel_vals[0] if camel_vals else None)


def require_department_scope(param_name: str = "department_id") -> Callable[..., CurrentUser]:
    """Kiểm tra phạm vi khoa trên path/query param (không thay thế check_department_scope cho JSON body)."""

    def _verify_department_scope(
        request: Request,
        current_user: CurrentUser = Depends(get_current_user),
    ) -> CurrentUser:
        raw_dept_id = _extract_department_param(request, param_name)
        if raw_dept_id is not None:
            dept_id = _parse_uuid(raw_dept_id)
            if dept_id is None:
                raise AppError(400, "INVALID_DEPARTMENT_ID", "Mã khoa không đúng định dạng UUID.")
            check_department_scope(current_user, dept_id)
        elif not current_user.is_school_admin() and not current_user.get_managed_department_ids():
            raise AppError(
                403,
                "DEPARTMENT_SCOPE_FORBIDDEN",
                "Tài khoản quản trị khoa chưa được gán phạm vi khoa nào.",
            )
        return current_user

    return _verify_department_scope


def check_group_role(pool: ConnectionPool, context: GroupRoleCheckContext) -> str:
    with pool.connection() as connection:
        row = connection.execute(
            """
            SELECT gm.group_role::text, gm.is_active, sg.status::text
            FROM group_memberships gm
            JOIN study_groups sg ON sg.group_id = gm.group_id
            WHERE gm.group_id = %s::uuid AND gm.user_id = %s::uuid
            """,
            (context.group_id, context.user_id),
        ).fetchone()

    # [AC-06] Thành viên đã rời nhóm hoặc chưa gia nhập đều không có quyền nội bộ nhóm
    if row is None or not row[1]:
        raise AppError(403, "NOT_GROUP_MEMBER", "Bạn không phải thành viên đang hoạt động của nhóm.")
    # [AC-09] [OPEN-12] Chặn thao tác nội bộ khi phòng đã bị khóa, lưu trữ hoặc chưa hoạt động
    if row[2] not in ("Active", "Full"):
        raise AppError(403, "GROUP_NOT_ACCESSIBLE", "Phòng học hiện không khả dụng để truy cập.")
    if context.allowed_roles and row[0] not in context.allowed_roles:
        raise AppError(403, "GROUP_ROLE_FORBIDDEN", "Chức vụ trong nhóm của bạn không đủ quyền.")
    return row[0]


def require_group_role(
    *allowed_group_roles: str,
    group_id_param: str = "group_id",
) -> Callable[..., CurrentUser]:
    def _verify_group_role(
        request: Request,
        current_user: CurrentUser = Depends(get_current_user),
        pool: ConnectionPool = Depends(get_db_pool),
    ) -> CurrentUser:
        group_id = _parse_uuid(request.path_params.get(group_id_param))
        if group_id is None:
            raise AppError(400, "INVALID_GROUP_ID", "Mã phòng học không hợp lệ.")
        context = GroupRoleCheckContext(
            user_id=current_user.user_id,
            group_id=group_id,
            allowed_roles=allowed_group_roles,
        )
        check_group_role(pool, context)
        return current_user

    return _verify_group_role
