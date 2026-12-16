from typing import Any

from psycopg import Connection

WAITLIST_CRON_LOCK_KEY = "studyconnect_waitlist_cron_v1"


def try_acquire_waitlist_cron_lock(connection: Connection[Any]) -> bool:
    """Khóa advisory mức phiên để tránh nhiều uvicorn worker chạy trùng cron."""
    row = connection.execute(
        "SELECT pg_try_advisory_lock(hashtext(%s))",
        (WAITLIST_CRON_LOCK_KEY,),
    ).fetchone()
    return bool(row and row[0])


def release_waitlist_cron_lock(connection: Connection[Any]) -> None:
    connection.execute(
        "SELECT pg_advisory_unlock(hashtext(%s))",
        (WAITLIST_CRON_LOCK_KEY,),
    )


def get_int_config(
    connection: Connection[Any],
    config_key: str,
    default_value: int,
) -> int:
    """Đọc cấu hình số nguyên dương từ bảng system_configs."""
    row = connection.execute(
        "SELECT config_value FROM system_configs WHERE config_key = %s",
        (config_key,),
    ).fetchone()
    if row is None or not str(row[0]).strip().isdigit():
        return default_value
    parsed = int(str(row[0]).strip())
    return parsed if parsed >= 1 else default_value


def list_group_ids_with_expired_offers(connection: Connection[Any]) -> list[str]:
    rows = connection.execute(
        """
        SELECT DISTINCT group_id::text
        FROM join_requests
        WHERE status = 'Waitlisted'
          AND offer_expires_at IS NOT NULL
          AND offer_expires_at <= NOW()
        ORDER BY group_id::text
        """
    ).fetchall()
    return [str(row[0]) for row in rows]


def get_group_for_waitlist_update(
    connection: Connection[Any],
    group_id: str,
) -> dict[str, Any] | None:
    row = connection.execute(
        """
        SELECT group_id::text, name, status::text, max_members
        FROM study_groups
        WHERE group_id = %s::uuid
        FOR UPDATE
        """,
        (group_id,),
    ).fetchone()
    if row is None:
        return None
    return {
        "groupId": str(row[0]),
        "name": str(row[1]),
        "status": str(row[2]),
        "maxMembers": int(row[3]),
    }


def expire_overdue_offers_for_group(
    connection: Connection[Any],
    group_id: str,
) -> list[tuple[str, str]]:
    # [OPEN-02] Chuyển các lời mời giữ chỗ đã quá hạn sang Expired và xóa vị trí chờ cũ
    rows = connection.execute(
        """
        UPDATE join_requests
        SET status = 'Expired', waitlist_position = NULL, updated_at = NOW()
        WHERE group_id = %s::uuid
          AND status = 'Waitlisted'
          AND offer_expires_at IS NOT NULL
          AND offer_expires_at <= NOW()
        RETURNING request_id::text, user_id::text
        """,
        (group_id,),
    ).fetchall()
    return [(str(row[0]), str(row[1])) for row in rows]


def get_group_capacity_counts(
    connection: Connection[Any],
    group_id: str,
) -> tuple[int, int]:
    row = connection.execute(
        """
        SELECT
            (SELECT COUNT(*) FROM group_memberships WHERE group_id = %s::uuid AND is_active = TRUE),
            (SELECT COUNT(*) FROM join_requests
             WHERE group_id = %s::uuid
               AND status = 'Waitlisted'
               AND offer_expires_at IS NOT NULL
               AND offer_expires_at > NOW())
        """,
        (group_id, group_id),
    ).fetchone()
    if row is None:
        return 0, 0
    return int(row[0]), int(row[1])


