from typing import Any
from uuid import UUID

import bcrypt
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from app.config.env import settings
from app.exceptions import AppError
from app.modules.study_groups.schemas import (
    CreateStudyGroupRequest,
    JoinStudyGroupRequest,
    StudyGroupSearchParams,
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
    # Escape ký tự đặc biệt của LIKE/ILIKE để người dùng gõ % hoặc _ được hiểu là ký tự thường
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
    # [AC-02] Chỉ tài khoản đã xác thực OTP và đang Active mới được tạo phòng
    # FOR UPDATE khóa dòng user để các request tạo phòng đồng thời phải chạy tuần tự (chống vượt BR-03)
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

    # [BR-03, AC-03] Tối đa 10 nhóm đang hoạt động hoặc đang chờ duyệt (Pending Approval/Active/Full/Locked)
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
    # [FR-GROUP-02] Người tạo bắt buộc phải xác nhận cam kết sử dụng đúng mục đích
    if not payload.purpose_committed:
        raise AppError(
            400,
            "PURPOSE_COMMITMENT_REQUIRED",
            "Bạn phải xác nhận cam kết sử dụng phòng học đúng mục đích.",
        )

    # Phòng Public đã bị schema xóa invite_code nên hàm này trả về None, không tốn chi phí bcrypt
    invite_code_hash = _hash_invite_code(payload.invite_code)

    with pool.connection() as connection:
        with connection.transaction():
            _ensure_creator_eligible(connection, user_id)
            _validate_department(connection, payload.department_id)

            # Kẹp giá trị cấu hình trong [2, 5] để không vi phạm CHECK constraint của DB
            default_waitlist = max(
                2, min(5, _get_int_config(connection, "default_waitlist_limit", 5))
            )
            waitlist_limit = payload.waitlist_limit or default_waitlist

            # [BR-04, BR-05, FR-GROUP-03] Mọi phòng do sinh viên tạo mặc định là Pending Approval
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
                    %s, %s, %s, 'Pending Approval',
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
                    payload.expires_at,
                    user_id,
                ),
            ).fetchone()
            group_id = group_row[0]

            # [BR-06] Người tạo phòng mặc định là Trưởng nhóm (Leader)
            connection.execute(
                """
                INSERT INTO group_memberships (group_id, user_id, group_role, is_active)
                VALUES (%s, %s, 'Leader', TRUE)
                """,
                (group_id, user_id),
            )

            # [BR-17, FR-GROUP-12] Ghi nhật ký hệ thống sự kiện tạo yêu cầu mở phòng
            connection.execute(
                """
                INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, metadata)
                VALUES (%s, 'GROUP_CREATE_REQUESTED', 'study_group', %s, %s)
                """,
                (
                    user_id,
                    group_id,
                    Jsonb({"name": payload.name, "privacy": payload.privacy}),
                ),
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


def search_study_groups(
    pool: ConnectionPool,
    filters: StudyGroupSearchParams,
) -> dict[str, Any]:
    # [AC-04, BR-07] Tìm kiếm công khai chỉ hiện phòng Active; ẩn Pending Approval và Full
    # Các chuỗi tìm kiếm đã được schema strip; chuỗi rỗng đã thành None nên không tạo điều kiện lọc
    conditions = ["sg.status = 'Active'"]
    params: list[Any] = []

    if filters.q:
        keyword = f"%{_escape_like(filters.q)}%"
        conditions.append("(sg.name ILIKE %s OR sg.subject_name ILIKE %s OR COALESCE(sg.description, '') ILIKE %s)")
        params.extend([keyword, keyword, keyword])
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
        "pagination": {
            "page": filters.page,
            "limit": filters.limit,
            "total": total,
        },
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

    group_status = row[14]
    created_by = row[16]
    # [AC-04, OPEN-03] Chỉ mở qua link trực tiếp khi Active hoặc Full; phòng chưa duyệt chỉ người tạo xem được
    if group_status not in ("Active", "Full") and viewer_id != created_by:
        raise AppError(403, "GROUP_NOT_ACCESSIBLE", "Phòng học chưa được phê duyệt hoặc đã bị khóa/lưu trữ.")

    return _serialize_group_row(row)


def list_departments(pool: ConnectionPool) -> list[dict[str, str]]:
    with pool.connection() as connection:
        rows = connection.execute(
            "SELECT department_id, code, name FROM departments ORDER BY name ASC"
        ).fetchall()
    return [
        {"departmentId": str(row[0]), "code": row[1], "name": row[2]}
        for row in rows
    ]


def _lock_active_user(connection: Any, user_id: UUID) -> None:
    # Khóa dòng user: các request tham gia/tạo phòng của cùng một người phải chạy tuần tự (chống vượt BR-03)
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
            "Tài khoản chưa kích hoạt hoặc đang bị khóa, không thể tham gia phòng.",
        )


