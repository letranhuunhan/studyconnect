import logging
from typing import Any

import bcrypt
from psycopg import Connection
from psycopg.errors import UniqueViolation
from psycopg_pool import ConnectionPool

from app.config.env import settings
from app.exceptions import AppError
from app.middlewares.rbac import CurrentUser
from app.modules.admin_users import repository
from app.modules.admin_users.schemas import (
    AssignableStaffRole,
    AuditLogEntry,
    CreateStaffUserRequest,
    ListUsersFilter,
    NotificationEntry,
    RevokeRoleParams,
    RoleScopeUpdateParams,
    UserStatusChangeParams,
)

logger = logging.getLogger(__name__)

_STATUS_ACTION_MAP = {
    "Temporarily Suspended": ("SUSPEND_USER", "Khóa tạm thời tài khoản thành công."),
    "Disabled": ("DISABLE_USER", "Vô hiệu hóa tài khoản thành công."),
    "Active": ("UNLOCK_USER", "Mở khóa tài khoản thành công."),
}


def _hash_password(password: str) -> str:
    hashed = bcrypt.hashpw(
        password.encode("utf-8"),
        bcrypt.gensalt(rounds=settings.bcrypt_rounds),
    )
    return hashed.decode("utf-8")


def _get_allowed_email_domains(connection: Connection[Any]) -> set[str]:
    config_value = repository.get_allowed_email_domains_config(connection)
    domains = {
        item.strip().lower()
        for item in (config_value or "").split(",")
        if item.strip()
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
            item.strip().lower()
            for item in fallback_value.split(",")
            if item.strip()
        }
    return domains


def _prepare_role_scopes(
    connection: Connection[Any],
    role: AssignableStaffRole,
    department_ids: tuple[str, ...],
    assigned_category: str | None,
) -> list[tuple[str | None, str | None]]:
    unique_dept_ids = list(dict.fromkeys(department_ids))

    # [OPEN-08] Admin khoa bắt buộc phải được phân công ít nhất 1 khoa hợp lệ
    if role == "DepartmentAdmin":
        if not unique_dept_ids:
            raise AppError(
                400,
                "DEPARTMENT_REQUIRED",
                "Vai trò Admin khoa bắt buộc phải chọn ít nhất một khoa phụ trách.",
            )
        category_value = None
    else:
        # [OPEN-09] Moderator có thể phụ trách hàng đợi chung (không gắn khoa) hoặc theo từng khoa/nhóm báo cáo
        category_value = assigned_category

    if unique_dept_ids:
        existing_depts = repository.find_existing_department_ids(connection, unique_dept_ids)
        missing_depts = [dept_id for dept_id in unique_dept_ids if dept_id not in existing_depts]
        if missing_depts:
            raise AppError(
                400,
                "DEPARTMENT_NOT_FOUND",
                "Một hoặc nhiều mã khoa không tồn tại trong hệ thống.",
            )
        return [(dept_id, category_value) for dept_id in unique_dept_ids]

    return [(None, category_value)]


def _build_status_notification(params: UserStatusChangeParams) -> NotificationEntry:
    if params.target_status == "Temporarily Suspended":
        title = "Tài khoản bị khóa tạm thời"
        body = f"Tài khoản của bạn đã bị khóa tạm thời. Lý do: {params.reason}"
    elif params.target_status == "Disabled":
        title = "Tài khoản bị vô hiệu hóa"
        body = f"Tài khoản của bạn đã bị vô hiệu hóa. Lý do: {params.reason}"
    else:
        title = "Tài khoản đã được mở khóa"
        body = "Tài khoản của bạn đã được mở khóa và có thể đăng nhập trở lại."

    return NotificationEntry(
        user_id=params.user_id,
        title=title,
        body=body,
        link_url="/profile",
    )


def list_admin_users(
    pool: ConnectionPool,
    filters: ListUsersFilter,
) -> dict[str, Any]:
    with pool.connection() as connection:
        items, total = repository.list_users(connection, filters)
    return {
        "items": items,
        "total": total,
        "page": filters.page,
        "limit": filters.limit,
    }


def get_admin_user_detail(pool: ConnectionPool, user_id: str) -> dict[str, Any]:
    with pool.connection() as connection:
        user = repository.get_user_by_id(connection, user_id)
    if user is None:
        raise AppError(404, "USER_NOT_FOUND", "Không tìm thấy tài khoản.")
    return user


