import re
from typing import Any
from uuid import UUID

import bcrypt
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from app.config.env import settings
from app.exceptions import AppError
from app.modules.study_groups.schemas import (
    CreateStudyGroupRequest,
    StudyGroupSearchParams,
    UpdateStudyGroupRequest,
)


def _get_int_config(connection: Any, config_key: str, default_value: int) -> int:
    row = connection.execute(
        "SELECT config_value FROM system_configs WHERE config_key = %s",
        (config_key,),
    ).fetchone()
    if row is None or not str(row[0]).strip().isdigit():
        return default_value
    return int(str(row[0]).strip())


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _hash_invite_code(invite_code: str | None) -> str | None:
    if not invite_code:
        return None
    hashed = bcrypt.hashpw(
        invite_code.encode("utf-8"),
        bcrypt.gensalt(rounds=settings.bcrypt_rounds),
    )
    return hashed.decode("utf-8")


def _ensure_creator_eligible(connection: Any, user_id: UUID) -> None:
    user_row = connection.execute(
        "SELECT status FROM users WHERE user_id = %s FOR UPDATE",
        (user_id,),
    ).fetchone()
    if user_row is None:
        raise AppError(404, "USER_NOT_FOUND", "Không tìm thấy tài khoản người dùng.")
    if user_row[0] != "Active":
        raise AppError(
            403,
            "ACCOUNT_NOT_ACTIVE",
            "Tài khoản chưa kích hoạt hoặc đang bị khóa, không thể tạo phòng.",
        )

    # [BR-03, AC-03] Tối đa 10 nhóm đang hoạt động hoặc đang chờ duyệt
    max_groups = _get_int_config(connection, "max_active_groups_per_student", 10)
    active_count = connection.execute(
        """
        SELECT COUNT(*)
        FROM group_memberships gm
        JOIN study_groups sg ON sg.group_id = gm.group_id
        WHERE gm.user_id = %s
          AND gm.is_active = TRUE
          AND sg.status IN ('Pending Approval', 'Active', 'Full', 'Locked')
        """,
        (user_id,),
    ).fetchone()[0]
    if active_count >= max_groups:
        raise AppError(
            409,
            "MAX_GROUPS_REACHED",
            f"Bạn đã đạt giới hạn tối đa {max_groups} nhóm (gồm cả phòng đang chờ duyệt).",
        )


def _validate_department(connection: Any, department_id: UUID | None) -> None:
    if department_id is None:
        return
    exists = connection.execute(
        "SELECT 1 FROM departments WHERE department_id = %s",
        (department_id,),
    ).fetchone()
    if exists is None:
        raise AppError(404, "DEPARTMENT_NOT_FOUND", "Không tìm thấy khoa đã chọn.")


def _serialize_group_row(row: tuple[Any, ...]) -> dict[str, Any]:
    return {
        "groupId": str(row[0]),
        "name": row[1],
        "description": row[2],
        "subjectName": row[3],
        "groupType": row[4],
        "departmentId": str(row[5]) if row[5] else None,
        "departmentName": row[6],
        "major": row[7],
        "purpose": row[8],
        "purposeCommitted": row[9],
        "privacy": row[10],
        "maxMembers": row[11],
        "waitlistLimit": row[12],
        "requireApproval": row[13],
        "status": row[14],
        "expiresAt": row[15].isoformat() if row[15] else None,
        "createdBy": str(row[16]),
        "currentMembers": row[17],
        "availableSlots": max(0, row[11] - row[17]),
        "createdAt": row[18].isoformat(),
    }