def _ensure_join_quota(connection: Any, user_id: UUID) -> None:
    # [BR-03] Chặn nhóm thứ 11: tối đa 10 nhóm (Pending Approval/Active/Full/Locked)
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
            f"Bạn đã đạt giới hạn tối đa {max_groups} nhóm, không thể tham gia thêm.",
        )


def _log_group_event(
    connection: Any,
    user_id: UUID,
    group_id: UUID,
    action: str,
    metadata: dict[str, Any],
) -> None:
    # [BR-17] Ghi nhật ký các sự kiện tham gia phòng
    connection.execute(
        """
        INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, metadata)
        VALUES (%s, %s, 'study_group', %s, %s)
        """,
        (user_id, action, group_id, Jsonb(metadata)),
    )


def _load_joinable_group(connection: Any, group_id: UUID) -> tuple[Any, ...]:
    # Khóa dòng phòng để nhiều người bấm tham gia cùng lúc không vượt sức chứa hay hàng chờ
    group = connection.execute(
        """
        SELECT status, privacy, invite_code_hash, max_members, waitlist_limit, require_approval
        FROM study_groups
        WHERE group_id = %s
        FOR UPDATE
        """,
        (group_id,),
    ).fetchone()
    # Phòng chờ duyệt / bị từ chối không lộ ra ngoài
    if group is None or group[0] in ("Pending Approval", "Rejected"):
        raise AppError(404, "GROUP_NOT_FOUND", "Không tìm thấy phòng học.")
    if group[0] not in ("Active", "Full"):
        raise AppError(409, "GROUP_NOT_JOINABLE", "Phòng học hiện không nhận thành viên mới.")
    return group


def _ensure_no_open_request(connection: Any, group_id: UUID, user_id: UUID) -> None:
    open_request = connection.execute(
        """
        SELECT status FROM join_requests
        WHERE group_id = %s AND user_id = %s AND status IN ('Pending', 'Waitlisted')
        """,
        (group_id, user_id),
    ).fetchone()
    if open_request is None:
        return
    if open_request[0] == "Pending":
        raise AppError(409, "JOIN_REQUEST_EXISTS", "Bạn đã gửi yêu cầu tham gia phòng này rồi.")
    raise AppError(409, "JOIN_REQUEST_EXISTS", "Bạn đang nằm trong danh sách chờ của phòng này.")


def _ensure_invite_code_valid(
    privacy: str,
    invite_code: str | None,
    invite_code_hash: str | None,
) -> None:
    # Chỉ phòng Private mới cần mã mời
    if privacy != "Private":
        return
    code_ok = bool(
        invite_code
        and invite_code_hash
        and bcrypt.checkpw(invite_code.encode("utf-8"), invite_code_hash.encode("utf-8"))
    )
    if not code_ok:
        raise AppError(403, "INVALID_INVITE_CODE", "Mã mời không đúng.")


def _join_waitlist(
    connection: Any,
    user_id: UUID,
    group_id: UUID,
    group_status: str,
    waitlist_limit: int,
) -> dict[str, Any]:
    # [BR-07] Phòng đầy: ẩn khỏi tìm kiếm và mở danh sách chờ (tối đa waitlist_limit người)
    if group_status != "Full":
        connection.execute(
            "UPDATE study_groups SET status = 'Full', updated_at = NOW() WHERE group_id = %s",
            (group_id,),
        )
    waitlist_count, last_position = connection.execute(
        """
        SELECT COUNT(*), COALESCE(MAX(waitlist_position), 0)
        FROM join_requests
        WHERE group_id = %s AND status = 'Waitlisted'
        """,
        (group_id,),
    ).fetchone()
    if waitlist_count >= waitlist_limit:
        raise AppError(
            409,
            "WAITLIST_FULL",
            f"Phòng đã đầy và danh sách chờ đã đủ {waitlist_limit} người.",
        )
    position = last_position + 1
    request_id = connection.execute(
        """
        INSERT INTO join_requests (group_id, user_id, status, waitlist_position)
        VALUES (%s, %s, 'Waitlisted', %s)
        RETURNING request_id
        """,
        (group_id, user_id, position),
    ).fetchone()[0]
    _log_group_event(connection, user_id, group_id, "GROUP_WAITLISTED", {"waitlistPosition": position})
    return {
        "result": "Waitlisted",
        "groupId": str(group_id),
        "requestId": str(request_id),
        "waitlistPosition": position,
        "groupStatus": "Full",
    }


