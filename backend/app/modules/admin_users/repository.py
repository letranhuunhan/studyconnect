from collections import defaultdict
import json
from typing import Any

from psycopg import Connection

from app.exceptions import AppError
from app.modules.admin_users.schemas import (
    AuditLogEntry,
    ListUsersFilter,
    NotificationEntry,
)

_USER_SELECT_COLUMNS = """
    u.user_id::text,
    u.email,
    u.full_name,
    u.avatar_url,
    u.status::text,
    sp.student_code,
    sp.department_id::text,
    d.name AS department_name,
    u.created_at,
    u.updated_at
"""


def _serialize_role_row(row: tuple[Any, ...]) -> dict[str, Any]:
    return {
        "assignmentId": row[0],
        "role": row[2],
        "departmentId": row[3],
        "departmentCode": row[4],
        "departmentName": row[5],
        "assignedCategory": row[6],
        "assignedBy": row[7],
        "createdAt": row[8].isoformat() if row[8] else None,
    }


def _serialize_user_row(
    row: tuple[Any, ...],
    roles: list[dict[str, Any]],
) -> dict[str, Any]:
    return {
        "userId": row[0],
        "email": row[1],
        "fullName": row[2],
        "avatarUrl": row[3],
        "status": row[4],
        "studentCode": row[5],
        "departmentId": row[6],
        "departmentName": row[7],
        "roles": roles,
        "createdAt": row[8].isoformat() if row[8] else None,
        "updatedAt": row[9].isoformat() if row[9] else None,
    }