def update_user_account_status(
    pool: ConnectionPool,
    params: UserStatusChangeParams,
) -> tuple[dict[str, Any], str]:
    """[FR-AUTH-06] [FR-ADMIN-06] Admin trường khóa tạm thời, vô hiệu hóa hoặc mở khóa tài khoản."""
    if params.actor.user_id == params.user_id:
        raise AppError(
            400,
            "CANNOT_MODIFY_OWN_STATUS",
            "Không thể tự thay đổi trạng thái khóa của chính mình.",
        )

    is_lock_action = params.target_status in ("Temporarily Suspended", "Disabled")
    if is_lock_action and not params.reason:
        raise AppError(
            400,
            "LOCK_REASON_REQUIRED",
            "Bắt buộc nhập lý do khi khóa hoặc vô hiệu hóa tài khoản.",
        )

    action_name, success_message = _STATUS_ACTION_MAP[params.target_status]

    with pool.connection() as connection:
        with connection.transaction():
            target_user = repository.get_user_by_id(
                connection,
                params.user_id,
                for_update=True,
            )
            if target_user is None:
                raise AppError(404, "USER_NOT_FOUND", "Không tìm thấy tài khoản.")

            has_school_admin_role = any(
                item["role"] == "SchoolAdmin" for item in target_user["roles"]
            )
            if is_lock_action and has_school_admin_role:
                raise AppError(
                    403,
                    "CANNOT_LOCK_SCHOOL_ADMIN",
                    "Không thể khóa hoặc vô hiệu hóa tài khoản Admin trường.",
                )

            previous_status = target_user["status"]
            if previous_status == params.target_status:
                raise AppError(
                    409,
                    "USER_STATUS_UNCHANGED",
                    "Tài khoản đã ở trạng thái này.",
                )

            # [AC-02] Chặn mọi thay đổi trạng thái của tài khoản chưa xác thực OTP
            if previous_status == "Pending Verification":
                raise AppError(
                    409,
                    "CANNOT_MODIFY_PENDING_USER",
                    "Không thể thay đổi trạng thái tài khoản chưa hoàn tất xác thực OTP.",
                )

            repository.update_user_status(connection, params.user_id, params.target_status)
            repository.create_audit_log(
                connection,
                AuditLogEntry(
                    actor_id=params.actor.user_id,
                    action=action_name,
                    entity_type="users",
                    entity_id=params.user_id,
                    reason=params.reason,
                    metadata={
                        "previousStatus": previous_status,
                        "newStatus": params.target_status,
                        "targetEmail": target_user["email"],
                    },
                ),
            )
            repository.create_notification(connection, _build_status_notification(params))
            updated_user = repository.get_user_by_id(connection, params.user_id)

    if updated_user is None:
        raise AppError(500, "USER_UPDATE_FAILED", "Không thể tải thông tin tài khoản sau cập nhật.")
    return updated_user, success_message


def create_staff_user(
    pool: ConnectionPool,
    actor: CurrentUser,
    payload: CreateStaffUserRequest,
) -> dict[str, Any]:
    """[FR-ADMIN-01] Admin trường tạo tài khoản mới và gán phạm vi Admin khoa hoặc Moderator."""
    email = str(payload.email)
    email_domain = email.rpartition("@")[2].lower()
    dept_tuple = tuple(str(dept_id) for dept_id in payload.department_ids)

    with pool.connection() as connection:
        if email_domain not in _get_allowed_email_domains(connection):
            raise AppError(
                400,
                "EMAIL_DOMAIN_NOT_ALLOWED",
                "Email phải thuộc domain được trường cho phép.",
            )
        if repository.email_exists(connection, email):
            raise AppError(409, "EMAIL_ALREADY_REGISTERED", "Email này đã được đăng ký.")

        scopes = _prepare_role_scopes(
            connection,
            payload.role,
            dept_tuple,
            payload.assigned_category,
        )
        password_hash = _hash_password(payload.password)

        try:
            with connection.transaction():
                user_id = repository.insert_active_user(
                    connection,
                    email,
                    password_hash,
                    payload.full_name,
                )
                repository.replace_role_assignments(
                    connection,
                    user_id,
                    payload.role,
                    scopes,
                    actor.user_id,
                )
                repository.create_audit_log(
                    connection,
                    AuditLogEntry(
                        actor_id=actor.user_id,
                        action="CREATE_STAFF_USER",
                        entity_type="users",
                        entity_id=user_id,
                        reason=f"Tạo tài khoản {payload.role}",
                        metadata={
                            "email": email,
                            "role": payload.role,
                            "departmentIds": [d for d, _ in scopes if d is not None],
                            "assignedCategory": scopes[0][1] if scopes else None,
                        },
                    ),
                )
                repository.create_notification(
                    connection,
                    NotificationEntry(
                        user_id=user_id,
                        title="Tài khoản quản trị đã được khởi tạo",
                        body=f"Bạn đã được cấp tài khoản với vai trò {payload.role} trên StudyConnect.",
                        link_url="/admin/rooms/approval",
                    ),
                )
                created_user = repository.get_user_by_id(connection, user_id)
        except UniqueViolation as error:
            raise AppError(
                409,
                "EMAIL_ALREADY_REGISTERED",
                "Email này đã được đăng ký.",
            ) from error

    if created_user is None:
        raise AppError(500, "USER_CREATE_FAILED", "Không thể tải tài khoản vừa tạo.")
    return created_user


