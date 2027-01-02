from typing import Any

from psycopg import Connection

from app.exceptions import AppError
from app.modules.notifications.schemas import (
    MarkReadParams,
    NotificationCreateInput,
    NotificationListFilter,
)


def _serialize_notification_row(row: tuple[Any, ...]) -> dict[str, Any]:
    return {
        "notificationId": row[0],
        "userId": row[1],
        "title": row[2],
        "body": row[3],
        "linkUrl": row[4],
        "isRead": bool(row[5]),
        "createdAt": row[6].isoformat() if row[6] else None,
    }


def create_notification(
    connection: Connection[Any],
    entry: NotificationCreateInput,
) -> str:
    """Tạo một bản ghi thông báo mới trong transaction hiện tại."""
    # Cắt gọn tiêu đề theo giới hạn VARCHAR(200) để tránh làm hỏng transaction nghiệp vụ
    safe_title = entry.title.strip()[:200] or "Thông báo hệ thống"
    row = connection.execute(
        """
        INSERT INTO notifications (user_id, title, body, link_url)
        VALUES (%s::uuid, %s, %s, %s)
        RETURNING notification_id::text
        """,
        (entry.user_id, safe_title, entry.body, entry.link_url),
    ).fetchone()
    if row is None:
        raise AppError(500, "NOTIFICATION_CREATE_FAILED", "Không thể tạo thông báo.")
    return str(row[0])


def count_unread_notifications(connection: Connection[Any], user_id: str) -> int:
    row = connection.execute(
        """
        SELECT COUNT(*)
        FROM notifications
        WHERE user_id = %s::uuid AND is_read = FALSE
        """,
        (user_id,),
    ).fetchone()
    return int(row[0]) if row else 0


def list_notifications(
    connection: Connection[Any],
    filters: NotificationListFilter,
) -> tuple[list[dict[str, Any]], int]:
    conditions = ["user_id = %s::uuid"]
    params: list[Any] = [filters.user_id]
    if filters.is_read is not None:
        conditions.append("is_read = %s")
        params.append(filters.is_read)

    where_clause = " AND ".join(conditions)
    total_row = connection.execute(
        f"SELECT COUNT(*) FROM notifications WHERE {where_clause}",
        tuple(params),
    ).fetchone()
    total = int(total_row[0]) if total_row else 0

    offset = (filters.page - 1) * filters.limit
    rows = connection.execute(
        f"""
        SELECT notification_id::text, user_id::text, title, body, link_url, is_read, created_at
        FROM notifications
        WHERE {where_clause}
        ORDER BY created_at DESC, notification_id DESC
        LIMIT %s OFFSET %s
        """,
        (*params, filters.limit, offset),
    ).fetchall()
    return [_serialize_notification_row(row) for row in rows], total


def mark_notification_read(
    connection: Connection[Any],
    params: MarkReadParams,
) -> dict[str, Any] | None:
    row = connection.execute(
        """
        UPDATE notifications
        SET is_read = TRUE
        WHERE notification_id = %s::uuid AND user_id = %s::uuid
        RETURNING notification_id::text, user_id::text, title, body, link_url, is_read, created_at
        """,
        (params.notification_id, params.user_id),
    ).fetchone()
    if row is None:
        return None
    return _serialize_notification_row(row)


def mark_all_notifications_read(connection: Connection[Any], user_id: str) -> int:
    cursor = connection.execute(
        """
        UPDATE notifications
        SET is_read = TRUE
        WHERE user_id = %s::uuid AND is_read = FALSE
        """,
        (user_id,),
    )
    return int(cursor.rowcount or 0)


def delete_notification(
    connection: Connection[Any],
    user_id: str,
    notification_id: str,
) -> bool:
    cursor = connection.execute(
        """
        DELETE FROM notifications
        WHERE notification_id = %s::uuid AND user_id = %s::uuid
        """,
        (notification_id, user_id),
    )
    return bool(cursor.rowcount and cursor.rowcount > 0)


def delete_all_notifications(connection: Connection[Any], user_id: str) -> int:
    cursor = connection.execute(
        """
        DELETE FROM notifications
        WHERE user_id = %s::uuid
        """,
        (user_id,),
    )
    return int(cursor.rowcount or 0)
