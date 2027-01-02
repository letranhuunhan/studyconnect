import uuid
from dataclasses import dataclass

from fastapi import APIRouter, Depends, Query, status
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.exceptions import AppError
from app.middlewares.rbac import CurrentUser, get_current_user
from app.modules.notifications import service
from app.modules.notifications.schemas import MarkReadParams, NotificationListFilter

router = APIRouter(tags=["Notifications"])


@dataclass(frozen=True)
class NotificationContext:
    actor: CurrentUser
    pool: ConnectionPool


@dataclass(frozen=True)
class PaginationParams:
    page: int = 1
    limit: int = 20


def get_notification_context(
    actor: CurrentUser = Depends(get_current_user),
    pool: ConnectionPool = Depends(get_db_pool),
) -> NotificationContext:
    return NotificationContext(actor=actor, pool=pool)


def resolve_is_read_filter(
    is_read_snake: bool | None = Query(default=None, alias="is_read"),
    is_read_camel: bool | None = Query(default=None, alias="isRead"),
) -> bool | None:
    if is_read_snake is not None and is_read_camel is not None and is_read_snake != is_read_camel:
        raise AppError(400, "INVALID_REQUEST", "Tham số is_read và isRead không khớp nhau.")
    return is_read_snake if is_read_snake is not None else is_read_camel


def get_pagination_params(
    page: int = Query(default=1, ge=1, le=10000),
    limit: int = Query(default=20, ge=1, le=50),
) -> PaginationParams:
    return PaginationParams(page=page, limit=limit)


@router.get("", status_code=status.HTTP_200_OK)
def list_notifications(
    is_read: bool | None = Depends(resolve_is_read_filter),
    pagination: PaginationParams = Depends(get_pagination_params),
    ctx: NotificationContext = Depends(get_notification_context),
) -> dict[str, object]:
    filters = NotificationListFilter(
        user_id=ctx.actor.user_id,
        is_read=is_read,
        page=pagination.page,
        limit=pagination.limit,
    )
    result = service.list_user_notifications(ctx.pool, filters)
    return {
        "success": True,
        "message": "Lấy danh sách thông báo thành công.",
        "data": result,
    }


@router.get("/unread-count", status_code=status.HTTP_200_OK)
def get_unread_count(
    ctx: NotificationContext = Depends(get_notification_context),
) -> dict[str, object]:
    unread_count = service.get_unread_notification_count(ctx.pool, ctx.actor.user_id)
    return {
        "success": True,
        "message": "Lấy số lượng thông báo chưa đọc thành công.",
        "data": {"unreadCount": unread_count},
    }


@router.patch("/read-all", status_code=status.HTTP_200_OK)
def mark_all_as_read(
    ctx: NotificationContext = Depends(get_notification_context),
) -> dict[str, object]:
    result = service.mark_all_notifications_as_read(ctx.pool, ctx.actor.user_id)
    return {
        "success": True,
        "message": "Đã đánh dấu đọc toàn bộ thông báo.",
        "data": result,
    }


@router.patch("/{notification_id}/read", status_code=status.HTTP_200_OK)
def mark_as_read(
    notification_id: uuid.UUID,
    ctx: NotificationContext = Depends(get_notification_context),
) -> dict[str, object]:
    params = MarkReadParams(user_id=ctx.actor.user_id, notification_id=str(notification_id))
    updated = service.mark_notification_as_read(ctx.pool, params)
    return {
        "success": True,
        "message": "Đã đánh dấu đọc thông báo.",
        "data": updated,
    }


@router.delete("", status_code=status.HTTP_200_OK)
def delete_all(
    ctx: NotificationContext = Depends(get_notification_context),
) -> dict[str, object]:
    result = service.delete_all_notifications(ctx.pool, ctx.actor.user_id)
    return {
        "success": True,
        "message": "Đã xóa toàn bộ thông báo.",
        "data": result,
    }


@router.delete("/{notification_id}", status_code=status.HTTP_200_OK)
def delete_one(
    notification_id: uuid.UUID,
    ctx: NotificationContext = Depends(get_notification_context),
) -> dict[str, object]:
    result = service.delete_notification(ctx.pool, ctx.actor.user_id, str(notification_id))
    return {
        "success": True,
        "message": "Đã xóa thông báo.",
        "data": result,
    }