def update_user_role_scope(
    pool: ConnectionPool,
    params: RoleScopeUpdateParams,
) -> dict[str, Any]:
    """[FR-ADMIN-01] [OPEN-08] [OPEN-09] Gán hoặc cập nhật phạm vi Admin khoa / Moderator cho tài khoản có sẵn."""
    with pool.connection() as connection:
        with connection.transaction():
            target_user = repository.get_user_by_id(
                connection,
                params.user_id,
                for_update=True,
            )
            if target_user is None:
                raise AppError(404, "USER_NOT_FOUND", "Không tìm thấy tài khoản.")
            if target_user["status"] != "Active":
                raise AppError(
                    409,
                    "USER_NOT_ACTIVE",
                    "Chỉ có thể phân công vai trò cho tài khoản đang hoạt động.",
                )

            scopes = _prepare_role_scopes(
                connection,
                params.role,
                params.department_ids,
                params.assigned_category,
            )
            previous_assignments = [
                {
                    "departmentId": item["departmentId"],
                    "assignedCategory": item["assignedCategory"],
                }
                for item in target_user["roles"]
                if item["role"] == params.role
            ]

            repository.replace_role_assignments(
                connection,
                params.user_id,
                params.role,
                scopes,
                params.actor.user_id,
            )
            repository.create_audit_log(
                connection,
                AuditLogEntry(
                    actor_id=params.actor.user_id,
                    action="UPDATE_USER_ROLE_SCOPE",
                    entity_type="users",
                    entity_id=params.user_id,
                    reason=params.reason,
                    metadata={
                        "role": params.role,
                        "previousAssignments": previous_assignments,
                        "newAssignments": [
                            {"departmentId": dept_id, "assignedCategory": cat}
                            for dept_id, cat in scopes
                        ],
                    },
                ),
            )
            repository.create_notification(
                connection,
                NotificationEntry(
                    user_id=params.user_id,
                    title="Cập nhật phân công vai trò",
                    body=f"Phạm vi quản trị cho vai trò {params.role} của bạn vừa được cập nhật.",
                    link_url="/admin/rooms/approval",
                ),
            )
            updated_user = repository.get_user_by_id(connection, params.user_id)

    if updated_user is None:
        raise AppError(500, "ROLE_UPDATE_FAILED", "Không thể tải thông tin tài khoản sau cập nhật.")
    return updated_user


def revoke_user_role_assignment(
    pool: ConnectionPool,
    params: RevokeRoleParams,
) -> dict[str, Any]:
    """[FR-ADMIN-01] Thu hồi một phân công vai trò DepartmentAdmin / Moderator cụ thể."""
    with pool.connection() as connection:
        with connection.transaction():
            target_user = repository.get_user_by_id(
                connection,
                params.user_id,
                for_update=True,
            )
            if target_user is None:
                raise AppError(404, "USER_NOT_FOUND", "Không tìm thấy tài khoản.")

            assignment = repository.get_role_assignment_for_user(
                connection,
                params.user_id,
                params.assignment_id,
            )
            if assignment is None:
                raise AppError(
                    404,
                    "ROLE_ASSIGNMENT_NOT_FOUND",
                    "Không tìm thấy phân công vai trò tương ứng.",
                )

            if assignment["role"] not in ("DepartmentAdmin", "Moderator"):
                raise AppError(
                    403,
                    "CANNOT_REVOKE_PROTECTED_ROLE",
                    "Không thể thu hồi vai trò hệ thống được bảo vệ qua API này.",
                )

            repository.delete_role_assignment(
                connection,
                params.user_id,
                params.assignment_id,
            )
            repository.create_audit_log(
                connection,
                AuditLogEntry(
                    actor_id=params.actor.user_id,
                    action="REVOKE_USER_ROLE",
                    entity_type="users",
                    entity_id=params.user_id,
                    reason=params.reason,
                    metadata={
                        "assignmentId": params.assignment_id,
                        "revokedRole": assignment["role"],
                        "departmentId": assignment["departmentId"],
                        "assignedCategory": assignment["assignedCategory"],
                    },
                ),
            )
            repository.create_notification(
                connection,
                NotificationEntry(
                    user_id=params.user_id,
                    title="Thu hồi phân công vai trò",
                    body=f"Phân công vai trò {assignment['role']} của bạn đã được thu hồi.",
                    link_url="/profile",
                ),
            )
            updated_user = repository.get_user_by_id(connection, params.user_id)

    if updated_user is None:
        raise AppError(500, "ROLE_REVOKE_FAILED", "Không thể tải thông tin tài khoản sau cập nhật.")
    return updated_user