def pop_next_waitlist_candidate(
    connection: Connection[Any],
    group_id: str,
) -> tuple[str, str, str] | None:
    row = connection.execute(
        """
        SELECT jr.request_id::text, jr.user_id::text, u.status::text
        FROM join_requests jr
        JOIN users u ON u.user_id = jr.user_id
        WHERE jr.group_id = %s::uuid
          AND jr.status = 'Waitlisted'
          AND jr.slot_offered_at IS NULL
        ORDER BY jr.waitlist_position ASC NULLS LAST, jr.created_at ASC, jr.request_id ASC
        LIMIT 1
        FOR UPDATE OF jr
        """,
        (group_id,),
    ).fetchone()
    if row is None:
        return None
    return str(row[0]), str(row[1]), str(row[2])


def is_active_group_member(
    connection: Connection[Any],
    group_id: str,
    user_id: str,
) -> bool:
    row = connection.execute(
        """
        SELECT 1
        FROM group_memberships
        WHERE group_id = %s::uuid AND user_id = %s::uuid AND is_active = TRUE
        """,
        (group_id, user_id),
    ).fetchone()
    return row is not None


def has_active_waitlist_offer(
    connection: Connection[Any],
    group_id: str,
    user_id: str,
) -> bool:
    row = connection.execute(
        """
        SELECT 1
        FROM join_requests
        WHERE group_id = %s::uuid
          AND user_id = %s::uuid
          AND status = 'Waitlisted'
          AND offer_expires_at IS NOT NULL
          AND offer_expires_at > NOW()
        """,
        (group_id, user_id),
    ).fetchone()
    return row is not None


def count_user_active_groups(connection: Connection[Any], user_id: str) -> int:
    # [BR-03] Đếm số nhóm đang hoạt động hoặc chờ duyệt của sinh viên
    row = connection.execute(
        """
        SELECT COUNT(*)
        FROM group_memberships gm
        JOIN study_groups sg ON sg.group_id = gm.group_id
        WHERE gm.user_id = %s::uuid
          AND gm.is_active = TRUE
          AND sg.status IN ('Pending Approval', 'Active', 'Full', 'Locked')
        """,
        (user_id,),
    ).fetchone()
    return int(row[0]) if row else 0


def mark_waitlist_request_cancelled(connection: Connection[Any], request_id: str) -> None:
    connection.execute(
        """
        UPDATE join_requests
        SET status = 'Cancelled', waitlist_position = NULL, updated_at = NOW()
        WHERE request_id = %s::uuid
        """,
        (request_id,),
    )


def assign_waitlist_slot_offer(
    connection: Connection[Any],
    request_id: str,
    hold_hours: int,
) -> None:
    # [OPEN-02] Giữ chỗ theo waitlist_hold_hours đọc từ system_configs
    connection.execute(
        """
        UPDATE join_requests
        SET slot_offered_at = NOW(),
            offer_expires_at = NOW() + make_interval(hours => %s),
            waitlist_position = NULL,
            updated_at = NOW()
        WHERE request_id = %s::uuid
        """,
        (hold_hours, request_id),
    )


def recompress_waitlist_positions(connection: Connection[Any], group_id: str) -> None:
    """Nén lại thứ tự waitlist_position (1..N) cho các dòng đang chờ để chống nhảy cóc FIFO."""
    connection.execute(
        """
        WITH ranked AS (
            SELECT request_id,
                   ROW_NUMBER() OVER (
                       ORDER BY waitlist_position ASC NULLS LAST, created_at ASC, request_id ASC
                   ) AS new_pos
            FROM join_requests
            WHERE group_id = %s::uuid
              AND status = 'Waitlisted'
              AND slot_offered_at IS NULL
        )
        UPDATE join_requests jr
        SET waitlist_position = ranked.new_pos
        FROM ranked
        WHERE jr.request_id = ranked.request_id
          AND jr.waitlist_position IS DISTINCT FROM ranked.new_pos
        """,
        (group_id,),
    )


def update_group_waitlist_status(
    connection: Connection[Any],
    group_id: str,
    target_status: str,
) -> bool:
    cursor = connection.execute(
        """
        UPDATE study_groups
        SET status = %s::group_status, updated_at = NOW()
        WHERE group_id = %s::uuid AND status <> %s::group_status
        """,
        (target_status, group_id, target_status),
    )
    return bool(cursor.rowcount)