def create_study_group(
    pool: ConnectionPool,
    user_id: UUID,
    payload: CreateStudyGroupRequest,
) -> dict[str, Any]:
    if not payload.purpose_committed:
        raise AppError(
            400,
            "PURPOSE_COMMITMENT_REQUIRED",
            "Bạn phải xác nhận cam kết sử dụng phòng học đúng mục đích.",
        )

    invite_code_hash = _hash_invite_code(payload.invite_code)
    with pool.connection() as connection:
        with connection.transaction():
            _ensure_creator_eligible(connection, user_id)
            _validate_department(connection, payload.department_id)

            default_waitlist = max(
                2, min(5, _get_int_config(connection, "default_waitlist_limit", 5))
            )
            waitlist_limit = payload.waitlist_limit or default_waitlist

            # [FR-GROUP-05, BR-05] SchoolAdmin (toàn trường) hoặc DepartmentAdmin (đúng khoa phụ trách)
            # tạo phòng trực tiếp ở trạng thái Active, không cần qua hàng đợi duyệt.
            is_direct_admin = (
                connection.execute(
                    """
                    SELECT 1 FROM user_role_assignments
                    WHERE user_id = %s
                      AND (
                        role = 'SchoolAdmin'
                        OR (
                          role = 'DepartmentAdmin'
                          AND (department_id IS NULL OR department_id = %s)
                        )
                      )
                    LIMIT 1
                    """,
                    (user_id, payload.department_id),
                ).fetchone()
                is not None
            )
            initial_status = "Active" if is_direct_admin else "Pending Approval"

            group_row = connection.execute(
                """
                INSERT INTO study_groups (
                    name, description, subject_name, group_type, department_id,
                    major, purpose, purpose_committed, privacy, invite_code_hash,
                    max_members, waitlist_limit, require_approval, status,
                    expires_at, created_by
                )
                VALUES (
                    %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s,
                    %s, %s, %s, %s::group_status,
                    %s, %s
                )
                RETURNING group_id, status, created_at
                """,
                (
                    payload.name,
                    payload.description,
                    payload.subject_name,
                    payload.group_type,
                    payload.department_id,
                    payload.major,
                    payload.purpose,
                    payload.purpose_committed,
                    payload.privacy,
                    invite_code_hash,
                    payload.max_members,
                    waitlist_limit,
                    payload.require_approval,
                    initial_status,
                    payload.expires_at,
                    user_id,
                ),
            ).fetchone()
            group_id = group_row[0]

            if is_direct_admin:
                connection.execute(
                    """
                    INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, metadata)
                    VALUES (%s, 'CREATE_GROUP_DIRECT', 'study_group', %s, %s)
                    """,
                    (user_id, group_id, Jsonb({"status": "Active", "name": payload.name})),
                )

            connection.execute(
                """
                INSERT INTO group_memberships (group_id, user_id, group_role, is_active)
                VALUES (%s, %s, 'Leader', TRUE)
                """,
                (group_id, user_id),
            )
            connection.execute(
                """
                INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, metadata)
                VALUES (%s, 'GROUP_CREATE_REQUESTED', 'study_group', %s, %s)
                """,
                (user_id, group_id, Jsonb({"name": payload.name, "privacy": payload.privacy})),
            )

    return {
        "groupId": str(group_id),
        "name": payload.name,
        "status": group_row[1],
        "privacy": payload.privacy,
        "maxMembers": payload.max_members,
        "waitlistLimit": waitlist_limit,
        "createdAt": group_row[2].isoformat(),
    }


_ROOM_CODE_QUERY_RE = re.compile(r"^[0-9a-fA-F]{8}(-[0-9a-fA-F]{0,12}){0,4}$")


def search_study_groups(
    pool: ConnectionPool,
    filters: StudyGroupSearchParams,
    viewer_id: UUID | None = None,
) -> dict[str, Any]:
    conditions = ["sg.status = 'Active'"]
    params: list[Any] = []

    is_room_code_search = bool(
        filters.q and _ROOM_CODE_QUERY_RE.fullmatch(filters.q.strip())
    )
    if viewer_id is not None and not is_room_code_search:
        conditions.append(
            """NOT EXISTS (
                SELECT 1
                FROM group_memberships my_gm
                WHERE my_gm.group_id = sg.group_id
                  AND my_gm.user_id = %s
                  AND my_gm.is_active = TRUE
            )"""
        )
        params.append(viewer_id)

    if filters.q:
        keyword = f"%{_escape_like(filters.q)}%"
        conditions.append(
            "(sg.group_id::text ILIKE %s OR sg.name ILIKE %s OR sg.subject_name ILIKE %s OR COALESCE(sg.description, '') ILIKE %s)"
        )
        params.extend([keyword, keyword, keyword, keyword])
    if filters.subject_name:
        conditions.append("sg.subject_name ILIKE %s")
        params.append(f"%{_escape_like(filters.subject_name)}%")
    if filters.department_id:
        conditions.append("sg.department_id = %s")
        params.append(filters.department_id)
    if filters.major:
        conditions.append("sg.major ILIKE %s")
        params.append(f"%{_escape_like(filters.major)}%")
    if filters.group_type:
        conditions.append("sg.group_type = %s")
        params.append(filters.group_type)
    if filters.privacy:
        conditions.append("sg.privacy = %s")
        params.append(filters.privacy)

    where_clause = " AND ".join(conditions)
    offset = (filters.page - 1) * filters.limit

    with pool.connection() as connection:
        total = connection.execute(
            f"SELECT COUNT(*) FROM study_groups sg WHERE {where_clause}",
            params,
        ).fetchone()[0]

        rows = connection.execute(
            f"""
            SELECT
                sg.group_id, sg.name, sg.description, sg.subject_name, sg.group_type,
                sg.department_id, d.name AS department_name, sg.major, sg.purpose,
                sg.purpose_committed, sg.privacy, sg.max_members, sg.waitlist_limit,
                sg.require_approval, sg.status, sg.expires_at, sg.created_by,
                COUNT(gm.membership_id) FILTER (WHERE gm.is_active = TRUE) AS current_members,
                sg.created_at
            FROM study_groups sg
            LEFT JOIN departments d ON d.department_id = sg.department_id
            LEFT JOIN group_memberships gm ON gm.group_id = sg.group_id
            WHERE {where_clause}
            GROUP BY sg.group_id, d.name
            ORDER BY sg.created_at DESC
            LIMIT %s OFFSET %s
            """,
            [*params, filters.limit, offset],
        ).fetchall()

    return {
        "items": [_serialize_group_row(row) for row in rows],
        "pagination": {"page": filters.page, "limit": filters.limit, "total": total},
    }


