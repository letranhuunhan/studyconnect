import json
from typing import Any

from psycopg import Connection

ROOM_LIFECYCLE_CRON_LOCK_KEY = "studyconnect_room_lifecycle_cron_v1"
DEFAULT_WARNING_DAYS = 14
DEFAULT_ARCHIVE_GRACE_DAYS = 7
DEFAULT_RETENTION_DAYS = 90
ACTIVE_ROOM_STATUSES = ("Active", "Full")


def try_acquire_lifecycle_cron_lock(connection: Connection[Any]) -> bool:
    """Khóa advisory mức phiên để nhiều uvicorn worker không chạy trùng cron."""
    row = connection.execute(
        "SELECT pg_try_advisory_lock(hashtext(%s))",
        (ROOM_LIFECYCLE_CRON_LOCK_KEY,),
    ).fetchone()
    return bool(row and row[0])


def release_lifecycle_cron_lock(connection: Connection[Any]) -> None:
    connection.execute(
        "SELECT pg_advisory_unlock(hashtext(%s))",
        (ROOM_LIFECYCLE_CRON_LOCK_KEY,),
    )


def get_int_config(connection: Connection[Any], config_key: str, default_value: int) -> int:
    """Đọc cấu hình số nguyên dương từ system_configs (BR-12)."""
    row = connection.execute(
        "SELECT config_value FROM system_configs WHERE config_key = %s",
        (config_key,),
    ).fetchone()
    if row is None:
        return default_value
    try:
        parsed = int(str(row[0]).strip())
    except ValueError:
        return default_value
    return parsed if parsed >= 1 else default_value


def list_warning_candidate_ids(connection: Connection[Any], warning_days: int) -> list[str]:
    """Phòng Active/Full chưa cảnh báo và không có tương tác hợp lệ >= warning_days (OPEN-11)."""
    rows = connection.execute(
        """
        SELECT group_id::text
        FROM study_groups
        WHERE status = ANY(%s::group_status[])
          AND inactivity_warned_at IS NULL
          AND last_activity_at <= NOW() - make_interval(days => %s)
        ORDER BY last_activity_at
        """,
        (list(ACTIVE_ROOM_STATUSES), warning_days),
    ).fetchall()
    return [str(r[0]) for r in rows]


def list_archive_candidate_ids(
    connection: Connection[Any], warning_days: int, grace_days: int
) -> list[str]:
    """Phòng đã cảnh báo, quá warning+grace ngày không tương tác và đã hết ân hạn sau cảnh báo."""
    rows = connection.execute(
        """
        SELECT group_id::text
        FROM study_groups
        WHERE status = ANY(%s::group_status[])
          AND inactivity_warned_at IS NOT NULL
          AND inactivity_warned_at <= NOW() - make_interval(days => %s)
          AND last_activity_at <= NOW() - make_interval(days => %s)
        ORDER BY last_activity_at
        """,
        (list(ACTIVE_ROOM_STATUSES), grace_days, warning_days + grace_days),
    ).fetchall()
    return [str(r[0]) for r in rows]


def mark_group_warned(
    connection: Connection[Any], group_id: str, warning_days: int
) -> dict[str, Any] | None:
    """Đặt inactivity_warned_at; điều kiện được kiểm tra lại để tránh đua với tương tác mới."""
    row = connection.execute(
        """
        UPDATE study_groups
        SET inactivity_warned_at = NOW(), updated_at = NOW()
        WHERE group_id = %s::uuid
          AND status = ANY(%s::group_status[])
          AND inactivity_warned_at IS NULL
          AND last_activity_at <= NOW() - make_interval(days => %s)
        RETURNING group_id::text, name, department_id::text
        """,
        (group_id, list(ACTIVE_ROOM_STATUSES), warning_days),
    ).fetchone()
    return _group_row(row)


