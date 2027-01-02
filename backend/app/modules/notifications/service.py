from typing import Any

from psycopg_pool import ConnectionPool

from app.exceptions import AppError
from app.modules.notifications import repository
from app.modules.notifications.schemas import MarkReadParams, NotificationListFilter


def list_user_notifications(
    pool: ConnectionPool,
    filters: NotificationListFilter,
) -> dict[str, Any]:
    with pool.connection() as connection:
        items, total = repository.list_notifications(connection, filters)
        unread_count = repository.count_unread_notifications(connection, filters.user_id)
    return {
        "items": items,
        "unreadCount": unread_count,
        "pagination": {
            "page": filters.page,
            "limit": filters.limit,
            "total": total,
        },
    }


def get_unread_notification_count(pool: ConnectionPool, user_id: str) -> int:
    with pool.connection() as connection:
        return repository.count_unread_notifications(connection, user_id)


def mark_notification_as_read(
    pool: ConnectionPool,
    params: MarkReadParams,
) -> dict[str, Any]:
    with pool.connection() as connection:
        with connection.transaction():
            updated = repository.mark_notification_read(connection, params)
            if updated is None:
                raise AppError(404, "NOTIFICATION_NOT_FOUND", "Không tìm thấy thông báo.")
            unread_count = repository.count_unread_notifications(connection, params.user_id)
    updated["unreadCount"] = unread_count
    return updated


def mark_all_notifications_as_read(
    pool: ConnectionPool,
    user_id: str,
) -> dict[str, int]:
    with pool.connection() as connection:
        with connection.transaction():
            updated_count = repository.mark_all_notifications_read(connection, user_id)
    return {
        "updatedCount": updated_count,
        "unreadCount": 0,
    }


def delete_notification(
    pool: ConnectionPool,
    user_id: str,
    notification_id: str,
) -> dict[str, Any]:
    with pool.connection() as connection:
        with connection.transaction():
            deleted = repository.delete_notification(connection, user_id, notification_id)
            if not deleted:
                raise AppError(404, "NOTIFICATION_NOT_FOUND", "Không tìm thấy thông báo.")
            unread_count = repository.count_unread_notifications(connection, user_id)
    return {"notificationId": notification_id, "unreadCount": unread_count}


def delete_all_notifications(
    pool: ConnectionPool,
    user_id: str,
) -> dict[str, int]:
    with pool.connection() as connection:
        with connection.transaction():
            deleted_count = repository.delete_all_notifications(connection, user_id)
    return {"deletedCount": deleted_count, "unreadCount": 0}
