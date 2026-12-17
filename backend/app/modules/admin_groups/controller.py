import uuid
from dataclasses import dataclass

from fastapi import APIRouter, Body, Depends, Query, status
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.exceptions import AppError
from app.middlewares.rbac import CurrentUser, require_roles
from app.modules.admin_groups import service
from app.modules.admin_groups.schemas import (
    ApproveGroupRequest,
    GroupDecisionParams,
    GroupStatusFilter,
    ListGroupsFilter,
    RejectGroupRequest,
)

router = APIRouter(tags=["Admin Study Groups"])


@dataclass(frozen=True)
class AdminContext:
    actor: CurrentUser
    pool: ConnectionPool


def get_admin_context(
    actor: CurrentUser = Depends(require_roles("SchoolAdmin", "DepartmentAdmin")),
    pool: ConnectionPool = Depends(get_db_pool),
) -> AdminContext:
    return AdminContext(actor=actor, pool=pool)


def get_list_groups_filter(
    status_filter: GroupStatusFilter = Query(default="Pending Approval", alias="status"),
    department_id_snake: uuid.UUID | None = Query(default=None, alias="department_id"),
    department_id_camel: uuid.UUID | None = Query(default=None, alias="departmentId"),
) -> ListGroupsFilter:
    if (
        department_id_snake is not None
        and department_id_camel is not None
        and department_id_snake != department_id_camel
    ):
        raise AppError(400, "INVALID_REQUEST", "Tham số department_id và departmentId không khớp.")

    resolved_department_id = department_id_snake or department_id_camel
    return ListGroupsFilter(
        status_filter=status_filter,
        department_id=str(resolved_department_id) if resolved_department_id is not None else None,
    )


@router.get("", status_code=status.HTTP_200_OK)
def list_study_groups(
    filters: ListGroupsFilter = Depends(get_list_groups_filter),
    ctx: AdminContext = Depends(get_admin_context),
) -> dict[str, object]:
    items = service.list_admin_study_groups(ctx.pool, ctx.actor, filters)
    return {
        "success": True,
        "message": "Lấy danh sách phòng học quản trị thành công.",
        "data": {"items": items, "total": len(items)},
    }


@router.post("/{group_id}/approve", status_code=status.HTTP_200_OK)
def approve_study_group(
    group_id: uuid.UUID,
    payload: ApproveGroupRequest | None = Body(default=None),
    ctx: AdminContext = Depends(get_admin_context),
) -> dict[str, object]:
    decision = GroupDecisionParams(
        group_id=str(group_id),
        actor=ctx.actor,
        reason_or_note=payload.note if payload is not None else None,
    )
    group = service.approve_study_group(ctx.pool, decision)
    return {
        "success": True,
        "message": "Phê duyệt phòng học thành công.",
        "data": group,
    }


@router.post("/{group_id}/reject", status_code=status.HTTP_200_OK)
def reject_study_group(
    group_id: uuid.UUID,
    payload: RejectGroupRequest | None = Body(default=None),
    ctx: AdminContext = Depends(get_admin_context),
) -> dict[str, object]:
    decision = GroupDecisionParams(
        group_id=str(group_id),
        actor=ctx.actor,
        reason_or_note=payload.rejection_reason if payload is not None else None,
    )
    group = service.reject_study_group(ctx.pool, decision)
    return {
        "success": True,
        "message": "Từ chối phòng học thành công.",
        "data": group,
    }
