import json
from typing import Any

from psycopg import Connection

from app.exceptions import AppError
from app.modules.admin_groups.schemas import (
    AuditLogEntry,
    ListGroupsFilter,
    NotificationEntry,
    UpdateGroupStatusPayload,
)

_GROUP_SELECT_COLUMNS = """
    g.group_id::text,
    g.name,
    g.description,
    g.subject_name,
    g.group_type,
    g.department_id::text,
    d.code AS department_code,
    d.name AS department_name,
    g.major,
    g.purpose,
    g.privacy::text,
    g.max_members,
    g.require_approval,
    g.status::text,
    g.rejection_reason,
    g.created_by::text,
    g.approved_by::text,
    g.created_at,
    g.updated_at,
    u.full_name AS creator_name,
    u.email AS creator_email
"""


def _serialize_group_row(row: tuple[Any, ...]) -> dict[str, Any]:
    return {
        "groupId": row[0],
        "name": row[1],
        "description": row[2],
        "subjectName": row[3],
        "groupType": row[4],
        "departmentId": row[5],
        "departmentCode": row[6],
        "departmentName": row[7],
        "major": row[8],
        "purpose": row[9],
        "privacy": row[10],
        "maxMembers": row[11],
        "requireApproval": row[12],
        "status": row[13],
        "rejectionReason": row[14],
        "createdBy": row[15],
        "approvedBy": row[16],
        "createdAt": row[17].isoformat() if row[17] else None,
        "updatedAt": row[18].isoformat() if row[18] else None,
        "creatorName": row[19],
        "creatorEmail": row[20],
    }


def get_study_groups(
    connection: Connection[Any],
    filters: ListGroupsFilter,
) -> list[dict[str, Any]]:
    conditions = ["g.status = %s::group_status"]
    params: list[Any] = [filters.status_filter]

    if filters.department_id is not None:
        conditions.append("g.department_id = %s::uuid")
        params.append(filters.department_id)
    elif filters.allowed_department_ids is not None:
        if not filters.allowed_department_ids:
            return []
        conditions.append("g.department_id = ANY(%s::uuid[])")
        params.append(list(filters.allowed_department_ids))

    query = f"""
        SELECT {_GROUP_SELECT_COLUMNS}
        FROM study_groups g
        LEFT JOIN departments d ON d.department_id = g.department_id
        JOIN users u ON u.user_id = g.created_by
        WHERE {" AND ".join(conditions)}
        ORDER BY g.created_at ASC
    """
    rows = connection.execute(query, tuple(params)).fetchall()
    return [_serialize_group_row(row) for row in rows]


def get_study_group_for_update(
    connection: Connection[Any],
    group_id: str,
) -> dict[str, Any] | None:
    row = connection.execute(
        f"""
        SELECT {_GROUP_SELECT_COLUMNS}, g.purpose_committed, u.status::text
        FROM study_groups g
        LEFT JOIN departments d ON d.department_id = g.department_id
        JOIN users u ON u.user_id = g.created_by
        WHERE g.group_id = %s::uuid
        FOR UPDATE OF g, u
        """,
        (group_id,),
    ).fetchone()
    if row is None:
        return None
    group = _serialize_group_row(row[:21])
    group["purposeCommitted"] = bool(row[21])
    group["creatorStatus"] = row[22]
    return group


def get_max_active_groups_limit(connection: Connection[Any]) -> int:
    # [BR-03] Đọc cấu hình động số nhóm tối đa từ system_configs
    row = connection.execute(
        "SELECT config_value FROM system_configs WHERE config_key = 'max_active_groups_per_student'"
    ).fetchone()
    return int(row[0]) if row and str(row[0]).strip().isdigit() else 10


def count_user_active_groups(connection: Connection[Any], user_id: str) -> int:
    row = connection.execute(
        """
        SELECT COUNT(*)
        FROM group_memberships gm
        JOIN study_groups sg ON sg.group_id = gm.group_id
        WHERE gm.user_id = %s::uuid
          AND gm.is_active = TRUE
          AND sg.status IN ('Active', 'Full', 'Locked')
        """,
        (user_id,),
    ).fetchone()
    return int(row[0]) if row else 0


def update_group_approval_status(
    connection: Connection[Any],
    payload: UpdateGroupStatusPayload,
) -> dict[str, Any]:
    row = connection.execute(
        f"""
        WITH updated AS (
            UPDATE study_groups
            SET status = %s::group_status,
                approved_by = %s::uuid,
                rejection_reason = %s,
                last_activity_at = CASE WHEN %s::text = 'Active' THEN NOW() ELSE last_activity_at END,
                updated_at = NOW()
            WHERE group_id = %s::uuid AND status = 'Pending Approval'::group_status
            RETURNING *
        )
        SELECT {_GROUP_SELECT_COLUMNS}
        FROM updated g
        LEFT JOIN departments d ON d.department_id = g.department_id
        JOIN users u ON u.user_id = g.created_by
        """,
        (
            payload.status,
            payload.approved_by,
            payload.rejection_reason,
            payload.status,
            payload.group_id,
        ),
    ).fetchone()
    if row is None:
        raise AppError(409, "GROUP_NOT_PENDING_APPROVAL", "Phòng học không ở trạng thái chờ phê duyệt.")
    return _serialize_group_row(row)


def ensure_creator_is_leader(
    connection: Connection[Any],
    group_id: str,
    creator_id: str,
) -> None:
    # [BR-06] Người tạo phòng mặc định trở thành Trưởng nhóm khi phòng được phê duyệt
    connection.execute(
        """
        INSERT INTO group_memberships (group_id, user_id, group_role, is_active)
        VALUES (%s::uuid, %s::uuid, 'Leader', TRUE)
        ON CONFLICT (group_id, user_id)
        DO UPDATE SET group_role = 'Leader', is_active = TRUE, left_at = NULL
        """,
        (group_id, creator_id),
    )


def deactivate_group_memberships(connection: Connection[Any], group_id: str) -> None:
    connection.execute(
        """
        UPDATE group_memberships
        SET is_active = FALSE, left_at = NOW()
        WHERE group_id = %s::uuid AND is_active = TRUE
        """,
        (group_id,),
    )


def create_audit_log(connection: Connection[Any], entry: AuditLogEntry) -> str:
    # [NFR-AUD-01] [FR-ADMIN-09] Lưu nhật ký mọi thao tác phê duyệt/từ chối phòng
    metadata_json = json.dumps(entry.metadata) if entry.metadata is not None else None
    row = connection.execute(
        """
        INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, reason, metadata)
        VALUES (%s::uuid, %s, %s, %s::uuid, %s, %s::jsonb)
        RETURNING log_id::text
        """,
        (
            entry.actor_id,
            entry.action,
            entry.entity_type,
            entry.entity_id,
            entry.reason,
            metadata_json,
        ),
    ).fetchone()
    if row is None:
        raise AppError(500, "AUDIT_LOG_FAILED", "Không thể ghi nhật ký quản trị.")
    return str(row[0])


def create_notification(connection: Connection[Any], entry: NotificationEntry) -> str:
    # [BR-17] Ghi nhận thông báo gửi tới người tạo phòng khi phê duyệt hoặc từ chối
    row = connection.execute(
        """
        INSERT INTO notifications (user_id, title, body, link_url)
        VALUES (%s::uuid, %s, %s, %s)
        RETURNING notification_id::text
        """,
        (entry.user_id, entry.title, entry.body, entry.link_url),
    ).fetchone()
    if row is None:
        raise AppError(500, "NOTIFICATION_CREATE_FAILED", "Không thể tạo thông báo.")
    return str(row[0])