def _submit_join_request(
    connection: Any,
    user_id: UUID,
    group_id: UUID,
    group_status: str,
) -> dict[str, Any]:
    # Phòng bật duyệt: tạo yêu cầu Pending chờ Trưởng/Phó nhóm xử lý
    request_id = connection.execute(
        """
        INSERT INTO join_requests (group_id, user_id, status)
        VALUES (%s, %s, 'Pending')
        RETURNING request_id
        """,
        (group_id, user_id),
    ).fetchone()[0]
    _log_group_event(connection, user_id, group_id, "GROUP_JOIN_REQUESTED", {})
    return {
        "result": "Pending",
        "groupId": str(group_id),
        "requestId": str(request_id),
        "waitlistPosition": None,
        "groupStatus": group_status,
    }


def _join_group_directly(
    connection: Any,
    user_id: UUID,
    group_id: UUID,
    old_membership_id: Any,
    current_members: int,
    max_members: int,
) -> dict[str, Any]:
    # Phòng không bật duyệt: vào thẳng nhóm
    if old_membership_id is not None:
        # Từng rời nhóm: kích hoạt lại bản ghi cũ (bảng có ràng buộc duy nhất group_id + user_id)
        connection.execute(
            """
            UPDATE group_memberships
            SET is_active = TRUE, group_role = 'Member', joined_at = NOW(), left_at = NULL
            WHERE membership_id = %s
            """,
            (old_membership_id,),
        )
    else:
        connection.execute(
            """
            INSERT INTO group_memberships (group_id, user_id, group_role, is_active)
            VALUES (%s, %s, 'Member', TRUE)
            """,
            (group_id, user_id),
        )
    # Đủ sĩ số thì phòng chuyển Full (ẩn khỏi tìm kiếm)
    new_status = "Full" if current_members + 1 >= max_members else "Active"
    connection.execute(
        """
        UPDATE study_groups
        SET status = %s, last_activity_at = NOW(), updated_at = NOW()
        WHERE group_id = %s
        """,
        (new_status, group_id),
    )
    _log_group_event(connection, user_id, group_id, "GROUP_JOINED", {"groupStatus": new_status})
    return {
        "result": "Joined",
        "groupId": str(group_id),
        "requestId": None,
        "waitlistPosition": None,
        "groupStatus": new_status,
    }


def join_study_group(
    pool: ConnectionPool,
    user_id: UUID,
    group_id: UUID,
    payload: JoinStudyGroupRequest,
) -> dict[str, Any]:
    # [FR-GROUP-08] Tham gia phòng: vào thẳng / chờ duyệt / vào danh sách chờ khi phòng đầy
    with pool.connection() as connection:
        with connection.transaction():
            _lock_active_user(connection, user_id)
            (
                group_status,
                privacy,
                invite_code_hash,
                max_members,
                waitlist_limit,
                require_approval,
            ) = _load_joinable_group(connection, group_id)

            membership = connection.execute(
                "SELECT membership_id, is_active FROM group_memberships WHERE group_id = %s AND user_id = %s",
                (group_id, user_id),
            ).fetchone()
            if membership is not None and membership[1]:
                raise AppError(409, "ALREADY_MEMBER", "Bạn đã là thành viên của phòng này.")

            _ensure_no_open_request(connection, group_id, user_id)
            _ensure_invite_code_valid(privacy, payload.invite_code, invite_code_hash)
            _ensure_join_quota(connection, user_id)

            current_members = connection.execute(
                "SELECT COUNT(*) FROM group_memberships WHERE group_id = %s AND is_active = TRUE",
                (group_id,),
            ).fetchone()[0]

            if group_status == "Full" or current_members >= max_members:
                return _join_waitlist(connection, user_id, group_id, group_status, waitlist_limit)
            if require_approval:
                return _submit_join_request(connection, user_id, group_id, group_status)
            return _join_group_directly(
                connection,
                user_id,
                group_id,
                membership[0] if membership is not None else None,
                current_members,
                max_members,
            )