def _load_viewer_context(
    connection: Any,
    group_id: UUID,
    viewer_id: UUID,
) -> dict[str, Any]:
    member_row = connection.execute(
        """
        SELECT group_role::text
        FROM group_memberships
        WHERE group_id = %s AND user_id = %s AND is_active = TRUE
        """,
        (group_id, viewer_id),
    ).fetchone()
    req_row = connection.execute(
        """
        SELECT status::text, waitlist_position, slot_offered_at, offer_expires_at
        FROM join_requests
        WHERE group_id = %s
          AND user_id = %s
          AND (
              status = 'Pending'
              OR (status = 'Waitlisted' AND (offer_expires_at IS NULL OR offer_expires_at > NOW()))
          )
        ORDER BY created_at DESC
        LIMIT 1
        """,
        (group_id, viewer_id),
    ).fetchone()
    is_invited = bool(req_row and req_row[2] is not None and req_row[3] is not None)
    return {
        "isMember": member_row is not None,
        "groupRole": member_row[0] if member_row else None,
        "joinRequestStatus": req_row[0] if req_row else None,
        "waitlistPosition": req_row[1] if req_row else None,
        "isInvited": is_invited,
        "offerExpiresAt": req_row[3].isoformat() if (req_row and req_row[3]) else None,
    }


def get_study_group_by_id(
    pool: ConnectionPool,
    group_id: UUID,
    viewer_id: UUID | None,
) -> dict[str, Any]:
    with pool.connection() as connection:
        row = connection.execute(
            """
            SELECT
                sg.group_id, sg.name, sg.description, sg.subject_name, sg.group_type,
                sg.department_id, d.name AS department_name, sg.major, sg.purpose,
                sg.purpose_committed, sg.privacy, sg.max_members, sg.waitlist_limit,
                sg.require_approval, sg.status, sg.expires_at, sg.created_by,
                COUNT(gm.membership_id) FILTER (WHERE gm.is_active = TRUE) AS current_members,
                sg.created_at
            FROM study_groups sg
            LEFT JOIN departments d ON d.department_id = sg.department_id
            LEFT JOIN group_memberships gm ON gm.group_id = sg.group_id
            WHERE sg.group_id = %s
            GROUP BY sg.group_id, d.name
            """,
            (group_id,),
        ).fetchone()
        if row is None:
            raise AppError(404, "GROUP_NOT_FOUND", "Không tìm thấy phòng học.")

        group_status, created_by = row[14], row[16]
        if group_status not in ("Active", "Full") and viewer_id != created_by:
            raise AppError(403, "GROUP_NOT_ACCESSIBLE", "Phòng học chưa được phê duyệt hoặc đã bị khóa/lưu trữ.")

        # [P1-3, P2-1] Đếm waitlist còn hiệu lực (loại trừ suất giữ chỗ 24h đã quá hạn)
        waitlist_count = connection.execute(
            """
            SELECT COUNT(*)
            FROM join_requests
            WHERE group_id = %s
              AND status = 'Waitlisted'
              AND (offer_expires_at IS NULL OR offer_expires_at > NOW())
            """,
            (group_id,),
        ).fetchone()[0]
        viewer_context = _load_viewer_context(connection, group_id, viewer_id) if viewer_id else None

    result = _serialize_group_row(row)
    result["waitlistCount"] = waitlist_count
    if viewer_context is not None:
        result["viewerContext"] = viewer_context
    return result


