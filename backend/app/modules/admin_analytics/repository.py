from typing import Any

from app.modules.admin_analytics.schemas import (
    AuditLogQueryContext,
    AuditLogRecord,
    DASHBOARD_TREND_DAYS,
    DailyActivityPoint,
    DepartmentGroupCount,
    OPEN_REPORT_STATUSES,
)

_UUID_REGEX = "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"

_SYSTEM_ONLY_FILTER = """
    LOWER(al.entity_type) NOT IN (
        'system_configs', 'system_config', 'user_role_assignments', 'user_role_assignment'
    )
    AND al.action NOT IN (
        'CREATE_STAFF_USER', 'UPDATE_USER_ROLE_SCOPE', 'REVOKE_USER_ROLE'
    )
"""

# [AC-10, OPEN-08] Cách ly phạm vi khoa cho DepartmentAdmin:
# - Nhánh users chỉ kiểm student_profiles (chủ đích không tính user_role_assignments
#   để không lộ thao tác cấp SchoolAdmin lên tài khoản staff khoa).
# - Nhánh 7 dùng CASE WHEN ~ regex (PG bảo đảm thứ tự CASE, tránh 22P02);
#   nhánh 8 dùng so sánh mảng text && (bỏ hẳn cast ::uuid).
_DEPT_AUDIT_SCOPE_SQL = f"""
(
    (
        LOWER(al.entity_type) IN ('study_groups', 'study_group')
        AND EXISTS (
            SELECT 1 FROM study_groups sg
            WHERE sg.group_id = al.entity_id AND sg.department_id = ANY(%s::uuid[])
        )
    )
    OR (
        LOWER(al.entity_type) IN ('reports', 'report')
        AND EXISTS (
            SELECT 1 FROM reports r
            WHERE r.report_id = al.entity_id AND r.department_id = ANY(%s::uuid[])
        )
    )
    OR (
        LOWER(al.entity_type) IN ('group_messages', 'group_message')
        AND EXISTS (
            SELECT 1
            FROM group_messages gm
            JOIN study_groups sg ON sg.group_id = gm.group_id
            WHERE gm.message_id = al.entity_id AND sg.department_id = ANY(%s::uuid[])
        )
    )
    OR (
        LOWER(al.entity_type) IN ('group_files', 'group_file')
        AND EXISTS (
            SELECT 1
            FROM group_files gf
            JOIN study_groups sg ON sg.group_id = gf.group_id
            WHERE gf.file_id = al.entity_id AND sg.department_id = ANY(%s::uuid[])
        )
    )
    OR (
        LOWER(al.entity_type) IN ('member_reviews', 'member_review')
        AND EXISTS (
            SELECT 1
            FROM member_reviews mr
            JOIN study_groups sg ON sg.group_id = mr.group_id
            WHERE mr.review_id = al.entity_id AND sg.department_id = ANY(%s::uuid[])
        )
    )
    OR (
        LOWER(al.entity_type) IN ('users', 'user')
        AND EXISTS (
            SELECT 1 FROM student_profiles sp
            WHERE sp.user_id = al.entity_id AND sp.department_id = ANY(%s::uuid[])
        )
    )
    OR (
        {_SYSTEM_ONLY_FILTER}
        AND EXISTS (
            SELECT 1 FROM study_groups sg
            WHERE sg.group_id = CASE
                WHEN BTRIM(al.metadata->>'group_id') ~ '{_UUID_REGEX}'
                    THEN BTRIM(al.metadata->>'group_id')::uuid
                WHEN BTRIM(al.metadata->>'groupId') ~ '{_UUID_REGEX}'
                    THEN BTRIM(al.metadata->>'groupId')::uuid
            END
              AND sg.department_id = ANY(%s::uuid[])
        )
    )
    OR (
        {_SYSTEM_ONLY_FILTER}
        AND ARRAY[
            LOWER(BTRIM(al.metadata->>'department_id')),
            LOWER(BTRIM(al.metadata->>'departmentId'))
        ] && %s::text[]
    )
)
"""

