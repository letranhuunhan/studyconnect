from dataclasses import dataclass
import uuid

from fastapi import APIRouter, Depends, Query, status
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.exceptions import AppError
from app.middlewares.rbac import CurrentUser, get_current_user, require_roles
from app.modules.reports import service
from app.modules.reports.schemas import (
    CloseReportParams,
    CreateReportRequest,
    EscalateReportParams,
    EscalateReportRequest,
    ModerationQueueFilter,
    MyReportsFilter,
    RejectReportRequest,
    ReportStatus,
    ReportTargetType,
    ResolveReportRequest,
)

reports_router = APIRouter(tags=["Reports"])
moderation_router = APIRouter(tags=["Moderation"])


@dataclass(frozen=True)
class ActorDbContext:
    actor: CurrentUser
    pool: ConnectionPool


def get_user_context(
    actor: CurrentUser = Depends(get_current_user),
    pool: ConnectionPool = Depends(get_db_pool),
) -> ActorDbContext:
    return ActorDbContext(actor=actor, pool=pool)


def get_moderation_context(
    actor: CurrentUser = Depends(require_roles("Moderator", "DepartmentAdmin", "SchoolAdmin")),
    pool: ConnectionPool = Depends(get_db_pool),
) -> ActorDbContext:
    return ActorDbContext(actor=actor, pool=pool)


def get_moderation_queue_filter(
    status_filter: ReportStatus | None = Query(default=None, alias="status"),
    department_id_camel: uuid.UUID | None = Query(default=None, alias="departmentId"),
    department_id_snake: uuid.UUID | None = Query(default=None, alias="department_id"),
    target_type_camel: ReportTargetType | None = Query(default=None, alias="targetType"),
    target_type_snake: ReportTargetType | None = Query(default=None, alias="target_type"),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=50),
) -> ModerationQueueFilter:
    if (
        department_id_camel is not None
        and department_id_snake is not None
        and department_id_camel != department_id_snake
    ):
        raise AppError(400, "INVALID_REQUEST", "Tham số departmentId và department_id không khớp.")
    if (
        target_type_camel is not None
        and target_type_snake is not None
        and target_type_camel != target_type_snake
    ):
        raise AppError(400, "INVALID_REQUEST", "Tham số targetType và target_type không khớp.")

    resolved_dept = department_id_camel or department_id_snake
    resolved_target = target_type_camel or target_type_snake
    return ModerationQueueFilter(
        status=status_filter,
        department_id=str(resolved_dept) if resolved_dept is not None else None,
        target_type=resolved_target,
        page=page,
        limit=limit,
    )


@reports_router.post("", status_code=status.HTTP_201_CREATED)
def submit_report(
    payload: CreateReportRequest,
    ctx: ActorDbContext = Depends(get_user_context),
) -> dict[str, object]:
    created = service.create_user_report(ctx.pool, ctx.actor, payload)
    return {
        "success": True,
        "message": "Đã gửi báo cáo vi phạm thành công.",
        "data": created,
    }


@reports_router.get("/me", status_code=status.HTTP_200_OK)
def get_my_reports(
    status_filter: ReportStatus | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=50),
    ctx: ActorDbContext = Depends(get_user_context),
) -> dict[str, object]:
    result = service.list_my_reports(
        ctx.pool,
        ctx.actor,
        MyReportsFilter(status=status_filter, page=page, limit=limit),
    )
    return {
        "success": True,
        "message": "Lấy danh sách báo cáo đã gửi thành công.",
        "data": result,
    }


@moderation_router.get("", status_code=status.HTTP_200_OK)
def list_moderation_reports(
    filters: ModerationQueueFilter = Depends(get_moderation_queue_filter),
    ctx: ActorDbContext = Depends(get_moderation_context),
) -> dict[str, object]:
    result = service.list_moderation_queue(ctx.pool, ctx.actor, filters)
    return {
        "success": True,
        "message": "Lấy hàng đợi kiểm duyệt thành công.",
        "data": result,
    }


@moderation_router.get("/{report_id}", status_code=status.HTTP_200_OK)
def get_moderation_report_detail(
    report_id: uuid.UUID,
    ctx: ActorDbContext = Depends(get_moderation_context),
) -> dict[str, object]:
    detail = service.get_moderation_report_detail(ctx.pool, ctx.actor, str(report_id))
    return {
        "success": True,
        "message": "Lấy chi tiết báo cáo kiểm duyệt thành công.",
        "data": detail,
    }


@moderation_router.post("/{report_id}/claim", status_code=status.HTTP_200_OK)
def claim_moderation_report(
    report_id: uuid.UUID,
    ctx: ActorDbContext = Depends(get_moderation_context),
) -> dict[str, object]:
    updated = service.claim_report(ctx.pool, ctx.actor, str(report_id))
    return {
        "success": True,
        "message": "Tiếp nhận xử lý báo cáo thành công.",
        "data": updated,
    }


@moderation_router.post("/{report_id}/escalate", status_code=status.HTTP_200_OK)
def escalate_moderation_report(
    report_id: uuid.UUID,
    payload: EscalateReportRequest,
    ctx: ActorDbContext = Depends(get_moderation_context),
) -> dict[str, object]:
    updated = service.escalate_report(
        ctx.pool,
        EscalateReportParams(
            report_id=str(report_id),
            escalate_to=payload.escalate_to,
            note=payload.note,
            actor=ctx.actor,
        ),
    )
    return {
        "success": True,
        "message": "Chuyển cấp báo cáo thành công.",
        "data": updated,
    }


@moderation_router.post("/{report_id}/resolve", status_code=status.HTTP_200_OK)
def resolve_moderation_report(
    report_id: uuid.UUID,
    payload: ResolveReportRequest,
    ctx: ActorDbContext = Depends(get_moderation_context),
) -> dict[str, object]:
    updated = service.close_report(
        ctx.pool,
        CloseReportParams(
            report_id=str(report_id),
            target_status="Resolved",
            resolution_note=payload.resolution_note,
            hide_target_content=payload.hide_target_content,
            actor=ctx.actor,
        ),
    )
    return {
        "success": True,
        "message": "Đã xử lý báo cáo vi phạm.",
        "data": updated,
    }


@moderation_router.post("/{report_id}/reject", status_code=status.HTTP_200_OK)
def reject_moderation_report(
    report_id: uuid.UUID,
    payload: RejectReportRequest,
    ctx: ActorDbContext = Depends(get_moderation_context),
) -> dict[str, object]:
    updated = service.close_report(
        ctx.pool,
        CloseReportParams(
            report_id=str(report_id),
            target_status="Rejected",
            resolution_note=payload.resolution_note,
            hide_target_content=False,
            actor=ctx.actor,
        ),
    )
    return {
        "success": True,
        "message": "Đã bác bỏ báo cáo vi phạm.",
        "data": updated,
    }

