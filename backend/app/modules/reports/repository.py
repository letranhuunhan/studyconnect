import json
from typing import Any

from psycopg import Connection

from app.exceptions import AppError
from app.modules.reports.schemas import (
    AuditLogEntry,
    EscalateTargetRole,
    ModerationActionInput,
    ModerationAccessScope,
    ModerationQueueFilter,
    MyReportsFilter,
    NotificationEntry,
    ReportTargetType,
    ResolvedTargetInfo,
)

_ESCALATED_TO_SQL_EXPR = """
    CASE
        WHEN r.status = 'Escalated'::report_status THEN COALESCE(
            (
                SELECT CASE
                    WHEN LEFT(ma.note, 13) = '[SchoolAdmin]' THEN 'SchoolAdmin'
                    WHEN LEFT(ma.note, 17) = '[DepartmentAdmin]' THEN 'DepartmentAdmin'
                    ELSE NULL
                END
                FROM moderation_actions ma
                WHERE ma.report_id = r.report_id
                  AND ma.action_type = 'ESCALATE'
                ORDER BY ma.created_at DESC, ma.action_id DESC
                LIMIT 1
            ),
            CASE WHEN r.department_id IS NULL THEN 'SchoolAdmin' ELSE 'DepartmentAdmin' END
        )
        ELSE NULL
    END
"""

_REPORT_SELECT_COLUMNS = f"""
    r.report_id::text,
    r.reporter_id::text,
    rep.full_name AS reporter_name,
    r.target_type::text,
    r.target_id::text,
    r.department_id::text,
    d.code AS department_code,
    d.name AS department_name,
    r.reason,
    r.description,
    r.status::text,
    r.assigned_to::text,
    assignee.full_name AS assigned_to_name,
    r.resolution_note,
    r.created_at,
    r.updated_at,
    {_ESCALATED_TO_SQL_EXPR} AS escalated_to
"""

_REPORT_FROM_JOIN = """
    FROM reports r
    JOIN users rep ON rep.user_id = r.reporter_id
    LEFT JOIN departments d ON d.department_id = r.department_id
    LEFT JOIN users assignee ON assignee.user_id = r.assigned_to
"""


def _serialize_report_row(row: tuple[Any, ...]) -> dict[str, Any]:
    return {
        "reportId": row[0],
        "reporterId": row[1],
        "reporterName": row[2],
        "targetType": row[3],
        "targetId": row[4],
        "departmentId": row[5],
        "departmentCode": row[6],
        "departmentName": row[7],
        "reason": row[8],
        "description": row[9],
        "status": row[10],
        "assignedTo": row[11],
        "assignedToName": row[12],
        "resolutionNote": row[13],
        "createdAt": row[14].isoformat() if row[14] else None,
        "updatedAt": row[15].isoformat() if row[15] else None,
        "escalatedTo": row[16],
    }