def get_my_study_groups(pool: ConnectionPool, user_id: UUID) -> dict[str, Any]:
    with pool.connection() as connection:
        max_groups = _get_int_config(connection, "max_active_groups_per_student", 10)
        joined_rows = connection.execute(
            """
            SELECT
                sg.group_id, sg.name, sg.subject_name, sg.group_type,
                sg.privacy, sg.status::text, sg.max_members, sg.require_approval,
                gm.group_role::text,
                (SELECT COUNT(*) FROM group_memberships m WHERE m.group_id = sg.group_id AND m.is_active = TRUE)
            FROM group_memberships gm
            JOIN study_groups sg ON sg.group_id = gm.group_id
            WHERE gm.user_id = %s AND gm.is_active = TRUE
            ORDER BY gm.joined_at DESC
            """,
            (user_id,),
        ).fetchall()
        created_rows = connection.execute(
            """
            SELECT group_id, name, status::text, rejection_reason, created_at
            FROM study_groups
            WHERE created_by = %s AND status IN ('Pending Approval', 'Rejected')
            ORDER BY created_at DESC
            """,
            (user_id,),
        ).fetchall()

    active_count = sum(
        1 for r in joined_rows if r[5] in ("Pending Approval", "Active", "Full", "Locked")
    )
    return {
        "activeGroupCount": active_count,
        "maxActiveGroups": max_groups,
        "joinedGroups": [
            {
                "groupId": str(r[0]),
                "name": r[1],
                "subjectName": r[2],
                "groupType": r[3],
                "privacy": r[4],
                "status": r[5],
                "maxMembers": r[6],
                "requireApproval": r[7],
                "groupRole": r[8],
                "currentMembers": r[9],
            }
            for r in joined_rows
        ],
        "pendingOrRejectedCreated": [
            {
                "groupId": str(r[0]),
                "name": r[1],
                "status": r[2],
                "rejectionReason": r[3],
                "createdAt": r[4].isoformat(),
            }
            for r in created_rows
        ],
    }


def update_study_group_settings(
    pool: ConnectionPool,
    user_id: UUID,
    group_id: UUID,
    payload: UpdateStudyGroupRequest,
) -> dict[str, Any]:
    # [P1-1, BR-09, FR-GROUP-06] Chỉ Leader được cập nhật thông tin và bật/tắt chế độ duyệt
    fields_set = payload.model_fields_set
    if not fields_set:
        raise AppError(400, "NO_FIELDS_TO_UPDATE", "Không có trường nào cần cập nhật.")

    invite_hash = _hash_invite_code(payload.invite_code) if "invite_code" in fields_set else None
    with pool.connection() as connection:
        with connection.transaction():
            group_row = connection.execute(
                "SELECT status::text, privacy::text FROM study_groups WHERE group_id = %s FOR UPDATE",
                (group_id,),
            ).fetchone()
            if group_row is None:
                raise AppError(404, "GROUP_NOT_FOUND", "Không tìm thấy phòng học.")
            if group_row[0] not in ("Active", "Full"):
                raise AppError(403, "GROUP_NOT_ACCESSIBLE", "Phòng học hiện không ở trạng thái cho phép chỉnh sửa.")

            role_row = connection.execute(
                "SELECT group_role::text, is_active FROM group_memberships WHERE group_id = %s AND user_id = %s",
                (group_id, user_id),
            ).fetchone()
            if role_row is None or not role_row[1] or role_row[0] != "Leader":
                raise AppError(403, "GROUP_ROLE_FORBIDDEN", "Chỉ Trưởng nhóm mới có quyền cấu hình phòng học.")
            if "invite_code" in fields_set and payload.invite_code is not None and group_row[1] != "Private":
                raise AppError(400, "PUBLIC_GROUP_NO_INVITE_CODE", "Phòng Công khai không sử dụng mật khẩu.")

            updates, params = ["updated_at = NOW()"], []
            if "description" in fields_set:
                updates.append("description = %s")
                params.append(payload.description)
            if "purpose" in fields_set and payload.purpose is not None:
                updates.append("purpose = %s")
                params.append(payload.purpose)
            if "require_approval" in fields_set and payload.require_approval is not None:
                updates.append("require_approval = %s")
                params.append(payload.require_approval)
            if "invite_code" in fields_set:
                updates.append("invite_code_hash = %s")
                params.append(invite_hash)
            if "expires_at" in fields_set:
                updates.append("expires_at = %s")
                params.append(payload.expires_at)

            updated = connection.execute(
                f"""
                UPDATE study_groups
                SET {', '.join(updates)}
                WHERE group_id = %s
                RETURNING group_id, description, purpose, require_approval, expires_at, status::text
                """,
                [*params, group_id],
            ).fetchone()
            connection.execute(
                """
                INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, metadata)
                VALUES (%s, 'UPDATE_GROUP_SETTINGS', 'study_group', %s, %s)
                """,
                (user_id, group_id, Jsonb({"updatedFields": sorted(fields_set)})),
            )

    return {
        "groupId": str(updated[0]),
        "description": updated[1],
        "purpose": updated[2],
        "requireApproval": updated[3],
        "expiresAt": updated[4].isoformat() if updated[4] else None,
        "status": updated[5],
    }


def list_departments(pool: ConnectionPool) -> list[dict[str, str]]:
    with pool.connection() as connection:
        rows = connection.execute(
            "SELECT department_id, code, name FROM departments ORDER BY name ASC"
        ).fetchall()
    return [{"departmentId": str(row[0]), "code": row[1], "name": row[2]} for row in rows]