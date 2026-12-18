import json
from typing import Any, Literal
from uuid import UUID

from psycopg_pool import ConnectionPool

from app.exceptions import AppError

_ACCESSIBLE_GROUP_STATUSES = ("Active", "Full")
_SYSTEM_ADMIN_ROLES = ("SchoolAdmin", "Moderator")


def _get_int_config(connection: Any, config_key: str, default_value: int) -> int:
    row = connection.execute(
        "SELECT config_value FROM system_configs WHERE config_key = %s",
        (config_key,),
    ).fetchone()
    if row is None or not str(row[0]).strip().isdigit():
        return default_value
    parsed = int(str(row[0]).strip())
    return parsed if parsed >= 1 else default_value


def _insert_audit_log(
    connection: Any,
    actor_id: UUID,
    action: str,
    entity_id: UUID,
    *,
    reason: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> None:
    metadata_json = json.dumps(metadata) if metadata is not None else None
    connection.execute(
        """
        INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, reason, metadata)
        VALUES (%s, %s, 'study_group', %s, %s, %s::jsonb)
        """,
        (actor_id, action, entity_id, reason, metadata_json),
    )


def _insert_notification(
    connection: Any,
    user_id: UUID,
    title: str,
    body: str,
    link_url: str,
) -> None:
    connection.execute(
        """
        INSERT INTO notifications (user_id, title, body, link_url)
        VALUES (%s, %s, %s, %s)
        """,
        (user_id, title, body, link_url),
    )


def _lock_accessible_group(
    connection: Any,
    group_id: UUID,
) -> tuple[UUID, str, str, int, UUID | None]:
    row = connection.execute(
        """
        SELECT group_id, name, status::text, max_members, department_id
        FROM study_groups
        WHERE group_id = %s
        FOR UPDATE
        """,
        (group_id,),
    ).fetchone()
    if row is None:
        raise AppError(404, "GROUP_NOT_FOUND", "Không tìm thấy phòng học.")
    if row[2] not in _ACCESSIBLE_GROUP_STATUSES:
        raise AppError(
            403,
            "GROUP_NOT_ACCESSIBLE",
            "Phòng học hiện không khả dụng để thực hiện thao tác.",
        )
    return row[0], row[1], row[2], int(row[3]), row[4]


def _require_active_membership(
    connection: Any,
    group_id: UUID,
    user_id: UUID,
    *,
    lock: bool = False,
) -> tuple[UUID, str]:
    lock_clause = " FOR UPDATE" if lock else ""
    row = connection.execute(
        f"""
        SELECT membership_id, group_role::text
        FROM group_memberships
        WHERE group_id = %s
          AND user_id = %s
          AND is_active = TRUE{lock_clause}
        """,
        (group_id, user_id),
    ).fetchone()
    if row is None:
        raise AppError(
            403,
            "NOT_GROUP_MEMBER",
            "Bạn không phải thành viên đang hoạt động của nhóm.",
        )
    return row[0], row[1]


def _require_leader(connection: Any, group_id: UUID, actor_id: UUID) -> tuple[UUID, str]:
    membership_id, role = _require_active_membership(
        connection,
        group_id,
        actor_id,
        lock=True,
    )
    if role != "Leader":
        raise AppError(
            403,
            "GROUP_ROLE_FORBIDDEN",
            "Chỉ Trưởng nhóm mới có quyền thực hiện thao tác này.",
        )
    return membership_id, role


def _is_department_admin_in_scope(
    connection: Any,
    actor_id: UUID,
    group_department_id: UUID | None,
) -> bool:
    if group_department_id is None:
        return False
    scoped = connection.execute(
        """
        SELECT 1
        FROM user_role_assignments
        WHERE user_id = %s
          AND role = 'DepartmentAdmin'::system_role_type
          AND department_id = %s
        """,
        (actor_id, group_department_id),
    ).fetchone()
    return scoped is not None


def _authorize_member_list_viewer(
    connection: Any,
    group_id: UUID,
    group_status: str,
    group_department_id: UUID | None,
    current_user: dict[str, Any],
) -> None:
    actor_id = UUID(str(current_user["id"]))
    system_role = str(current_user.get("role") or "Student")

    is_member = (
        connection.execute(
            """
            SELECT 1
            FROM group_memberships
            WHERE group_id = %s
              AND user_id = %s
              AND is_active = TRUE
            """,
            (group_id, actor_id),
        ).fetchone()
        is not None
    )

    # Thành viên đang hoạt động của phòng Active/Full luôn được xem danh sách thành viên
    if is_member and group_status in _ACCESSIBLE_GROUP_STATUSES:
        return

    if system_role in _SYSTEM_ADMIN_ROLES:
        return

    if system_role == "DepartmentAdmin":
        if _is_department_admin_in_scope(connection, actor_id, group_department_id):
            return
        raise AppError(
            403,
            "DEPARTMENT_SCOPE_FORBIDDEN",
            "Bạn không có quyền truy cập phòng học thuộc khoa khác.",
        )

    if not is_member:
        raise AppError(
            403,
            "NOT_GROUP_MEMBER",
            "Bạn không phải thành viên đang hoạt động của nhóm.",
        )

    raise AppError(
        403,
        "GROUP_NOT_ACCESSIBLE",
        "Phòng học hiện không khả dụng để truy cập.",
    )


def _select_successor(
    remaining_members: list[tuple[Any, ...]],
    successor_id: UUID | None,
) -> tuple[tuple[Any, ...], str]:
    """[BR-10] Thứ tự ưu tiên kế nhiệm: chỉ định -> Phó nhóm -> thành viên lâu nhất."""
    if successor_id is not None:
        for member in remaining_members:
            if member[1] == successor_id:
                return member, "designated"
        raise AppError(
            400,
            "INVALID_SUCCESSOR",
            "Người được chỉ định kế nhiệm không phải thành viên đang hoạt động của nhóm.",
        )

    # Ưu tiên tài khoản đang Active; chỉ fallback nếu mọi thành viên còn lại đều tạm khóa
    eligible_pool = [m for m in remaining_members if m[4] == "Active"] or remaining_members

    for member in eligible_pool:
        if member[2] == "ViceLeader":
            return member, "vice_leader"

    return eligible_pool[0], "longest_member"


def _check_waitlist_candidate_ineligible_reason(
    connection: Any,
    group_id: UUID,
    candidate_user_id: UUID,
    account_status: str,
    max_active_groups: int,
) -> str | None:
    if account_status != "Active":
        return "Tài khoản của bạn hiện không ở trạng thái hoạt động."

    already_member = connection.execute(
        """
        SELECT 1
        FROM group_memberships
        WHERE group_id = %s AND user_id = %s AND is_active = TRUE
        """,
        (group_id, candidate_user_id),
    ).fetchone()
    if already_member is not None:
        return "Bạn đã là thành viên của phòng học này."

    has_offer = connection.execute(
        """
        SELECT 1
        FROM join_requests
        WHERE group_id = %s
          AND user_id = %s
          AND status = 'Waitlisted'::join_request_status
          AND offer_expires_at IS NOT NULL
          AND offer_expires_at > NOW()
        """,
        (group_id, candidate_user_id),
    ).fetchone()
    if has_offer is not None:
        return "Bạn đang có một lời mời giữ chỗ còn hiệu lực tại phòng này."

    active_group_count = int(
        connection.execute(
            """
            SELECT COUNT(*)
            FROM group_memberships gm
            JOIN study_groups sg ON sg.group_id = gm.group_id
            WHERE gm.user_id = %s
              AND gm.is_active = TRUE
              AND sg.status IN (
                  'Pending Approval'::group_status,
                  'Active'::group_status,
                  'Full'::group_status,
                  'Locked'::group_status
              )
            """,
            (candidate_user_id,),
        ).fetchone()[0]
    )
    if active_group_count >= max_active_groups:
        return f"Bạn đã đạt giới hạn tối đa {max_active_groups} nhóm đang hoạt động."

    return None


def _process_waitlist_on_leave(
    connection: Any,
    group_id: UUID,
    group_name: str,
    current_status: str,
    max_members: int,
) -> tuple[str, UUID | None]:
    """[FR-MEMBER-05, OPEN-02] Dọn lời mời quá hạn, giữ chỗ 24h cho ứng viên hợp lệ hoặc mở lại Active."""
    hold_hours = _get_int_config(connection, "waitlist_hold_hours", 24)
    max_active_groups = _get_int_config(connection, "max_active_groups_per_student", 10)

    expired_rows = connection.execute(
        """
        UPDATE join_requests
        SET status = 'Expired'::join_request_status,
            waitlist_position = NULL,
            updated_at = NOW()
        WHERE group_id = %s
          AND status = 'Waitlisted'::join_request_status
          AND offer_expires_at IS NOT NULL
          AND offer_expires_at <= NOW()
        RETURNING request_id, user_id
        """,
        (group_id,),
    ).fetchall()
    for _, expired_user_id in expired_rows:
        _insert_notification(
            connection,
            expired_user_id,
            "Lời mời giữ chỗ đã hết hạn",
            (
                f'Lời mời tham gia phòng học "{group_name}" '
                f"đã hết hạn sau {hold_hours} giờ không phản hồi."
            ),
            f"/study-groups/{group_id}",
        )

    remaining_active_count = int(
        connection.execute(
            """
            SELECT COUNT(*)
            FROM group_memberships
            WHERE group_id = %s AND is_active = TRUE
            """,
            (group_id,),
        ).fetchone()[0]
    )
    active_offers_count = int(
        connection.execute(
            """
            SELECT COUNT(*)
            FROM join_requests
            WHERE group_id = %s
              AND status = 'Waitlisted'::join_request_status
              AND offer_expires_at IS NOT NULL
              AND offer_expires_at > NOW()
            """,
            (group_id,),
        ).fetchone()[0]
    )

    first_offered_user_id: UUID | None = None

    while remaining_active_count + active_offers_count < max_members:
        next_waitlisted = connection.execute(
            """
            SELECT jr.request_id, jr.user_id, u.status::text
            FROM join_requests jr
            JOIN users u ON u.user_id = jr.user_id
            WHERE jr.group_id = %s
              AND jr.status = 'Waitlisted'::join_request_status
              AND jr.slot_offered_at IS NULL
            ORDER BY jr.waitlist_position ASC NULLS LAST, jr.created_at ASC, jr.request_id ASC
            LIMIT 1
            FOR UPDATE OF jr
            """,
            (group_id,),
        ).fetchone()
        if next_waitlisted is None:
            break

        request_id, candidate_user_id, account_status = (
            next_waitlisted[0],
            next_waitlisted[1],
            str(next_waitlisted[2]),
        )
        ineligible_reason = _check_waitlist_candidate_ineligible_reason(
            connection,
            group_id,
            candidate_user_id,
            account_status,
            max_active_groups,
        )
        if ineligible_reason is not None:
            connection.execute(
                """
                UPDATE join_requests
                SET status = 'Cancelled'::join_request_status,
                    waitlist_position = NULL,
                    updated_at = NOW()
                WHERE request_id = %s
                """,
                (request_id,),
            )
            _insert_notification(
                connection,
                candidate_user_id,
                "Yêu cầu chờ tham gia nhóm đã bị hủy",
                f'Không thể giữ chỗ tại phòng "{group_name}": {ineligible_reason}',
                f"/study-groups/{group_id}",
            )
            continue

        connection.execute(
            """
            UPDATE join_requests
            SET slot_offered_at = NOW(),
                offer_expires_at = NOW() + make_interval(hours => %s),
                waitlist_position = NULL,
                updated_at = NOW()
            WHERE request_id = %s
            """,
            (hold_hours, request_id),
        )
        _insert_notification(
            connection,
            candidate_user_id,
            "Có chỗ trống trong phòng học bạn đang chờ",
            (
                f'Phòng "{group_name}" vừa có thành viên rời nhóm. '
                f"Bạn có {hold_hours} giờ để xác nhận tham gia."
            ),
            f"/study-groups/{group_id}",
        )
        if first_offered_user_id is None:
            first_offered_user_id = candidate_user_id
        active_offers_count += 1

    # Nén lại thứ tự waitlist_position (1..N) đồng bộ với module waitlist (T-19)
    connection.execute(
        """
        WITH ranked AS (
            SELECT request_id,
                   ROW_NUMBER() OVER (
                       ORDER BY waitlist_position ASC NULLS LAST, created_at ASC, request_id ASC
                   ) AS new_pos
            FROM join_requests
            WHERE group_id = %s
              AND status = 'Waitlisted'::join_request_status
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

    target_status = (
        "Full"
        if remaining_active_count + active_offers_count >= max_members
        else "Active"
    )
    if target_status != current_status:
        connection.execute(
            """
            UPDATE study_groups
            SET status = %s::group_status, updated_at = NOW()
            WHERE group_id = %s
            """,
            (target_status, group_id),
        )
    return target_status, first_offered_user_id


def list_group_members(
    pool: ConnectionPool,
    group_id: UUID,
    current_user: dict[str, Any],
) -> dict[str, Any]:
    """[FR-MEMBER-01..04] Lấy danh sách thành viên đang hoạt động của phòng học."""
    with pool.connection() as connection:
        group_row = connection.execute(
            """
            SELECT group_id, status::text, department_id
            FROM study_groups
            WHERE group_id = %s
            """,
            (group_id,),
        ).fetchone()
        if group_row is None:
            raise AppError(404, "GROUP_NOT_FOUND", "Không tìm thấy phòng học.")

        _authorize_member_list_viewer(
            connection,
            group_row[0],
            group_row[1],
            group_row[2],
            current_user,
        )

        rows = connection.execute(
            """
            SELECT
                gm.user_id,
                u.full_name,
                u.avatar_url,
                gm.group_role::text,
                d.name AS department_name,
                sp.major,
                gm.joined_at
            FROM group_memberships gm
            JOIN users u ON u.user_id = gm.user_id
            LEFT JOIN student_profiles sp ON sp.user_id = gm.user_id
            LEFT JOIN departments d ON d.department_id = sp.department_id
            WHERE gm.group_id = %s
              AND gm.is_active = TRUE
            ORDER BY
                CASE gm.group_role
                    WHEN 'Leader'::member_group_role THEN 1
                    WHEN 'ViceLeader'::member_group_role THEN 2
                    ELSE 3
                END,
                gm.joined_at ASC,
                gm.membership_id ASC
            """,
            (group_id,),
        ).fetchall()

    items = [
        {
            "userId": str(row[0]),
            "fullName": row[1],
            "avatarUrl": row[2],
            "groupRole": row[3],
            "departmentName": row[4],
            "major": row[5],
            "joinedAt": row[6].isoformat() if hasattr(row[6], "isoformat") else str(row[6]),
        }
        for row in rows
    ]
    return {
        "groupId": str(group_id),
        "total": len(items),
        "items": items,
    }


def update_member_role(
    pool: ConnectionPool,
    group_id: UUID,
    actor_id: UUID,
    target_user_id: UUID,
    new_role: Literal["ViceLeader", "Member"],
) -> dict[str, str]:
    """[FR-MEMBER-01] Trưởng nhóm bổ nhiệm hoặc bãi nhiệm Phó nhóm."""
    with pool.connection() as connection:
        with connection.transaction():
            _, group_name, _, _, _ = _lock_accessible_group(connection, group_id)
            _require_leader(connection, group_id, actor_id)

            if target_user_id == actor_id:
                raise AppError(
                    400,
                    "CANNOT_CHANGE_OWN_ROLE",
                    "Trưởng nhóm không thể tự đổi chức vụ của chính mình.",
                )

            target_row = connection.execute(
                """
                SELECT gm.membership_id, gm.group_role::text, u.status::text
                FROM group_memberships gm
                JOIN users u ON u.user_id = gm.user_id
                WHERE gm.group_id = %s
                  AND gm.user_id = %s
                  AND gm.is_active = TRUE
                FOR UPDATE OF gm
                """,
                (group_id, target_user_id),
            ).fetchone()
            if target_row is None:
                raise AppError(
                    404,
                    "MEMBER_NOT_FOUND",
                    "Không tìm thấy thành viên đang hoạt động trong nhóm.",
                )

            target_membership_id, previous_role, target_status = (
                target_row[0],
                target_row[1],
                target_row[2],
            )
            if target_status != "Active":
                raise AppError(
                    409,
                    "MEMBER_ACCOUNT_INACTIVE",
                    "Tài khoản của thành viên này hiện không hoạt động.",
                )
            if previous_role == "Leader":
                raise AppError(
                    400,
                    "CANNOT_CHANGE_LEADER_ROLE",
                    "Không thể thay đổi trực tiếp vai trò của Trưởng nhóm.",
                )

            if previous_role != new_role:
                connection.execute(
                    """
                    UPDATE group_memberships
                    SET group_role = %s::member_group_role
                    WHERE membership_id = %s
                    """,
                    (new_role, target_membership_id),
                )
                action = (
                    "APPOINT_VICE_LEADER"
                    if new_role == "ViceLeader"
                    else "REVOKE_VICE_LEADER"
                )
                _insert_audit_log(
                    connection,
                    actor_id,
                    action,
                    group_id,
                    metadata={
                        "target_user_id": str(target_user_id),
                        "previous_role": previous_role,
                        "new_role": new_role,
                    },
                )
                if new_role == "ViceLeader":
                    notif_title = "Bạn được bổ nhiệm làm Phó nhóm"
                    notif_body = (
                        f'Trưởng nhóm đã bổ nhiệm bạn làm Phó nhóm của phòng "{group_name}".'
                    )
                else:
                    notif_title = "Quyền Phó nhóm đã được thu hồi"
                    notif_body = (
                        f'Chức vụ của bạn trong phòng "{group_name}" đã được chuyển về Thành viên.'
                    )
                _insert_notification(
                    connection,
                    target_user_id,
                    notif_title,
                    notif_body,
                    f"/study-groups/{group_id}",
                )

    return {
        "groupId": str(group_id),
        "userId": str(target_user_id),
        "previousRole": previous_role,
        "groupRole": new_role,
    }


def transfer_leadership(
    pool: ConnectionPool,
    group_id: UUID,
    actor_id: UUID,
    new_leader_id: UUID,
) -> dict[str, str]:
    """[FR-MEMBER-02] Trưởng nhóm chủ động chuyển giao quyền Trưởng nhóm cho thành viên khác."""
    with pool.connection() as connection:
        with connection.transaction():
            _, group_name, _, _, _ = _lock_accessible_group(connection, group_id)
            actor_membership_id, _ = _require_leader(connection, group_id, actor_id)

            if new_leader_id == actor_id:
                raise AppError(
                    400,
                    "CANNOT_TRANSFER_TO_SELF",
                    "Không thể chuyển quyền Trưởng nhóm cho chính mình.",
                )

            target_row = connection.execute(
                """
                SELECT gm.membership_id, gm.group_role::text, u.status::text
                FROM group_memberships gm
                JOIN users u ON u.user_id = gm.user_id
                WHERE gm.group_id = %s
                  AND gm.user_id = %s
                  AND gm.is_active = TRUE
                FOR UPDATE OF gm
                """,
                (group_id, new_leader_id),
            ).fetchone()
            if target_row is None:
                raise AppError(
                    404,
                    "MEMBER_NOT_FOUND",
                    "Không tìm thấy thành viên đang hoạt động trong nhóm.",
                )
            if target_row[2] != "Active":
                raise AppError(
                    409,
                    "MEMBER_ACCOUNT_INACTIVE",
                    "Tài khoản của thành viên được chọn hiện không hoạt động.",
                )

            target_membership_id = target_row[0]
            connection.execute(
                """
                UPDATE group_memberships
                SET group_role = 'Member'::member_group_role
                WHERE membership_id = %s
                """,
                (actor_membership_id,),
            )
            connection.execute(
                """
                UPDATE group_memberships
                SET group_role = 'Leader'::member_group_role
                WHERE membership_id = %s
                """,
                (target_membership_id,),
            )
            _insert_audit_log(
                connection,
                actor_id,
                "TRANSFER_LEADERSHIP",
                group_id,
                metadata={
                    "previous_leader_id": str(actor_id),
                    "new_leader_id": str(new_leader_id),
                },
            )
            _insert_notification(
                connection,
                new_leader_id,
                "Bạn đã trở thành Trưởng nhóm",
                f'Quyền Trưởng nhóm của phòng "{group_name}" đã được chuyển giao cho bạn.',
                f"/study-groups/{group_id}",
            )

    return {
        "groupId": str(group_id),
        "previousLeaderId": str(actor_id),
        "newLeaderId": str(new_leader_id),
        "previousLeaderNewRole": "Member",
    }


def leave_group(
    pool: ConnectionPool,
    group_id: UUID,
    actor_id: UUID,
    successor_id: UUID | None = None,
) -> dict[str, Any]:
    """[FR-MEMBER-03..05, BR-10, OPEN-05, AC-07] Rời phòng, kế nhiệm tự động & thu hồi quyền tức thì."""
    with pool.connection() as connection:
        with connection.transaction():
            _, group_name, group_status, max_members, _ = _lock_accessible_group(
                connection,
                group_id,
            )
            caller_membership_id, caller_role = _require_active_membership(
                connection,
                group_id,
                actor_id,
                lock=True,
            )

            if caller_role == "Leader" and successor_id is not None:
                if successor_id == actor_id:
                    raise AppError(
                        400,
                        "INVALID_SUCCESSOR",
                        "Không thể chỉ định chính mình làm người kế nhiệm.",
                    )
                valid_successor = connection.execute(
                    """
                    SELECT u.status::text
                    FROM group_memberships gm
                    JOIN users u ON u.user_id = gm.user_id
                    WHERE gm.group_id = %s
                      AND gm.user_id = %s
                      AND gm.is_active = TRUE
                    """,
                    (group_id, successor_id),
                ).fetchone()
                if valid_successor is None:
                    raise AppError(
                        400,
                        "INVALID_SUCCESSOR",
                        "Người được chỉ định kế nhiệm không phải thành viên đang hoạt động của nhóm.",
                    )
                if valid_successor[0] != "Active":
                    raise AppError(
                        400,
                        "INVALID_SUCCESSOR",
                        "Tài khoản của người được chỉ định kế nhiệm hiện không hoạt động.",
                    )

            connection.execute(
                """
                UPDATE group_memberships
                SET is_active = FALSE,
                    group_role = 'Member'::member_group_role,
                    left_at = NOW()
                WHERE membership_id = %s
                """,
                (caller_membership_id,),
            )

            # [OPEN-05] Thu hồi ngay các yêu cầu tải tệp đang chờ hoặc đã duyệt trong phòng này
            connection.execute(
                """
                UPDATE file_download_requests
                SET status = 'Revoked'::download_request_status, updated_at = NOW()
                WHERE requester_id = %s
                  AND status IN (
                      'Pending'::download_request_status,
                      'Approved'::download_request_status
                  )
                  AND file_id IN (
                      SELECT file_id
                      FROM group_files
                      WHERE group_id = %s
                  )
                """,
                (actor_id, group_id),
            )

            new_leader_id: UUID | None = None
            succession_reason: str | None = None
            new_group_status = group_status
            waitlist_offered_user_id: UUID | None = None

            if caller_role == "Leader":
                remaining_members = connection.execute(
                    """
                    SELECT
                        gm.membership_id,
                        gm.user_id,
                        gm.group_role::text,
                        gm.joined_at,
                        u.status::text
                    FROM group_memberships gm
                    JOIN users u ON u.user_id = gm.user_id
                    WHERE gm.group_id = %s
                      AND gm.is_active = TRUE
                      AND gm.user_id <> %s
                    ORDER BY gm.joined_at ASC, gm.membership_id ASC
                    FOR UPDATE OF gm
                    """,
                    (group_id, actor_id),
                ).fetchall()

                if not remaining_members:
                    connection.execute(
                        """
                        UPDATE study_groups
                        SET status = 'Archived'::group_status,
                            archived_at = NOW(),
                            updated_at = NOW()
                        WHERE group_id = %s
                        """,
                        (group_id,),
                    )
                    _insert_audit_log(
                        connection,
                        actor_id,
                        "GROUP_AUTO_ARCHIVED_EMPTY",
                        group_id,
                        metadata={"previous_leader_id": str(actor_id)},
                    )
                    new_group_status = "Archived"
                    succession_reason = "group_archived_empty"
                else:
                    chosen, succession_reason = _select_successor(
                        remaining_members,
                        successor_id,
                    )
                    chosen_membership_id = chosen[0]
                    new_leader_id = chosen[1]
                    connection.execute(
                        """
                        UPDATE group_memberships
                        SET group_role = 'Leader'::member_group_role
                        WHERE membership_id = %s
                        """,
                        (chosen_membership_id,),
                    )
                    _insert_audit_log(
                        connection,
                        actor_id,
                        "LEADER_LEFT_SUCCESSION",
                        group_id,
                        metadata={
                            "previous_leader_id": str(actor_id),
                            "new_leader_id": str(new_leader_id),
                            "succession_reason": succession_reason,
                        },
                    )
                    _insert_notification(
                        connection,
                        new_leader_id,
                        "Bạn đã kế nhiệm chức Trưởng nhóm",
                        (
                            f'Trưởng nhóm trước đã rời phòng "{group_name}". '
                            "Bạn trở thành Trưởng nhóm mới theo quy tắc kế nhiệm."
                        ),
                        f"/study-groups/{group_id}",
                    )
            else:
                _insert_audit_log(
                    connection,
                    actor_id,
                    "MEMBER_LEFT_GROUP",
                    group_id,
                    metadata={"previous_role": caller_role},
                )

            if new_group_status != "Archived":
                new_group_status, waitlist_offered_user_id = _process_waitlist_on_leave(
                    connection,
                    group_id,
                    group_name,
                    new_group_status,
                    max_members,
                )

    return {
        "groupId": str(group_id),
        "leftUserId": str(actor_id),
        "previousRole": caller_role,
        "newLeaderId": str(new_leader_id) if new_leader_id else None,
        "successionReason": succession_reason,
        "groupStatus": new_group_status,
        "waitlistOfferedUserId": (
            str(waitlist_offered_user_id) if waitlist_offered_user_id else None
        ),
    }
