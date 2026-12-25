from dataclasses import dataclass
from uuid import UUID

from fastapi import APIRouter, Depends, status
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.middlewares.rbac import CurrentUser, get_current_user, require_roles
from app.modules.contributions import service
from app.modules.contributions.schemas import (
    AdminRecordSignalInput,
    CreateMemberReviewRequest,
    RecordSystemSignalRequest,
    SubmitReviewInput,
)

router = APIRouter(tags=["Contributions & Reviews"])


@dataclass(frozen=True)
class ActorDbContext:
    actor: CurrentUser
    pool: ConnectionPool


def get_actor_context(
    actor: CurrentUser = Depends(get_current_user),
    pool: ConnectionPool = Depends(get_db_pool),
) -> ActorDbContext:
    return ActorDbContext(actor=actor, pool=pool)


def get_admin_context(
    actor: CurrentUser = Depends(require_roles("DepartmentAdmin", "SchoolAdmin")),
    pool: ConnectionPool = Depends(get_db_pool),
) -> ActorDbContext:
    return ActorDbContext(actor=actor, pool=pool)


@router.get("/{group_id}/contributions/me", status_code=status.HTTP_200_OK)
def get_my_contribution(
    group_id: UUID,
    ctx: ActorDbContext = Depends(get_actor_context),
) -> dict[str, object]:
    data = service.get_my_contribution(ctx.pool, str(group_id), ctx.actor)
    return {
        "success": True,
        "message": "Lấy chỉ số đóng góp cá nhân thành công.",
        "data": data,
    }


@router.get("/{group_id}/contributions", status_code=status.HTTP_200_OK)
def get_group_contributions(
    group_id: UUID,
    ctx: ActorDbContext = Depends(get_actor_context),
) -> dict[str, object]:
    data = service.get_group_contributions_overview(ctx.pool, str(group_id), ctx.actor)
    return {
        "success": True,
        "message": "Lấy bảng tổng quan đóng góp nhóm thành công.",
        "data": data,
    }


@router.post("/{group_id}/reviews", status_code=status.HTTP_201_CREATED)
def create_member_review(
    group_id: UUID,
    payload: CreateMemberReviewRequest,
    ctx: ActorDbContext = Depends(get_actor_context),
) -> dict[str, object]:
    data = service.submit_member_review(
        ctx.pool,
        SubmitReviewInput(
            group_id=str(group_id),
            reviewer=ctx.actor,
            payload=payload,
        ),
    )
    return {
        "success": True,
        "message": "Đã gửi đánh giá ẩn danh thành công.",
        "data": data,
    }


@router.post("/{group_id}/contributions/signals", status_code=status.HTTP_200_OK)
def record_contribution_signal(
    group_id: UUID,
    payload: RecordSystemSignalRequest,
    ctx: ActorDbContext = Depends(get_admin_context),
) -> dict[str, object]:
    data = service.admin_record_system_signal(
        ctx.pool,
        AdminRecordSignalInput(
            group_id=str(group_id),
            actor=ctx.actor,
            payload=payload,
        ),
    )
    return {
        "success": True,
        "message": "Ghi nhận tín hiệu hệ thống thành công.",
        "data": data,
    }