def _escape_like_pattern(value: str) -> str:
    """Escape ký tự wildcard SQL (\\, %, _) để tìm kiếm chính xác theo chuỗi người dùng nhập."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _build_list_where_clause(filters: ListUsersFilter) -> tuple[str, list[Any]]:
    conditions: list[str] = []
    params: list[Any] = []

    if filters.q:
        like_term = f"%{_escape_like_pattern(filters.q)}%"
        conditions.append(
            "(u.email ILIKE %s ESCAPE '\\' OR u.full_name ILIKE %s ESCAPE '\\' OR COALESCE(sp.student_code, '') ILIKE %s ESCAPE '\\')"
        )
        params.extend([like_term, like_term, like_term])

    if filters.status:
        conditions.append("u.status = %s::account_status")
        params.append(filters.status)

    if filters.role == "Student":
        conditions.append(
            """(
                EXISTS (
                    SELECT 1 FROM user_role_assignments ura
                    WHERE ura.user_id = u.user_id AND ura.role = 'Student'::system_role_type
                )
                OR NOT EXISTS (
                    SELECT 1 FROM user_role_assignments ura
                    WHERE ura.user_id = u.user_id
                )
            )"""
        )
    elif filters.role:
        conditions.append(
            """EXISTS (
                SELECT 1 FROM user_role_assignments ura
                WHERE ura.user_id = u.user_id AND ura.role = %s::system_role_type
            )"""
        )
        params.append(filters.role)

    if filters.department_id:
        conditions.append(
            """(
                sp.department_id = %s::uuid
                OR EXISTS (
                    SELECT 1 FROM user_role_assignments ura
                    WHERE ura.user_id = u.user_id AND ura.department_id = %s::uuid
                )
            )"""
        )
        params.extend([filters.department_id, filters.department_id])

    where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    return where_sql, params


def fetch_roles_for_users(
    connection: Connection[Any],
    user_ids: list[str],
) -> dict[str, list[dict[str, Any]]]:
    if not user_ids:
        return {}
    rows = connection.execute(
        """
        SELECT
            ura.assignment_id::text,
            ura.user_id::text,
            ura.role::text,
            ura.department_id::text,
            d.code AS department_code,
            d.name AS department_name,
            ura.assigned_category,
            ura.assigned_by::text,
            ura.created_at
        FROM user_role_assignments ura
        LEFT JOIN departments d ON d.department_id = ura.department_id
        WHERE ura.user_id = ANY(%s::uuid[])
        ORDER BY ura.created_at ASC, ura.assignment_id ASC
        """,
        (user_ids,),
    ).fetchall()
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        grouped[row[1]].append(_serialize_role_row(row))
    return grouped


def list_users(
    connection: Connection[Any],
    filters: ListUsersFilter,
) -> tuple[list[dict[str, Any]], int]:
    where_sql, params = _build_list_where_clause(filters)
    count_row = connection.execute(
        f"""
        SELECT COUNT(*)
        FROM users u
        LEFT JOIN student_profiles sp ON sp.user_id = u.user_id
        {where_sql}
        """,
        tuple(params),
    ).fetchone()
    total = int(count_row[0]) if count_row else 0
    if total == 0:
        return [], 0

    offset = (filters.page - 1) * filters.limit
    rows = connection.execute(
        f"""
        SELECT {_USER_SELECT_COLUMNS}
        FROM users u
        LEFT JOIN student_profiles sp ON sp.user_id = u.user_id
        LEFT JOIN departments d ON d.department_id = sp.department_id
        {where_sql}
        ORDER BY u.created_at DESC, u.user_id ASC
        LIMIT %s OFFSET %s
        """,
        tuple([*params, filters.limit, offset]),
    ).fetchall()

    user_ids = [row[0] for row in rows]
    roles_by_user = fetch_roles_for_users(connection, user_ids)
    items = [_serialize_user_row(row, roles_by_user.get(row[0], [])) for row in rows]
    return items, total


def get_user_by_id(
    connection: Connection[Any],
    user_id: str,
    *,
    for_update: bool = False,
) -> dict[str, Any] | None:
    lock_sql = "FOR UPDATE OF u" if for_update else ""
    row = connection.execute(
        f"""
        SELECT {_USER_SELECT_COLUMNS}
        FROM users u
        LEFT JOIN student_profiles sp ON sp.user_id = u.user_id
        LEFT JOIN departments d ON d.department_id = sp.department_id
        WHERE u.user_id = %s::uuid
        {lock_sql}
        """,
        (user_id,),
    ).fetchone()
    if row is None:
        return None
    roles = fetch_roles_for_users(connection, [row[0]]).get(row[0], [])
    return _serialize_user_row(row, roles)


def get_allowed_email_domains_config(connection: Connection[Any]) -> str | None:
    row = connection.execute(
        "SELECT config_value FROM system_configs WHERE config_key = %s",
        ("allowed_email_domains",),
    ).fetchone()
    return str(row[0]) if row is not None and row[0] is not None else None


def find_existing_department_ids(
    connection: Connection[Any],
    department_ids: list[str],
) -> set[str]:
    if not department_ids:
        return set()
    rows = connection.execute(
        "SELECT department_id::text FROM departments WHERE department_id = ANY(%s::uuid[])",
        (department_ids,),
    ).fetchall()
    return {row[0] for row in rows}


def email_exists(connection: Connection[Any], email: str) -> bool:
    row = connection.execute(
        "SELECT 1 FROM users WHERE email = %s",
        (email,),
    ).fetchone()
    return row is not None


def insert_active_user(
    connection: Connection[Any],
    email: str,
    password_hash: str,
    full_name: str,
) -> str:
    row = connection.execute(
        """
        INSERT INTO users (email, password_hash, full_name, status)
        VALUES (%s, %s, %s, 'Active'::account_status)
        RETURNING user_id::text
        """,
        (email, password_hash, full_name),
    ).fetchone()
    if row is None:
        raise AppError(500, "USER_CREATE_FAILED", "Không thể tạo tài khoản mới.")
    return str(row[0])


def update_user_status(
    connection: Connection[Any],
    user_id: str,
    target_status: str,
) -> None:
    connection.execute(
        """
        UPDATE users
        SET status = %s::account_status, updated_at = NOW()
        WHERE user_id = %s::uuid
        """,
        (target_status, user_id),
    )


def replace_role_assignments(
    connection: Connection[Any],
    user_id: str,
    role: str,
    scopes: list[tuple[str | None, str | None]],
    assigned_by: str,
) -> None:
    # Xóa toàn bộ phạm vi cũ của đúng vai trò này rồi chèn tập mới đã khử trùng (tránh trùng NULL trong Postgres)
    connection.execute(
        """
        DELETE FROM user_role_assignments
        WHERE user_id = %s::uuid AND role = %s::system_role_type
        """,
        (user_id, role),
    )
    for department_id, assigned_category in scopes:
        connection.execute(
            """
            INSERT INTO user_role_assignments (
                user_id, role, department_id, assigned_category, assigned_by
            )
            VALUES (%s::uuid, %s::system_role_type, %s::uuid, %s, %s::uuid)
            """,
            (user_id, role, department_id, assigned_category, assigned_by),
        )


def get_role_assignment_for_user(
    connection: Connection[Any],
    user_id: str,
    assignment_id: str,
) -> dict[str, Any] | None:
    row = connection.execute(
        """
        SELECT
            ura.assignment_id::text,
            ura.user_id::text,
            ura.role::text,
            ura.department_id::text,
            d.code AS department_code,
            d.name AS department_name,
            ura.assigned_category,
            ura.assigned_by::text,
            ura.created_at
        FROM user_role_assignments ura
        LEFT JOIN departments d ON d.department_id = ura.department_id
        WHERE ura.user_id = %s::uuid AND ura.assignment_id = %s::uuid
        FOR UPDATE OF ura
        """,
        (user_id, assignment_id),
    ).fetchone()
    return _serialize_role_row(row) if row is not None else None


def delete_role_assignment(
    connection: Connection[Any],
    user_id: str,
    assignment_id: str,
) -> None:
    connection.execute(
        """
        DELETE FROM user_role_assignments
        WHERE user_id = %s::uuid AND assignment_id = %s::uuid
        """,
        (user_id, assignment_id),
    )


def create_audit_log(connection: Connection[Any], entry: AuditLogEntry) -> str:
    # [NFR-AUD-01] [BR-17] Lưu nhật ký mọi thao tác quản trị tài khoản & phân quyền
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
