from dataclasses import dataclass
import uuid

from fastapi import APIRouter, Depends, Query, status
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.exceptions import AppError
from app.middlewares.rbac import CurrentUser, require_roles
from app.modules.admin_users import service
from app.modules.admin_users.schemas import (
    AccountStatusValue,
    CreateStaffUserRequest,
    ListUsersFilter,
    RevokeRoleParams,
    RoleScopeUpdateParams,
    SystemRoleFilter,
    UpdateUserRolesRequest,
    UpdateUserStatusRequest,
    UserStatusChangeParams,
)

router = APIRouter(tags=["Admin Users"])


@dataclass(frozen=True)
class SchoolAdminContext:
    actor: CurrentUser
    pool: ConnectionPool


def get_school_admin_context(
    actor: CurrentUser = Depends(require_roles("SchoolAdmin")),
    pool: ConnectionPool = Depends(get_db_pool),
) -> SchoolAdminContext:
    return SchoolAdminContext(actor=actor, pool=pool)


def get_list_users_filter(
    q: str | None = Query(default=None),
    status_filter: AccountStatusValue | None = Query(default=None, alias="status"),
    role_filter: SystemRoleFilter | None = Query(default=None, alias="role"),
    department_id_snake: uuid.UUID | None = Query(default=None, alias="department_id"),
    department_id_camel: uuid.UUID | None = Query(default=None, alias="departmentId"),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=50),
) -> ListUsersFilter:
    if (
        department_id_snake is not None
        and department_id_camel is not None
        and department_id_snake != department_id_camel
    ):
        raise AppError(400, "INVALID_REQUEST", "Tham số department_id và departmentId không khớp.")

    resolved_dept = department_id_snake or department_id_camel
    cleaned_q = q.strip() if isinstance(q, str) and q.strip() else None
    return ListUsersFilter(
        q=cleaned_q,
        status=status_filter,
        role=role_filter,
        department_id=str(resolved_dept) if resolved_dept is not None else None,
        page=page,
        limit=limit,
    )


@router.get("", status_code=status.HTTP_200_OK)
def list_users(
    filters: ListUsersFilter = Depends(get_list_users_filter),
    ctx: SchoolAdminContext = Depends(get_school_admin_context),
) -> dict[str, object]:
    result = service.list_admin_users(ctx.pool, filters)
    return {
        "success": True,
        "message": "Lấy danh sách tài khoản thành công.",
        "data": result,
    }


@router.post("/staff", status_code=status.HTTP_201_CREATED)
def create_staff_user(
    payload: CreateStaffUserRequest,
    ctx: SchoolAdminContext = Depends(get_school_admin_context),
) -> dict[str, object]:
    created_user = service.create_staff_user(ctx.pool, ctx.actor, payload)
    return {
        "success": True,
        "message": "Tạo tài khoản quản trị thành công.",
        "data": created_user,
    }


@router.get("/{user_id}", status_code=status.HTTP_200_OK)
def get_user_detail(
    user_id: uuid.UUID,
    ctx: SchoolAdminContext = Depends(get_school_admin_context),
) -> dict[str, object]:
    user = service.get_admin_user_detail(ctx.pool, str(user_id))
    return {
        "success": True,
        "message": "Lấy thông tin tài khoản thành công.",
        "data": user,
    }


@router.patch("/{user_id}/status", status_code=status.HTTP_200_OK)
def update_user_status(
    user_id: uuid.UUID,
    payload: UpdateUserStatusRequest,
    ctx: SchoolAdminContext = Depends(get_school_admin_context),
) -> dict[str, object]:
    params = UserStatusChangeParams(
        user_id=str(user_id),
        target_status=payload.status,
        reason=payload.reason,
        actor=ctx.actor,
    )
    updated_user, message = service.update_user_account_status(ctx.pool, params)
    return {
        "success": True,
        "message": message,
        "data": updated_user,
    }


@router.put("/{user_id}/roles", status_code=status.HTTP_200_OK)
def update_user_roles(
    user_id: uuid.UUID,
    payload: UpdateUserRolesRequest,
    ctx: SchoolAdminContext = Depends(get_school_admin_context),
) -> dict[str, object]:
    params = RoleScopeUpdateParams(
        user_id=str(user_id),
        role=payload.role,
        department_ids=tuple(str(dept_id) for dept_id in payload.department_ids),
        assigned_category=payload.assigned_category,
        reason=payload.reason,
        actor=ctx.actor,
    )
    updated_user = service.update_user_role_scope(ctx.pool, params)
    return {
        "success": True,
        "message": "Cập nhật phân công vai trò thành công.",
        "data": updated_user,
    }


@router.delete("/{user_id}/roles/{assignment_id}", status_code=status.HTTP_200_OK)
def revoke_user_role(
    user_id: uuid.UUID,
    assignment_id: uuid.UUID,
    reason: str | None = Query(default=None, max_length=1000),
    ctx: SchoolAdminContext = Depends(get_school_admin_context),
) -> dict[str, object]:
    cleaned_reason = reason.strip() if isinstance(reason, str) and reason.strip() else None
    params = RevokeRoleParams(
        user_id=str(user_id),
        assignment_id=str(assignment_id),
        reason=cleaned_reason,
        actor=ctx.actor,
    )
    updated_user = service.revoke_user_role_assignment(ctx.pool, params)
    return {
        "success": True,
        "message": "Thu hồi phân công vai trò thành công.",
        "data": updated_user,
    }