def archive_group_if_still_inactive(
    connection: Connection[Any], group_id: str, warning_days: int, grace_days: int
) -> dict[str, Any] | None:
    row = connection.execute(
        """
        UPDATE study_groups
        SET status = 'Archived'::group_status, archived_at = NOW(), updated_at = NOW()
        WHERE group_id = %s::uuid
          AND status = ANY(%s::group_status[])
          AND inactivity_warned_at IS NOT NULL
          AND inactivity_warned_at <= NOW() - make_interval(days => %s)
          AND last_activity_at <= NOW() - make_interval(days => %s)
        RETURNING group_id::text, name, department_id::text
        """,
        (group_id, list(ACTIVE_ROOM_STATUSES), grace_days, warning_days + grace_days),
    ).fetchone()
    return _group_row(row)


def cancel_open_join_requests(connection: Connection[Any], group_id: str) -> int:
    """Hủy yêu cầu tham gia đang Pending/Waitlisted của phòng vừa Archived."""
    cur = connection.execute(
        """
        UPDATE join_requests
        SET status = 'Cancelled'::join_request_status,
            waitlist_position = NULL,
            offer_expires_at = NULL,
            updated_at = NOW()
        WHERE group_id = %s::uuid
          AND status IN ('Pending'::join_request_status, 'Waitlisted'::join_request_status)
        """,
        (group_id,),
    )
    return cur.rowcount


def end_in_progress_meetings(connection: Connection[Any], group_id: str) -> int:
    """Kết thúc phiên họp mô phỏng đang In Progress của phòng vừa Archived."""
    cur = connection.execute(
        """
        UPDATE simulated_meetings
        SET status = 'Ended'::meeting_status, ended_at = NOW()
        WHERE group_id = %s::uuid AND status = 'In Progress'::meeting_status
        """,
        (group_id,),
    )
    return cur.rowcount


def list_active_member_ids(connection: Connection[Any], group_id: str) -> list[str]:
    rows = connection.execute(
        """
        SELECT gm.user_id::text
        FROM group_memberships gm
        JOIN users u ON u.user_id = gm.user_id
        WHERE gm.group_id = %s::uuid AND gm.is_active = TRUE AND u.status = 'Active'
        """,
        (group_id,),
    ).fetchall()
    return [str(r[0]) for r in rows]


def list_responsible_admin_ids(connection: Connection[Any], department_id: str | None) -> list[str]:
    """SchoolAdmin + DepartmentAdmin đúng khoa của phòng (nếu phòng có khoa)."""
    rows = connection.execute(
        """
        SELECT DISTINCT ura.user_id::text
        FROM user_role_assignments ura
        JOIN users u ON u.user_id = ura.user_id
        WHERE u.status = 'Active'
          AND (
            ura.role = 'SchoolAdmin'
            OR (ura.role = 'DepartmentAdmin'
                AND %s::uuid IS NOT NULL
                AND ura.department_id = %s::uuid)
          )
        """,
        (department_id, department_id),
    ).fetchall()
    return [str(r[0]) for r in rows]


def insert_notifications(
    connection: Connection[Any],
    user_ids: list[str],
    title: str,
    body: str,
    link_url: str | None,
) -> None:
    if not user_ids:
        return
    with connection.cursor() as cur:
        cur.executemany(
            "INSERT INTO notifications (user_id, title, body, link_url) "
            "VALUES (%s::uuid, %s, %s, %s)",
            [(uid, title, body, link_url) for uid in user_ids],
        )


def create_system_audit_log(
    connection: Connection[Any], action: str, group_id: str, metadata: dict[str, Any]
) -> None:
    """Nhật ký do hệ thống tạo nên actor_id = NULL."""
    connection.execute(
        """
        INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, metadata)
        VALUES (NULL, %s, 'study_group', %s::uuid, %s::jsonb)
        """,
        (action, group_id, json.dumps(metadata)),
    )