def _escape_like_pattern(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def resolve_target_for_report(
    connection: Connection[Any],
    target_type: ReportTargetType,
    target_id: str,
) -> ResolvedTargetInfo | None:
    """Xác minh đối tượng bị báo cáo tồn tại, truy vết Khoa và chủ thể liên quan (FR-REPORT-02)."""
    if target_type == "User":
        row = connection.execute(
            """
            SELECT u.full_name, sp.department_id::text, u.user_id::text
            FROM users u
            LEFT JOIN student_profiles sp ON sp.user_id = u.user_id
            WHERE u.user_id = %s::uuid
            """,
            (target_id,),
        ).fetchone()
        return (
            ResolvedTargetInfo(
                department_id=row[1],
                summary=row[0],
                owner_user_id=row[2],
            )
            if row
            else None
        )

    if target_type == "Group":
        row = connection.execute(
            """
            SELECT name, department_id::text, group_id::text, created_by::text
            FROM study_groups
            WHERE group_id = %s::uuid
            """,
            (target_id,),
        ).fetchone()
        return (
            ResolvedTargetInfo(
                department_id=row[1],
                summary=row[0],
                group_id=row[2],
                owner_user_id=row[3],
            )
            if row
            else None
        )

    if target_type == "Message":
        row = connection.execute(
            """
            SELECT gm.content, sg.department_id::text, gm.group_id::text, gm.sender_id::text
            FROM group_messages gm
            JOIN study_groups sg ON sg.group_id = gm.group_id
            WHERE gm.message_id = %s::uuid
            """,
            (target_id,),
        ).fetchone()
        return (
            ResolvedTargetInfo(
                department_id=row[1],
                summary=row[0],
                group_id=row[2],
                owner_user_id=row[3],
            )
            if row
            else None
        )

    if target_type == "File":
        row = connection.execute(
            """
            SELECT gf.file_name, sg.department_id::text, gf.group_id::text, gf.owner_id::text
            FROM group_files gf
            JOIN study_groups sg ON sg.group_id = gf.group_id
            WHERE gf.file_id = %s::uuid
            """,
            (target_id,),
        ).fetchone()
        return (
            ResolvedTargetInfo(
                department_id=row[1],
                summary=row[0],
                group_id=row[2],
                owner_user_id=row[3],
            )
            if row
            else None
        )

    if target_type == "Review":
        row = connection.execute(
            """
            SELECT
                mr.score::text,
                sg.department_id::text,
                mr.group_id::text,
                mr.reviewer_id::text,
                mr.reviewee_id::text
            FROM member_reviews mr
            JOIN study_groups sg ON sg.group_id = mr.group_id
            WHERE mr.review_id = %s::uuid
            """,
            (target_id,),
        ).fetchone()
        return (
            ResolvedTargetInfo(
                department_id=row[1],
                summary=row[0],
                group_id=row[2],
                owner_user_id=row[3],
                reviewee_user_id=row[4],
            )
            if row
            else None
        )

    return None


def get_active_group_member_role(
    connection: Connection[Any],
    group_id: str,
    user_id: str,
) -> str | None:
    row = connection.execute(
        """
        SELECT group_role::text
        FROM group_memberships
        WHERE group_id = %s::uuid
          AND user_id = %s::uuid
          AND is_active = TRUE
        """,
        (group_id, user_id),
    ).fetchone()
    return str(row[0]) if row is not None else None


def get_user_role_assignments(
    connection: Connection[Any],
    user_id: str,
) -> list[tuple[str, str | None]]:
    rows = connection.execute(
        """
        SELECT role::text, department_id::text
        FROM user_role_assignments
        WHERE user_id = %s::uuid
        """,
        (user_id,),
    ).fetchall()
    return [(str(row[0]), str(row[1]) if row[1] is not None else None) for row in rows]


def get_latest_escalation_target(
    connection: Connection[Any],
    report_id: str,
) -> EscalateTargetRole | None:
    action_row = connection.execute(
        """
        SELECT note
        FROM moderation_actions
        WHERE report_id = %s::uuid
          AND action_type = 'ESCALATE'
        ORDER BY created_at DESC, action_id DESC
        LIMIT 1
        """,
        (report_id,),
    ).fetchone()
    if action_row and isinstance(action_row[0], str):
        note = action_row[0]
        if note.startswith("[SchoolAdmin]"):
            return "SchoolAdmin"
        if note.startswith("[DepartmentAdmin]"):
            return "DepartmentAdmin"

    audit_row = connection.execute(
        """
        SELECT metadata->>'escalateTo'
        FROM audit_logs
        WHERE entity_type = 'reports'
          AND entity_id = %s::uuid
          AND action = 'ESCALATE_REPORT'
        ORDER BY created_at DESC, log_id DESC
        LIMIT 1
        """,
        (report_id,),
    ).fetchone()
    if audit_row and audit_row[0] in ("SchoolAdmin", "DepartmentAdmin"):
        return audit_row[0]
    return None


def has_open_duplicate_report(
    connection: Connection[Any],
    reporter_id: str,
    target_type: ReportTargetType,
    target_id: str,
) -> bool:
    row = connection.execute(
        """
        SELECT 1
        FROM reports
        WHERE reporter_id = %s::uuid
          AND target_type = %s::report_target_type
          AND target_id = %s::uuid
          AND status IN (
              'New'::report_status,
              'In Review'::report_status,
              'Escalated'::report_status
          )
        LIMIT 1
        """,
        (reporter_id, target_type, target_id),
    ).fetchone()
    return row is not None


def acquire_reporter_rate_lock(
    connection: Connection[Any],
    reporter_id: str,
) -> None:
    lock_key = f"report_submit_rate:{reporter_id}"
    connection.execute(
        "SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))",
        (lock_key,),
    )


def count_recent_reports_by_reporter(
    connection: Connection[Any],
    reporter_id: str,
    window_seconds: int = 60,
) -> int:
    row = connection.execute(
        """
        SELECT COUNT(*)
        FROM reports
        WHERE reporter_id = %s::uuid
          AND created_at >= NOW() - (%s * INTERVAL '1 second')
        """,
        (reporter_id, window_seconds),
    ).fetchone()
    return int(row[0]) if row is not None else 0


def get_review_pair_meta(
    connection: Connection[Any],
    review_id: str,
) -> dict[str, str] | None:
    row = connection.execute(
        """
        SELECT group_id::text, reviewer_id::text, reviewee_id::text
        FROM member_reviews
        WHERE review_id = %s::uuid
        """,
        (review_id,),
    ).fetchone()
    if row is None:
        return None
    return {
        "groupId": str(row[0]),
        "reviewerId": str(row[1]),
        "revieweeId": str(row[2]),
    }


def insert_report(
    connection: Connection[Any],
    *,
    reporter_id: str,
    target_type: ReportTargetType,
    target_id: str,
    department_id: str | None,
    reason: str,
    description: str | None,
) -> dict[str, Any]:
    row = connection.execute(
        """
        INSERT INTO reports (
            reporter_id, target_type, target_id, department_id, reason, description
        )
        VALUES (%s::uuid, %s::report_target_type, %s::uuid, %s::uuid, %s, %s)
        RETURNING report_id::text
        """,
        (reporter_id, target_type, target_id, department_id, reason, description),
    ).fetchone()
    if row is None:
        raise AppError(500, "REPORT_CREATE_FAILED", "Không thể tạo báo cáo vi phạm.")
    created = get_report_by_id(connection, str(row[0]))
    if created is None:
        raise AppError(500, "REPORT_CREATE_FAILED", "Không thể tải báo cáo vừa tạo.")
    return created


def list_reports_by_reporter(
    connection: Connection[Any],
    reporter_id: str,
    filters: MyReportsFilter,
) -> tuple[list[dict[str, Any]], int]:
    conditions = ["r.reporter_id = %s::uuid"]
    params: list[Any] = [reporter_id]
    if filters.status:
        conditions.append("r.status = %s::report_status")
        params.append(filters.status)

    where_sql = f"WHERE {' AND '.join(conditions)}"
    count_row = connection.execute(
        f"SELECT COUNT(*) FROM reports r {where_sql}",
        tuple(params),
    ).fetchone()
    total = int(count_row[0]) if count_row else 0
    if total == 0:
        return [], 0

    offset = (filters.page - 1) * filters.limit
    rows = connection.execute(
        f"""
        SELECT {_REPORT_SELECT_COLUMNS}
        {_REPORT_FROM_JOIN}
        {where_sql}
        ORDER BY r.created_at DESC, r.report_id DESC
        LIMIT %s OFFSET %s
        """,
        (*params, filters.limit, offset),
    ).fetchall()
    return [_serialize_report_row(row) for row in rows], total


def _build_moderation_where_clause(
    filters: ModerationQueueFilter,
    scope: ModerationAccessScope,
) -> tuple[str, list[Any]] | None:
    conditions: list[str] = []
    params: list[Any] = []

    if filters.status:
        conditions.append("r.status = %s::report_status")
        params.append(filters.status)

    if filters.target_type:
        conditions.append("r.target_type = %s::report_target_type")
        params.append(filters.target_type)

    if filters.department_id:
        conditions.append("r.department_id = %s::uuid")
        params.append(filters.department_id)

    if not scope.is_unrestricted:
        if not scope.rules:
            return None
        rule_clauses: list[str] = []
        for rule in scope.rules:
            sub_conditions: list[str] = []
            if rule.department_id is not None:
                sub_conditions.append("r.department_id = %s::uuid")
                params.append(rule.department_id)
            if rule.category is not None:
                pattern = f"%{_escape_like_pattern(rule.category)}%"
                sub_conditions.append(
                    "(r.reason ILIKE %s ESCAPE '\\' OR r.target_type::text ILIKE %s ESCAPE '\\')"
                )
                params.extend([pattern, pattern])
            if rule.allow_dept_escalated:
                sub_conditions.append(
                    f"(r.status != 'Escalated'::report_status OR ({_ESCALATED_TO_SQL_EXPR}) != 'SchoolAdmin')"
                )
            else:
                sub_conditions.append("r.status != 'Escalated'::report_status")
            rule_clauses.append(f"({' AND '.join(sub_conditions)})")
        conditions.append(f"({' OR '.join(rule_clauses)})")

    where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    return where_sql, params


def _build_moderation_order_by_sql(scope: ModerationAccessScope) -> str:
    if scope.viewer_tier == "SchoolAdmin":
        return f"""
            CASE
                WHEN r.status = 'Escalated'::report_status
                     AND ({_ESCALATED_TO_SQL_EXPR}) = 'SchoolAdmin' THEN 1
                WHEN r.status = 'Escalated'::report_status THEN 2
                WHEN r.status = 'New'::report_status THEN 3
                WHEN r.status = 'In Review'::report_status THEN 4
                ELSE 5
            END
        """
    if scope.viewer_tier == "DepartmentAdmin":
        return """
            CASE r.status
                WHEN 'Escalated'::report_status THEN 1
                WHEN 'New'::report_status THEN 2
                WHEN 'In Review'::report_status THEN 3
                ELSE 4
            END
        """
    return """
        CASE r.status
            WHEN 'New'::report_status THEN 1
            WHEN 'In Review'::report_status THEN 2
            WHEN 'Escalated'::report_status THEN 3
            ELSE 4
        END
    """


def list_moderation_reports(
    connection: Connection[Any],
    filters: ModerationQueueFilter,
    scope: ModerationAccessScope,
) -> tuple[list[dict[str, Any]], int]:
    built = _build_moderation_where_clause(filters, scope)
    if built is None:
        return [], 0
    where_sql, params = built

    count_row = connection.execute(
        f"SELECT COUNT(*) FROM reports r {where_sql}",
        tuple(params),
    ).fetchone()
    total = int(count_row[0]) if count_row else 0
    if total == 0:
        return [], 0

    order_priority_sql = _build_moderation_order_by_sql(scope)
    offset = (filters.page - 1) * filters.limit
    rows = connection.execute(
        f"""
        SELECT {_REPORT_SELECT_COLUMNS}
        {_REPORT_FROM_JOIN}
        {where_sql}
        ORDER BY
            {order_priority_sql},
            r.created_at DESC,
            r.report_id DESC
        LIMIT %s OFFSET %s
        """,
        (*params, filters.limit, offset),
    ).fetchall()
    return [_serialize_report_row(row) for row in rows], total


def get_report_by_id(
    connection: Connection[Any],
    report_id: str,
    *,
    for_update: bool = False,
) -> dict[str, Any] | None:
    lock_sql = "FOR UPDATE OF r" if for_update else ""
    row = connection.execute(
        f"""
        SELECT {_REPORT_SELECT_COLUMNS}
        {_REPORT_FROM_JOIN}
        WHERE r.report_id = %s::uuid
        {lock_sql}
        """,
        (report_id,),
    ).fetchone()
    return _serialize_report_row(row) if row is not None else None


def get_report_actions(
    connection: Connection[Any],
    report_id: str,
) -> list[dict[str, Any]]:
    rows = connection.execute(
        """
        SELECT
            ma.action_id::text,
            ma.action_type,
            ma.note,
            ma.actor_id::text,
            u.full_name AS actor_name,
            ma.created_at
        FROM moderation_actions ma
        JOIN users u ON u.user_id = ma.actor_id
        WHERE ma.report_id = %s::uuid
        ORDER BY ma.created_at ASC, ma.action_id ASC
        """,
        (report_id,),
    ).fetchall()
    return [
        {
            "actionId": row[0],
            "actionType": row[1],
            "note": row[2],
            "actorId": row[3],
            "actorName": row[4],
            "createdAt": row[5].isoformat() if row[5] else None,
        }
        for row in rows
    ]


def build_evidence_snapshot(
    connection: Connection[Any],
    target_type: str,
    target_id: str,
) -> dict[str, Any] | None:
    """Trích xuất bằng chứng gốc từ DB (gồm cả nội dung đã soft-delete theo FR-CHAT-05 và log gốc FR-RATE-06)."""
    if target_type == "User":
        row = connection.execute(
            """
            SELECT
                u.user_id::text,
                u.full_name,
                u.email,
                u.status::text,
                CASE
                    WHEN COALESCE((sp.privacy_settings->>'show_student_code')::boolean, FALSE)
                    THEN sp.student_code
                    ELSE NULL
                END AS visible_student_code,
                d.name
            FROM users u
            LEFT JOIN student_profiles sp ON sp.user_id = u.user_id
            LEFT JOIN departments d ON d.department_id = sp.department_id
            WHERE u.user_id = %s::uuid
            """,
            (target_id,),
        ).fetchone()
        if row is None:
            return None
        snapshot: dict[str, Any] = {
            "userId": row[0],
            "fullName": row[1],
            "email": row[2],
            "status": row[3],
            "departmentName": row[5],
        }
        if row[4] is not None:
            snapshot["studentCode"] = row[4]
        return snapshot

    if target_type == "Group":
        row = connection.execute(
            """
            SELECT
                sg.group_id::text,
                sg.name,
                sg.subject_name,
                sg.status::text,
                sg.privacy::text,
                sg.purpose,
                d.name AS department_name,
                u.full_name AS creator_name
            FROM study_groups sg
            LEFT JOIN departments d ON d.department_id = sg.department_id
            JOIN users u ON u.user_id = sg.created_by
            WHERE sg.group_id = %s::uuid
            """,
            (target_id,),
        ).fetchone()
        if row is None:
            return None
        return {
            "groupId": row[0],
            "groupName": row[1],
            "subjectName": row[2],
            "status": row[3],
            "privacy": row[4],
            "purpose": row[5],
            "departmentName": row[6],
            "creatorName": row[7],
        }

    if target_type == "Message":
        row = connection.execute(
            """
            SELECT
                gm.message_id::text,
                gm.group_id::text,
                sg.name AS group_name,
                u.full_name AS sender_name,
                u.email AS sender_email,
                gm.content,
                gm.is_deleted,
                gm.deleted_at,
                gm.created_at
            FROM group_messages gm
            JOIN study_groups sg ON sg.group_id = gm.group_id
            JOIN users u ON u.user_id = gm.sender_id
            WHERE gm.message_id = %s::uuid
            """,
            (target_id,),
        ).fetchone()
        if row is None:
            return None
        return {
            "messageId": row[0],
            "groupId": row[1],
            "groupName": row[2],
            "senderName": row[3],
            "senderEmail": row[4],
            "content": row[5],
            "isDeleted": bool(row[6]),
            "deletedAt": row[7].isoformat() if row[7] else None,
            "createdAt": row[8].isoformat() if row[8] else None,
        }

    if target_type == "File":
        row = connection.execute(
            """
            SELECT
                gf.file_id::text,
                gf.group_id::text,
                sg.name AS group_name,
                u.full_name AS owner_name,
                gf.file_name,
                gf.mime_type,
                gf.file_size_bytes,
                gf.is_deleted,
                gf.deleted_at,
                gf.created_at
            FROM group_files gf
            JOIN study_groups sg ON sg.group_id = gf.group_id
            JOIN users u ON u.user_id = gf.owner_id
            WHERE gf.file_id = %s::uuid
            """,
            (target_id,),
        ).fetchone()
        if row is None:
            return None
        return {
            "fileId": row[0],
            "groupId": row[1],
            "groupName": row[2],
            "ownerName": row[3],
            "fileName": row[4],
            "mimeType": row[5],
            "fileSizeBytes": int(row[6]),
            "isDeleted": bool(row[7]),
            "deletedAt": row[8].isoformat() if row[8] else None,
            "createdAt": row[9].isoformat() if row[9] else None,
        }

    if target_type == "Review":
        row = connection.execute(
            """
            SELECT
                mr.review_id::text,
                mr.group_id::text,
                sg.name AS group_name,
                reviewer.full_name AS reviewer_name,
                reviewee.full_name AS reviewee_name,
                mr.score,
                mr.comment,
                mr.criteria_detail,
                cm.system_score,
                cm.peer_score,
                cm.final_score,
                mr.created_at
            FROM member_reviews mr
            JOIN study_groups sg ON sg.group_id = mr.group_id
            JOIN users reviewer ON reviewer.user_id = mr.reviewer_id
            JOIN users reviewee ON reviewee.user_id = mr.reviewee_id
            LEFT JOIN contribution_metrics cm
              ON cm.group_id = mr.group_id AND cm.user_id = mr.reviewee_id
            WHERE mr.review_id = %s::uuid
            """,
            (target_id,),
        ).fetchone()
        if row is None:
            audit_row = connection.execute(
                """
                SELECT metadata->'removedReviewSnapshot'
                FROM audit_logs
                WHERE entity_type = 'reports'
                  AND action = 'RESOLVE_REPORT'
                  AND metadata->'removedReviewSnapshot'->>'reviewId' = %s
                ORDER BY created_at DESC, log_id DESC
                LIMIT 1
                """,
                (target_id,),
            ).fetchone()
            if audit_row and isinstance(audit_row[0], dict):
                return {**audit_row[0], "isRemovedByModeration": True}
            return None
        return {
            "reviewId": row[0],
            "groupId": row[1],
            "groupName": row[2],
            "reviewerName": row[3],
            "revieweeName": row[4],
            "score": int(row[5]),
            "comment": row[6],
            "criteriaDetail": row[7],
            "systemScore": float(row[8]) if row[8] is not None else None,
            "peerScore": float(row[9]) if row[9] is not None else None,
            "finalScore": float(row[10]) if row[10] is not None else None,
            "createdAt": row[11].isoformat() if row[11] else None,
        }

    return None


def update_report_claim(
    connection: Connection[Any],
    report_id: str,
    actor_id: str,
) -> None:
    connection.execute(
        """
        UPDATE reports
        SET status = 'In Review'::report_status,
            assigned_to = %s::uuid,
            updated_at = NOW()
        WHERE report_id = %s::uuid
        """,
        (actor_id, report_id),
    )


def update_report_escalate(
    connection: Connection[Any],
    report_id: str,
) -> None:
    connection.execute(
        """
        UPDATE reports
        SET status = 'Escalated'::report_status,
            assigned_to = NULL,
            updated_at = NOW()
        WHERE report_id = %s::uuid
        """,
        (report_id,),
    )


def update_report_close(
    connection: Connection[Any],
    report_id: str,
    target_status: str,
    resolution_note: str,
    actor_id: str,
) -> None:
    connection.execute(
        """
        UPDATE reports
        SET status = %s::report_status,
            resolution_note = %s,
            assigned_to = %s::uuid,
            updated_at = NOW()
        WHERE report_id = %s::uuid
        """,
        (target_status, resolution_note, actor_id, report_id),
    )


def soft_hide_target_content(
    connection: Connection[Any],
    target_type: str,
    target_id: str,
) -> tuple[bool, str | None]:
    from app.modules.contributions import service as contribution_service

    if target_type == "Message":
        row = connection.execute(
            """
            SELECT group_id::text, sender_id::text, is_deleted
            FROM group_messages
            WHERE message_id = %s::uuid
            FOR UPDATE
            """,
            (target_id,),
        ).fetchone()
        if row is None:
            return False, None
        group_id, sender_id, already_deleted = str(row[0]), str(row[1]), bool(row[2])
        if not already_deleted:
            connection.execute(
                """
                UPDATE group_messages
                SET is_deleted = TRUE, deleted_at = COALESCE(deleted_at, NOW())
                WHERE message_id = %s::uuid AND is_deleted = FALSE
                """,
                (target_id,),
            )
            connection.execute(
                """
                UPDATE contribution_metrics
                SET valid_messages_cnt = GREATEST(valid_messages_cnt - 1, 0),
                    updated_at = NOW()
                WHERE group_id = %s::uuid AND user_id = %s::uuid
                """,
                (group_id, sender_id),
            )
            contribution_service.sync_member_contribution_in_tx(
                connection,
                group_id,
                sender_id,
            )
        return (not already_deleted), group_id

    if target_type == "File":
        row = connection.execute(
            """
            SELECT group_id::text, owner_id::text, is_deleted
            FROM group_files
            WHERE file_id = %s::uuid
            FOR UPDATE
            """,
            (target_id,),
        ).fetchone()
        if row is None:
            return False, None
        group_id, owner_id, already_deleted = str(row[0]), str(row[1]), bool(row[2])
        if not already_deleted:
            connection.execute(
                """
                UPDATE group_files
                SET is_deleted = TRUE, deleted_at = COALESCE(deleted_at, NOW())
                WHERE file_id = %s::uuid AND is_deleted = FALSE
                """,
                (target_id,),
            )
            connection.execute(
                """
                UPDATE contribution_metrics
                SET files_uploaded_cnt = GREATEST(files_uploaded_cnt - 1, 0),
                    updated_at = NOW()
                WHERE group_id = %s::uuid AND user_id = %s::uuid
                """,
                (group_id, owner_id),
            )
            contribution_service.sync_member_contribution_in_tx(
                connection,
                group_id,
                owner_id,
            )
        return (not already_deleted), None

    if target_type == "Review":
        row = connection.execute(
            """
            SELECT group_id::text, reviewee_id::text
            FROM member_reviews
            WHERE review_id = %s::uuid
            FOR UPDATE
            """,
            (target_id,),
        ).fetchone()
        if row is None:
            return False, None
        group_id, reviewee_id = str(row[0]), str(row[1])
        connection.execute(
            "DELETE FROM member_reviews WHERE review_id = %s::uuid",
            (target_id,),
        )
        contribution_service.sync_member_contribution_in_tx(
            connection,
            group_id,
            reviewee_id,
        )
        return True, None

    return False, None


def find_escalation_recipient_ids(
    connection: Connection[Any],
    escalate_to: str,
    department_id: str | None,
) -> list[str]:
    if escalate_to == "DepartmentAdmin" and department_id is not None:
        rows = connection.execute(
            """
            SELECT DISTINCT ura.user_id::text
            FROM user_role_assignments ura
            JOIN users u ON u.user_id = ura.user_id
            WHERE ura.role = 'DepartmentAdmin'::system_role_type
              AND ura.department_id = %s::uuid
              AND u.status = 'Active'::account_status
            """,
            (department_id,),
        ).fetchall()
        if rows:
            return [row[0] for row in rows]
        # Fallback sang SchoolAdmin nếu Khoa chưa có DepartmentAdmin đang Active (P2-11)

    rows = connection.execute(
        """
        SELECT DISTINCT ura.user_id::text
        FROM user_role_assignments ura
        JOIN users u ON u.user_id = ura.user_id
        WHERE ura.role = 'SchoolAdmin'::system_role_type
          AND u.status = 'Active'::account_status
        """
    ).fetchall()
    return [row[0] for row in rows]


def create_moderation_action(
    connection: Connection[Any],
    entry: ModerationActionInput,
) -> str:
    row = connection.execute(
        """
        INSERT INTO moderation_actions (report_id, actor_id, action_type, note)
        VALUES (%s::uuid, %s::uuid, %s, %s)
        RETURNING action_id::text
        """,
        (entry.report_id, entry.actor_id, entry.action_type, entry.note),
    ).fetchone()
    if row is None:
        raise AppError(500, "MODERATION_ACTION_FAILED", "Không thể ghi lịch sử xử lý báo cáo.")
    return str(row[0])


def create_audit_log(connection: Connection[Any], entry: AuditLogEntry) -> str:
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
        raise AppError(500, "AUDIT_LOG_FAILED", "Không thể ghi nhật ký kiểm toán.")
    return str(row[0])


def create_notification(connection: Connection[Any], entry: NotificationEntry) -> str:
    safe_title = entry.title.strip()[:200] or "Thông báo kiểm duyệt"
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