# [P2-1] Lọc sargable (created_at >= start_ts) để PostgreSQL tận dụng B-tree index T-39
_TREND_7_DAYS_SQL_TEMPLATE = """
    WITH days AS (
        SELECT generate_series(
            (NOW() AT TIME ZONE 'UTC')::date - make_interval(days => %s),
            (NOW() AT TIME ZONE 'UTC')::date,
            INTERVAL '1 day'
        )::date AS day
    ),
    bounds AS (SELECT (MIN(day)::timestamp AT TIME ZONE 'UTC') AS start_ts FROM days),
    msg_counts AS (
        SELECT (m.created_at AT TIME ZONE 'UTC')::date AS day, COUNT(*) AS cnt
        FROM group_messages m
        JOIN study_groups sg ON sg.group_id = m.group_id
        CROSS JOIN bounds b
        WHERE m.is_deleted = FALSE
          AND m.created_at >= b.start_ts
          {dept_filter}
        GROUP BY 1
    ),
    file_counts AS (
        SELECT (f.created_at AT TIME ZONE 'UTC')::date AS day, COUNT(*) AS cnt
        FROM group_files f
        JOIN study_groups sg ON sg.group_id = f.group_id
        CROSS JOIN bounds b
        WHERE f.is_deleted = FALSE
          AND f.created_at >= b.start_ts
          {dept_filter}
        GROUP BY 1
    ),
    member_counts AS (
        SELECT (gm.joined_at AT TIME ZONE 'UTC')::date AS day, COUNT(*) AS cnt
        FROM group_memberships gm
        JOIN study_groups sg ON sg.group_id = gm.group_id
        CROSS JOIN bounds b
        WHERE gm.joined_at >= b.start_ts
          {dept_filter}
        GROUP BY 1
    )
    SELECT
        TO_CHAR(d.day, 'YYYY-MM-DD') AS day_str,
        COALESCE(mc.cnt, 0) AS messages,
        COALESCE(fc.cnt, 0) AS files,
        COALESCE(mb.cnt, 0) AS new_members
    FROM days d
    LEFT JOIN msg_counts mc ON mc.day = d.day
    LEFT JOIN file_counts fc ON fc.day = d.day
    LEFT JOIN member_counts mb ON mb.day = d.day
    ORDER BY d.day ASC
"""

_SELECT_AUDIT_LOGS_TEMPLATE = """
    SELECT
        al.log_id,
        al.actor_id,
        u.full_name,
        u.email,
        al.action,
        al.entity_type,
        al.entity_id,
        al.reason,
        al.metadata,
        al.created_at
    FROM audit_logs al
    LEFT JOIN users u ON u.user_id = al.actor_id
    {where_sql}
    ORDER BY al.created_at DESC, al.log_id DESC
    LIMIT %s OFFSET %s
"""


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def set_readonly_repeatable_read(connection: Any) -> None:
    """[P2-3] Bảo đảm snapshot đồng nhất giữa các truy vấn đọc Dashboard & AuditLog."""
    connection.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")


def department_exists(connection: Any, department_id: str) -> bool:
    row = connection.execute(
        "SELECT 1 FROM departments WHERE department_id = %s::uuid",
        (department_id,),
    ).fetchone()
    return row is not None


def fetch_user_counts(
    connection: Any,
    department_ids: tuple[str, ...] | None,
) -> tuple[int, int]:
    """Đếm tổng số user và user Active (toàn trường hoặc trong phạm vi khoa)."""
    if department_ids is None:
        row = connection.execute(
            """
            SELECT
                COUNT(*),
                COUNT(*) FILTER (WHERE status = 'Active'::account_status)
            FROM users
            """
        ).fetchone()
    else:
        dept_list = list(department_ids)
        row = connection.execute(
            """
            SELECT
                COUNT(DISTINCT u.user_id),
                COUNT(DISTINCT u.user_id) FILTER (WHERE u.status = 'Active'::account_status)
            FROM users u
            WHERE EXISTS (
                SELECT 1 FROM student_profiles sp
                WHERE sp.user_id = u.user_id AND sp.department_id = ANY(%s::uuid[])
            )
               OR EXISTS (
                SELECT 1 FROM user_role_assignments ura
                WHERE ura.user_id = u.user_id AND ura.department_id = ANY(%s::uuid[])
            )
            """,
            (dept_list, dept_list),
        ).fetchone()
    return (int(row[0]), int(row[1])) if row else (0, 0)


def fetch_groups_by_status(
    connection: Any,
    department_ids: tuple[str, ...] | None,
) -> dict[str, int]:
    if department_ids is None:
        rows = connection.execute(
            """
            SELECT status::text, COUNT(*)
            FROM study_groups
            GROUP BY status
            """
        ).fetchall()
    else:
        rows = connection.execute(
            """
            SELECT status::text, COUNT(*)
            FROM study_groups
            WHERE department_id = ANY(%s::uuid[])
            GROUP BY status
            """,
            (list(department_ids),),
        ).fetchall()
    return {str(row[0]): int(row[1]) for row in rows}


def fetch_groups_by_department(
    connection: Any,
    department_ids: tuple[str, ...] | None,
) -> list[DepartmentGroupCount]:
    if department_ids is None:
        rows = connection.execute(
            """
            SELECT d.department_id, d.code, d.name, COUNT(sg.group_id) AS group_count
            FROM departments d
            LEFT JOIN study_groups sg ON sg.department_id = d.department_id
            GROUP BY d.department_id, d.code, d.name
            ORDER BY group_count DESC, d.code ASC
            """
        ).fetchall()
    else:
        rows = connection.execute(
            """
            SELECT d.department_id, d.code, d.name, COUNT(sg.group_id) AS group_count
            FROM departments d
            LEFT JOIN study_groups sg ON sg.department_id = d.department_id
            WHERE d.department_id = ANY(%s::uuid[])
            GROUP BY d.department_id, d.code, d.name
            ORDER BY group_count DESC, d.code ASC
            """,
            (list(department_ids),),
        ).fetchall()
    return [
        DepartmentGroupCount(
            department_id=row[0],
            department_code=str(row[1]),
            department_name=str(row[2]),
            count=int(row[3]),
        )
        for row in rows
    ]