def _group_row(row: Any) -> dict[str, Any] | None:
    if row is None:
        return None
    return {"groupId": str(row[0]), "name": str(row[1]), "departmentId": row[2]}


def lock_group_for_restore(
    connection: Connection[Any], group_id: str, retention_days: int
) -> dict[str, Any] | None:
    """Khóa dòng phòng; withinRetention tính theo giờ DB (OPEN-12)."""
    row = connection.execute(
        """
        SELECT group_id::text, name, status::text, max_members,
               (archived_at IS NULL
                OR archived_at >= NOW() - make_interval(days => %s)) AS within_retention
        FROM study_groups
        WHERE group_id = %s::uuid
        FOR UPDATE
        """,
        (retention_days, group_id),
    ).fetchone()
    if row is None:
        return None
    return {
        "groupId": str(row[0]),
        "name": str(row[1]),
        "status": str(row[2]),
        "maxMembers": int(row[3]),
        "withinRetention": bool(row[4]),
    }


def count_active_members(connection: Connection[Any], group_id: str) -> int:
    row = connection.execute(
        "SELECT COUNT(*) FROM group_memberships WHERE group_id = %s::uuid AND is_active = TRUE",
        (group_id,),
    ).fetchone()
    return int(row[0]) if row else 0


def restore_group_status(
    connection: Connection[Any], group_id: str, new_status: str
) -> Any:
    """Đưa phòng về Active/Full và đặt lại mốc hoạt động (OPEN-11, OPEN-12)."""
    row = connection.execute(
        """
        UPDATE study_groups
        SET status = %s::group_status,
            archived_at = NULL,
            inactivity_warned_at = NULL,
            last_activity_at = NOW(),
            updated_at = NOW()
        WHERE group_id = %s::uuid
        RETURNING last_activity_at
        """,
        (new_status, group_id),
    ).fetchone()
    return row[0] if row else None


def create_admin_audit_log(
    connection: Connection[Any],
    actor_id: str,
    action: str,
    group_id: str,
    reason: str | None,
    metadata: dict[str, Any],
) -> None:
    connection.execute(
        """
        INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, reason, metadata)
        VALUES (%s::uuid, %s, 'study_group', %s::uuid, %s, %s::jsonb)
        """,
        (actor_id, action, group_id, reason, json.dumps(metadata)),
    )


def lock_group_for_admin_action(
    connection: Connection[Any], group_id: str
) -> dict[str, Any] | None:
    """Khóa dòng phòng học để Admin thực hiện lock / unlock / archive (FOR UPDATE)."""
    row = connection.execute(
        """
        SELECT group_id::text, name, department_id::text, status::text, max_members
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
        "departmentId": str(row[2]) if row[2] is not None else None,
        "status": str(row[3]),
        "maxMembers": int(row[4]),
    }


def set_group_locked(connection: Connection[Any], group_id: str) -> Any:
    row = connection.execute(
        """
        UPDATE study_groups
        SET status = 'Locked'::group_status, updated_at = NOW()
        WHERE group_id = %s::uuid
        RETURNING updated_at
        """,
        (group_id,),
    ).fetchone()
    return row[0] if row else None


def set_group_unlocked(
    connection: Connection[Any], group_id: str, new_status: str
) -> Any:
    row = connection.execute(
        """
        UPDATE study_groups
        SET status = %s::group_status, updated_at = NOW()
        WHERE group_id = %s::uuid
        RETURNING updated_at
        """,
        (new_status, group_id),
    ).fetchone()
    return row[0] if row else None


def set_group_archived_by_admin(connection: Connection[Any], group_id: str) -> Any:
    row = connection.execute(
        """
        UPDATE study_groups
        SET status = 'Archived'::group_status,
            archived_at = NOW(),
            updated_at = NOW()
        WHERE group_id = %s::uuid
        RETURNING archived_at
        """,
        (group_id,),
    ).fetchone()
    return row[0] if row else None