def fetch_pending_reports_count(
    connection: Any,
    department_ids: tuple[str, ...] | None,
) -> int:
    statuses = list(OPEN_REPORT_STATUSES)
    if department_ids is None:
        row = connection.execute(
            """
            SELECT COUNT(*)
            FROM reports
            WHERE status = ANY(%s::report_status[])
            """,
            (statuses,),
        ).fetchone()
    else:
        row = connection.execute(
            """
            SELECT COUNT(*)
            FROM reports
            WHERE status = ANY(%s::report_status[])
              AND department_id = ANY(%s::uuid[])
            """,
            (statuses, list(department_ids)),
        ).fetchone()
    return int(row[0]) if row else 0


def fetch_activity_trend_7_days(
    connection: Any,
    department_ids: tuple[str, ...] | None,
) -> list[DailyActivityPoint]:
    """[FR-ADMIN-08] Chuỗi 7 ngày UTC gần nhất (messages, files, newMembers) lấp đủ 0."""
    dept_filter = "AND sg.department_id = ANY(%s::uuid[])" if department_ids is not None else ""
    params: list[Any] = [DASHBOARD_TREND_DAYS - 1]
    if department_ids is not None:
        dept_list = list(department_ids)
        params.extend([dept_list, dept_list, dept_list])

    rows = connection.execute(
        _TREND_7_DAYS_SQL_TEMPLATE.format(dept_filter=dept_filter),
        tuple(params),
    ).fetchall()
    return [
        DailyActivityPoint(
            date_str=str(row[0]),
            messages=int(row[1]),
            files=int(row[2]),
            new_members=int(row[3]),
        )
        for row in rows
    ]


def _build_audit_where(context: AuditLogQueryContext) -> tuple[str, list[Any]]:
    conditions: list[str] = []
    params: list[Any] = []
    flt = context.filters

    if context.department_ids is not None:
        dept_list = list(context.department_ids)
        dept_lower = [d.lower() for d in dept_list]
        conditions.append(_DEPT_AUDIT_SCOPE_SQL)
        params.extend([dept_list] * 7)
        params.append(dept_lower)
    if flt.actor_id is not None:
        conditions.append("al.actor_id = %s::uuid")
        params.append(flt.actor_id)
    if flt.action is not None:
        conditions.append("al.action ILIKE %s ESCAPE '\\'")
        params.append(f"%{_escape_like(flt.action)}%")
    if context.entity_type_variants is not None:
        conditions.append("LOWER(al.entity_type) = ANY(%s)")
        params.append(list(context.entity_type_variants))
    if flt.entity_id is not None:
        conditions.append("al.entity_id = %s::uuid")
        params.append(flt.entity_id)
    if flt.from_dt is not None:
        conditions.append("al.created_at >= %s")
        params.append(flt.from_dt)
    if flt.to_dt is not None:
        op = "<" if flt.to_exclusive else "<="
        conditions.append(f"al.created_at {op} %s")
        params.append(flt.to_dt)

    where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    return where_sql, params


def _row_to_audit_record(row: tuple[Any, ...]) -> AuditLogRecord:
    return AuditLogRecord(
        log_id=row[0],
        actor_id=row[1],
        actor_name=str(row[2]) if row[2] is not None else None,
        actor_email=str(row[3]) if row[3] is not None else None,
        action=str(row[4]),
        entity_type=str(row[5]),
        entity_id=row[6],
        reason=str(row[7]) if row[7] is not None else None,
        metadata=row[8] if isinstance(row[8], dict) else None,
        created_at=row[9],
    )


def fetch_audit_logs(
    connection: Any,
    context: AuditLogQueryContext,
) -> tuple[list[AuditLogRecord], int]:
    """[FR-ADMIN-09, NFR-AUD-01] Tra cứu nhật ký kiểm toán có lọc đa chiều & phân trang."""
    where_sql, params = _build_audit_where(context)
    total_row = connection.execute(
        f"SELECT COUNT(*) FROM audit_logs al {where_sql}",
        tuple(params),
    ).fetchone()
    total = int(total_row[0]) if total_row else 0
    offset = (context.filters.page - 1) * context.filters.limit
    if total == 0 or offset >= total:
        return [], total

    rows = connection.execute(
        _SELECT_AUDIT_LOGS_TEMPLATE.format(where_sql=where_sql),
        (*params, context.filters.limit, offset),
    ).fetchall()
    return [_row_to_audit_record(row) for row in rows], total
