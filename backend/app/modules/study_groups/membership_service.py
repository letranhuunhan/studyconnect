from datetime import datetime, timezone
from typing import Any
from uuid import UUID

import bcrypt
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from app.exceptions import AppError
from app.modules.study_groups.schemas import JoinStudyGroupRequest
from app.modules.study_groups.service import _get_int_config


def _log_event(
    connection: Any,
    actor_id: UUID,
    group_id: UUID,
    action: str,
    metadata: dict[str, Any],
) -> None:
    connection.execute(
        """
        INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, metadata)
        VALUES (%s, %s, 'study_group', %s, %s)
        """,
        (actor_id, action, group_id, Jsonb(metadata)),
    )


def _send_notification(
    connection: Any,
    user_id: Any,
    group_id: UUID,
    title: str,
    body: str,
) -> None:
    connection.execute(
        """
        INSERT INTO notifications (user_id, title, body, link_url)
        VALUES (%s, %s, %s, %s)
        """,
        (user_id, title, body, f"/rooms/{group_id}"),
    )


def _notify_group_managers(
    connection: Any,
    group_id: UUID,
    title: str,
    body: str,
) -> None:
    # [P1-5, BR-17] Thông báo cho Trưởng nhóm & Phó nhóm đang hoạt động
    managers = connection.execute(
        """
        SELECT user_id FROM group_memberships
        WHERE group_id = %s AND is_active = TRUE AND group_role IN ('Leader', 'ViceLeader')
        """,
        (group_id,),
    ).fetchall()
    for (manager_id,) in managers:
        _send_notification(connection, manager_id, group_id, title, body)


def _lock_joinable_group(connection: Any, group_id: UUID) -> tuple[Any, ...]:
    group = connection.execute(
        """
        SELECT status::text, privacy::text, invite_code_hash,
               max_members, waitlist_limit, require_approval, expires_at, name
        FROM study_groups
        WHERE group_id = %s
        FOR UPDATE
        """,
        (group_id,),
    ).fetchone()
    if group is None or group[0] in ("Pending Approval", "Rejected"):
        raise AppError(404, "GROUP_NOT_FOUND", "Không tìm thấy phòng học.")
    if group[0] not in ("Active", "Full"):
        raise AppError(409, "GROUP_NOT_JOINABLE", "Phòng học hiện không nhận thành viên mới.")
    # [P1-4, FR-GROUP-11] Chặn phòng đã hết thời hạn hoạt động
    expires_at = group[6]
    if expires_at is not None and expires_at <= datetime.now(timezone.utc):
        raise AppError(409, "GROUP_EXPIRED", "Phòng học đã hết thời hạn hoạt động.")
    return group


def _lock_active_user(connection: Any, user_id: UUID) -> str:
    user_row = connection.execute(
        "SELECT status::text, full_name FROM users WHERE user_id = %s FOR UPDATE",
        (user_id,),
    ).fetchone()
    if user_row is None:
        raise AppError(404, "USER_NOT_FOUND", "Không tìm thấy tài khoản người dùng.")
    if user_row[0] != "Active":
        raise AppError(403, "ACCOUNT_NOT_ACTIVE", "Tài khoản chưa kích hoạt hoặc đang bị khóa.")
    return str(user_row[1])


def _ensure_join_quota(connection: Any, user_id: UUID) -> None:
    # [BR-03, AC-03] Chặn nhóm thứ 11 (tính cả Pending Approval/Active/Full/Locked)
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
        raise AppError(409, "MAX_GROUPS_REACHED", f"Bạn đã đạt giới hạn tối đa {max_groups} nhóm.")


def _ensure_no_open_request(connection: Any, group_id: UUID, user_id: UUID) -> None:
    # [P1-3] Loại trừ các suất Waitlist 24h đã hết hạn dù cron T-19 chưa chạy
    open_req = connection.execute(
        """
        SELECT status::text FROM join_requests
        WHERE group_id = %s
          AND user_id = %s
          AND (
              status = 'Pending'
              OR (status = 'Waitlisted' AND (offer_expires_at IS NULL OR offer_expires_at > NOW()))
          )
        LIMIT 1
        """,
        (group_id, user_id),
    ).fetchone()
    if open_req is None:
        return
    if open_req[0] == "Pending":
        raise AppError(409, "JOIN_REQUEST_EXISTS", "Bạn đã gửi yêu cầu tham gia phòng này rồi.")
    raise AppError(409, "JOIN_REQUEST_EXISTS", "Bạn đang nằm trong danh sách chờ của phòng này.")


def _precheck_invite_code_outside_lock(
    pool: ConnectionPool,
    group_id: UUID,
    invite_code: str | None,
) -> str | None:
    # [P2-2] Chạy bcrypt.checkpw (~250ms) ngoài transaction để tránh giữ row lock lâu
    with pool.connection() as connection:
        row = connection.execute(
            "SELECT status::text, privacy::text, invite_code_hash, expires_at FROM study_groups WHERE group_id = %s",
            (group_id,),
        ).fetchone()
    if row is None or row[0] in ("Pending Approval", "Rejected"):
        raise AppError(404, "GROUP_NOT_FOUND", "Không tìm thấy phòng học.")
    if row[0] not in ("Active", "Full"):
        raise AppError(409, "GROUP_NOT_JOINABLE", "Phòng học hiện không nhận thành viên mới.")
    if row[3] is not None and row[3] <= datetime.now(timezone.utc):
        raise AppError(409, "GROUP_EXPIRED", "Phòng học đã hết thời hạn hoạt động.")
    if row[1] == "Private":
        ok = bool(invite_code and row[2] and bcrypt.checkpw(invite_code.encode("utf-8"), row[2].encode("utf-8")))
        if not ok:
            raise AppError(403, "INVALID_INVITE_CODE", "Mật khẩu không đúng.")
    return row[2]


def _verify_invite_code_if_changed(
    privacy: str,
    invite_code: str | None,
    current_hash: str | None,
    prechecked_hash: str | None,
) -> None:
    if privacy != "Private" or current_hash == prechecked_hash:
        return
    ok = bool(invite_code and current_hash and bcrypt.checkpw(invite_code.encode("utf-8"), current_hash.encode("utf-8")))
    if not ok:
        raise AppError(403, "INVALID_INVITE_CODE", "Mật khẩu không đúng.")


def _count_occupied_slots(connection: Any, group_id: UUID) -> tuple[int, int]:
    # [P1-2, OPEN-02] Sức chứa bị chiếm = thành viên active + suất giữ chỗ 24h còn hạn
    current_members = connection.execute(
        "SELECT COUNT(*) FROM group_memberships WHERE group_id = %s AND is_active = TRUE",
        (group_id,),
    ).fetchone()[0]
    active_offers = connection.execute(
        """
        SELECT COUNT(*)
        FROM join_requests
        WHERE group_id = %s
          AND status = 'Waitlisted'
          AND slot_offered_at IS NOT NULL
          AND offer_expires_at > NOW()
        """,
        (group_id,),
    ).fetchone()[0]
    return int(current_members), int(active_offers)


def _activate_membership(connection: Any, group_id: UUID, user_id: UUID) -> None:
    connection.execute(
        """
        INSERT INTO group_memberships (group_id, user_id, group_role, is_active)
        VALUES (%s, %s, 'Member', TRUE)
        ON CONFLICT (group_id, user_id) DO UPDATE
        SET is_active = TRUE, group_role = 'Member', joined_at = NOW(), left_at = NULL
        """,
        (group_id, user_id),
    )


def _add_to_waitlist(
    connection: Any,
    user_id: UUID,
    group_id: UUID,
    group_status: str,
    waitlist_limit: int,
) -> dict[str, Any]:
    if group_status != "Full":
        connection.execute(
            "UPDATE study_groups SET status = 'Full', updated_at = NOW() WHERE group_id = %s",
            (group_id,),
        )
    # [P1-3] Loại bỏ offer quá hạn khỏi waitlist_count; MAX(waitlist_position) chỉ tính hàng chưa mời
    waitlist_count, last_pos = connection.execute(
        """
        SELECT
            COUNT(*) FILTER (WHERE offer_expires_at IS NULL OR offer_expires_at > NOW()),
            COALESCE(MAX(waitlist_position) FILTER (WHERE slot_offered_at IS NULL), 0)
        FROM join_requests
        WHERE group_id = %s AND status = 'Waitlisted'
        """,
        (group_id,),
    ).fetchone()
    if waitlist_count >= waitlist_limit:
        raise AppError(409, "WAITLIST_FULL", f"Phòng đã đầy và danh sách chờ đã đủ {waitlist_limit} người.")

    position = int(last_pos) + 1
    request_id = connection.execute(
        """
        INSERT INTO join_requests (group_id, user_id, status, waitlist_position)
        VALUES (%s, %s, 'Waitlisted', %s)
        RETURNING request_id
        """,
        (group_id, user_id, position),
    ).fetchone()[0]
    _log_event(connection, user_id, group_id, "GROUP_WAITLISTED", {"waitlistPosition": position})
    return {
        "result": "Waitlisted",
        "joinOutcome": "WAITLISTED",
        "groupId": str(group_id),
        "requestId": str(request_id),
        "status": "Waitlisted",
        "waitlistPosition": position,
        "waitlistLimit": waitlist_limit,
        "groupStatus": "Full",
    }


def _submit_pending_request(
    connection: Any,
    user_id: UUID,
    group_id: UUID,
    group_info: tuple[Any, ...],
    applicant_name: str,
) -> dict[str, Any]:
    request_id = connection.execute(
        """
        INSERT INTO join_requests (group_id, user_id, status)
        VALUES (%s, %s, 'Pending')
        RETURNING request_id
        """,
        (group_id, user_id),
    ).fetchone()[0]
    _notify_group_managers(
        connection,
        group_id,
        "Yêu cầu tham gia phòng mới",
        f"{applicant_name} đã gửi yêu cầu tham gia phòng '{group_info[7]}'.",
    )
    _log_event(connection, user_id, group_id, "GROUP_JOIN_REQUESTED", {})
    return {
        "result": "Pending",
        "joinOutcome": "PENDING_APPROVAL",
        "groupId": str(group_id),
        "requestId": str(request_id),
        "status": "Pending",
        "waitlistPosition": None,
        "groupStatus": group_info[0],
    }


def _join_directly(
    connection: Any,
    user_id: UUID,
    group_id: UUID,
    occupied_before: int,
    max_members: int,
) -> dict[str, Any]:
    _activate_membership(connection, group_id, user_id)
    # [P2-3] Lưu bản ghi join_requests Approved để đồng bộ lịch sử với nhánh duyệt tay
    request_id = connection.execute(
        """
        INSERT INTO join_requests (group_id, user_id, status)
        VALUES (%s, %s, 'Approved')
        RETURNING request_id
        """,
        (group_id, user_id),
    ).fetchone()[0]

    new_status = "Full" if occupied_before + 1 >= max_members else "Active"
    # [P1-4, OPEN-11] Reset inactivity_warned_at = NULL khi có thành viên mới vào phòng
    connection.execute(
        """
        UPDATE study_groups
        SET status = %s, last_activity_at = NOW(), inactivity_warned_at = NULL, updated_at = NOW()
        WHERE group_id = %s
        """,
        (new_status, group_id),
    )
    _log_event(connection, user_id, group_id, "GROUP_JOINED", {"groupStatus": new_status})
    return {
        "result": "Joined",
        "joinOutcome": "JOINED_IMMEDIATELY",
        "groupId": str(group_id),
        "requestId": str(request_id),
        "waitlistPosition": None,
        "groupStatus": new_status,
    }


def _execute_join_flow(
    pool: ConnectionPool,
    user_id: UUID,
    group_id: UUID,
    payload: JoinStudyGroupRequest,
    allow_waitlist_fallback: bool,
) -> dict[str, Any]:
    prechecked_hash = _precheck_invite_code_outside_lock(pool, group_id, payload.invite_code)
    with pool.connection() as connection:
        with connection.transaction():
            # [P2-2] Luôn khóa study_groups trước users để tránh deadlock
            group_info = _lock_joinable_group(connection, group_id)
            applicant_name = _lock_active_user(connection, user_id)

            member = connection.execute(
                "SELECT is_active FROM group_memberships WHERE group_id = %s AND user_id = %s",
                (group_id, user_id),
            ).fetchone()
            if member is not None and member[0]:
                raise AppError(409, "ALREADY_MEMBER", "Bạn đã là thành viên của phòng này.")

            _ensure_no_open_request(connection, group_id, user_id)
            _verify_invite_code_if_changed(group_info[1], payload.invite_code, group_info[2], prechecked_hash)
            _ensure_join_quota(connection, user_id)

            current_members, active_offers = _count_occupied_slots(connection, group_id)
            occupied = current_members + active_offers
            group_status, max_members, waitlist_limit, require_approval = (
                group_info[0],
                group_info[3],
                group_info[4],
                group_info[5],
            )
            if group_status == "Full" or occupied >= max_members:
                if not allow_waitlist_fallback:
                    raise AppError(409, "GROUP_FULL_USE_WAITLIST", "Phòng đã đầy. Vui lòng đăng ký danh sách chờ.")
                return _add_to_waitlist(connection, user_id, group_id, group_status, waitlist_limit)
            if require_approval:
                return _submit_pending_request(connection, user_id, group_id, group_info, applicant_name)
            return _join_directly(connection, user_id, group_id, occupied, max_members)


def join_study_group(
    pool: ConnectionPool,
    user_id: UUID,
    group_id: UUID,
    payload: JoinStudyGroupRequest,
) -> dict[str, Any]:
    return _execute_join_flow(pool, user_id, group_id, payload, allow_waitlist_fallback=True)


def create_join_request(
    pool: ConnectionPool,
    user_id: UUID,
    group_id: UUID,
    payload: JoinStudyGroupRequest,
) -> dict[str, Any]:
    return _execute_join_flow(pool, user_id, group_id, payload, allow_waitlist_fallback=False)


def join_waitlist(
    pool: ConnectionPool,
    user_id: UUID,
    group_id: UUID,
    payload: JoinStudyGroupRequest,
) -> dict[str, Any]:
    prechecked_hash = _precheck_invite_code_outside_lock(pool, group_id, payload.invite_code)
    with pool.connection() as connection:
        with connection.transaction():
            group_info = _lock_joinable_group(connection, group_id)
            _lock_active_user(connection, user_id)

            member = connection.execute(
                "SELECT is_active FROM group_memberships WHERE group_id = %s AND user_id = %s",
                (group_id, user_id),
            ).fetchone()
            if member is not None and member[0]:
                raise AppError(409, "ALREADY_MEMBER", "Bạn đã là thành viên của phòng này.")

            _ensure_no_open_request(connection, group_id, user_id)
            _verify_invite_code_if_changed(group_info[1], payload.invite_code, group_info[2], prechecked_hash)
            _ensure_join_quota(connection, user_id)

            current_members, active_offers = _count_occupied_slots(connection, group_id)
            if group_info[0] != "Full" and (current_members + active_offers) < group_info[3]:
                raise AppError(409, "GROUP_NOT_FULL", "Phòng vẫn còn chỗ trống, hãy gửi yêu cầu tham gia trực tiếp.")
            return _add_to_waitlist(connection, user_id, group_id, group_info[0], group_info[4])


def _ensure_group_manager(connection: Any, group_id: UUID, actor_id: UUID) -> None:
    row = connection.execute(
        "SELECT group_role::text, is_active FROM group_memberships WHERE group_id = %s AND user_id = %s",
        (group_id, actor_id),
    ).fetchone()
    if row is None or not row[1]:
        raise AppError(403, "NOT_GROUP_MEMBER", "Bạn không phải thành viên đang hoạt động của nhóm.")
    if row[0] not in ("Leader", "ViceLeader"):
        raise AppError(403, "GROUP_ROLE_FORBIDDEN", "Chỉ Trưởng nhóm hoặc Phó nhóm mới có quyền duyệt yêu cầu.")


def list_join_requests(pool: ConnectionPool, actor_id: UUID, group_id: UUID) -> list[dict[str, Any]]:
    # [P1-1, AC-06] Chỉ Leader / ViceLeader xem danh sách yêu cầu Pending
    with pool.connection() as connection:
        group = connection.execute(
            "SELECT status::text FROM study_groups WHERE group_id = %s",
            (group_id,),
        ).fetchone()
        if group is None or group[0] in ("Pending Approval", "Rejected"):
            raise AppError(404, "GROUP_NOT_FOUND", "Không tìm thấy phòng học.")
        _ensure_group_manager(connection, group_id, actor_id)
        rows = connection.execute(
            """
            SELECT jr.request_id, jr.user_id, u.full_name, u.email, jr.status::text, jr.created_at
            FROM join_requests jr
            JOIN users u ON u.user_id = jr.user_id
            WHERE jr.group_id = %s AND jr.status = 'Pending'
            ORDER BY jr.created_at ASC
            """,
            (group_id,),
        ).fetchall()
    return [
        {
            "requestId": str(r[0]),
            "userId": str(r[1]),
            "fullName": r[2],
            "email": r[3],
            "status": r[4],
            "createdAt": r[5].isoformat(),
        }
        for r in rows
    ]


def approve_join_request(
    pool: ConnectionPool,
    actor_id: UUID,
    group_id: UUID,
    request_id: UUID,
) -> dict[str, Any]:
    with pool.connection() as connection:
        with connection.transaction():
            group_info = _lock_joinable_group(connection, group_id)
            _ensure_group_manager(connection, group_id, actor_id)
            req = connection.execute(
                "SELECT user_id, status::text FROM join_requests WHERE request_id = %s AND group_id = %s FOR UPDATE",
                (request_id, group_id),
            ).fetchone()
            if req is None:
                raise AppError(404, "JOIN_REQUEST_NOT_FOUND", "Không tìm thấy yêu cầu tham gia.")
            if req[1] != "Pending":
                raise AppError(409, "JOIN_REQUEST_NOT_PENDING", "Yêu cầu tham gia này đã được xử lý trước đó.")

            applicant_id = req[0]
            _lock_active_user(connection, applicant_id)
            _ensure_join_quota(connection, applicant_id)

            current_members, active_offers = _count_occupied_slots(connection, group_id)
            occupied = current_members + active_offers
            if occupied >= group_info[3]:
                raise AppError(409, "GROUP_FULL", "Phòng đã đủ sĩ số (tính cả suất giữ chỗ Waitlist).")

            _activate_membership(connection, group_id, applicant_id)
            connection.execute(
                """
                UPDATE join_requests
                SET status = 'Approved', reviewed_by = %s, updated_at = NOW()
                WHERE request_id = %s
                """,
                (actor_id, request_id),
            )
            new_status = "Full" if occupied + 1 >= group_info[3] else "Active"
            connection.execute(
                """
                UPDATE study_groups
                SET status = %s, last_activity_at = NOW(), inactivity_warned_at = NULL, updated_at = NOW()
                WHERE group_id = %s
                """,
                (new_status, group_id),
            )
            _send_notification(
                connection,
                applicant_id,
                group_id,
                "Yêu cầu tham gia đã được duyệt",
                f"Bạn đã được chấp thuận tham gia phòng '{group_info[7]}'.",
            )
            _log_event(connection, actor_id, group_id, "APPROVE_JOIN_REQUEST", {"requestId": str(request_id)})

    return {"requestId": str(request_id), "status": "Approved", "groupStatus": new_status}


def reject_join_request(
    pool: ConnectionPool,
    actor_id: UUID,
    group_id: UUID,
    request_id: UUID,
    reason: str | None = None,
) -> dict[str, Any]:
    with pool.connection() as connection:
        with connection.transaction():
            group_info = _lock_joinable_group(connection, group_id)
            _ensure_group_manager(connection, group_id, actor_id)
            req = connection.execute(
                "SELECT user_id, status::text FROM join_requests WHERE request_id = %s AND group_id = %s FOR UPDATE",
                (request_id, group_id),
            ).fetchone()
            if req is None:
                raise AppError(404, "JOIN_REQUEST_NOT_FOUND", "Không tìm thấy yêu cầu tham gia.")
            if req[1] != "Pending":
                raise AppError(409, "JOIN_REQUEST_NOT_PENDING", "Yêu cầu tham gia này đã được xử lý trước đó.")

            connection.execute(
                """
                UPDATE join_requests
                SET status = 'Rejected', reviewed_by = %s, updated_at = NOW()
                WHERE request_id = %s
                """,
                (actor_id, request_id),
            )
            note = f" Lý do: {reason}" if reason else ""
            _send_notification(
                connection,
                req[0],
                group_id,
                "Yêu cầu tham gia bị từ chối",
                f"Yêu cầu tham gia phòng '{group_info[7]}' chưa được chấp thuận.{note}",
            )
            _log_event(connection, actor_id, group_id, "REJECT_JOIN_REQUEST", {"requestId": str(request_id)})
    return {"requestId": str(request_id), "status": "Rejected"}


def offer_next_waitlist_slot(connection: Any, group_id: UUID) -> bool:
    """Mời người đầu hàng đợi Waitlist giữ chỗ 24h; dùng chung cho Decline / Hủy / T-17 / T-19."""
    hold_hours = _get_int_config(connection, "waitlist_hold_hours", 24)
    group_row = connection.execute(
        "SELECT name, max_members FROM study_groups WHERE group_id = %s",
        (group_id,),
    ).fetchone()
    if group_row is None:
        return False

    next_waiter = connection.execute(
        """
        SELECT request_id, user_id
        FROM join_requests
        WHERE group_id = %s AND status = 'Waitlisted' AND slot_offered_at IS NULL
        ORDER BY waitlist_position ASC, created_at ASC
        LIMIT 1
        FOR UPDATE
        """,
        (group_id,),
    ).fetchone()
    if next_waiter is not None:
        connection.execute(
            """
            UPDATE join_requests
            SET slot_offered_at = NOW(),
                offer_expires_at = NOW() + make_interval(hours => %s),
                updated_at = NOW()
            WHERE request_id = %s
            """,
            (hold_hours, next_waiter[0]),
        )
        _send_notification(
            connection,
            next_waiter[1],
            group_id,
            "Đã có chỗ trống trong phòng học",
            f"Phòng '{group_row[0]}' có chỗ trống. Vui lòng xác nhận trong {hold_hours} giờ.",
        )
        return True

    current_members, active_offers = _count_occupied_slots(connection, group_id)
    if (current_members + active_offers) < group_row[1]:
        connection.execute(
            "UPDATE study_groups SET status = 'Active', updated_at = NOW() WHERE group_id = %s",
            (group_id,),
        )
    return False


def cancel_my_join_request(pool: ConnectionPool, user_id: UUID, group_id: UUID) -> dict[str, Any]:
    with pool.connection() as connection:
        with connection.transaction():
            _lock_joinable_group(connection, group_id)
            req = connection.execute(
                """
                SELECT request_id, status::text, waitlist_position, slot_offered_at
                FROM join_requests
                WHERE group_id = %s
                  AND user_id = %s
                  AND (
                      status = 'Pending'
                      OR (status = 'Waitlisted' AND (offer_expires_at IS NULL OR offer_expires_at > NOW()))
                  )
                ORDER BY created_at DESC
                LIMIT 1
                FOR UPDATE
                """,
                (group_id, user_id),
            ).fetchone()
            if req is None:
                raise AppError(404, "JOIN_REQUEST_NOT_FOUND", "Bạn không có yêu cầu tham gia hoặc đăng ký chờ nào.")

            connection.execute(
                "UPDATE join_requests SET status = 'Cancelled', updated_at = NOW() WHERE request_id = %s",
                (req[0],),
            )
            if req[1] == "Waitlisted" and req[3] is None and req[2] is not None:
                connection.execute(
                    """
                    UPDATE join_requests
                    SET waitlist_position = waitlist_position - 1, updated_at = NOW()
                    WHERE group_id = %s AND status = 'Waitlisted' AND slot_offered_at IS NULL AND waitlist_position > %s
                    """,
                    (group_id, req[2]),
                )
            elif req[1] == "Waitlisted" and req[3] is not None:
                offer_next_waitlist_slot(connection, group_id)
    return {"requestId": str(req[0]), "status": "Cancelled"}


def get_waitlist(pool: ConnectionPool, user_id: UUID, group_id: UUID) -> list[dict[str, Any]]:
    with pool.connection() as connection:
        is_member = connection.execute(
            "SELECT 1 FROM group_memberships WHERE group_id = %s AND user_id = %s AND is_active = TRUE",
            (group_id, user_id),
        ).fetchone()
        is_waiter = connection.execute(
            """
            SELECT 1 FROM join_requests
            WHERE group_id = %s AND user_id = %s AND status = 'Waitlisted'
              AND (offer_expires_at IS NULL OR offer_expires_at > NOW())
            """,
            (group_id, user_id),
        ).fetchone()
        if is_member is None and is_waiter is None:
            raise AppError(403, "FORBIDDEN", "Chỉ thành viên hoặc người đang trong danh sách chờ mới được xem.")
        rows = connection.execute(
            """
            SELECT jr.request_id, jr.user_id, u.full_name, jr.waitlist_position, jr.slot_offered_at, jr.offer_expires_at
            FROM join_requests jr
            JOIN users u ON u.user_id = jr.user_id
            WHERE jr.group_id = %s
              AND jr.status = 'Waitlisted'
              AND (jr.offer_expires_at IS NULL OR jr.offer_expires_at > NOW())
            ORDER BY jr.waitlist_position ASC NULLS LAST, jr.created_at ASC
            """,
            (group_id,),
        ).fetchall()
    return [
        {
            "requestId": str(r[0]),
            "userId": str(r[1]),
            "fullName": r[2],
            "waitlistPosition": r[3],
            "isInvited": r[4] is not None,
            "offerExpiresAt": r[5].isoformat() if r[5] else None,
        }
        for r in rows
    ]


def accept_waitlist_offer(pool: ConnectionPool, user_id: UUID, group_id: UUID) -> dict[str, Any]:
    with pool.connection() as connection:
        with connection.transaction():
            group_info = _lock_joinable_group(connection, group_id)
            _lock_active_user(connection, user_id)
            req = connection.execute(
                """
                SELECT request_id, waitlist_position, slot_offered_at, offer_expires_at
                FROM join_requests
                WHERE group_id = %s AND user_id = %s AND status = 'Waitlisted'
                ORDER BY created_at DESC
                LIMIT 1
                FOR UPDATE
                """,
                (group_id, user_id),
            ).fetchone()
            if req is None or req[2] is None:
                raise AppError(403, "NO_ACTIVE_WAITLIST_OFFER", "Bạn hiện không có suất giữ chỗ Waitlist nào.")
            if req[3] is None or req[3] <= datetime.now(timezone.utc):
                raise AppError(400, "WAITLIST_OFFER_EXPIRED", "Thời hạn giữ chỗ 24 giờ đã hết hạn.")

            _ensure_join_quota(connection, user_id)
            current_members, active_offers = _count_occupied_slots(connection, group_id)
            _activate_membership(connection, group_id, user_id)
            connection.execute(
                "UPDATE join_requests SET status = 'Approved', updated_at = NOW() WHERE request_id = %s",
                (req[0],),
            )
            if req[1] is not None:
                connection.execute(
                    """
                    UPDATE join_requests
                    SET waitlist_position = waitlist_position - 1, updated_at = NOW()
                    WHERE group_id = %s AND status = 'Waitlisted' AND slot_offered_at IS NULL AND waitlist_position > %s
                    """,
                    (group_id, req[1]),
                )
            new_status = "Full" if (current_members + active_offers) >= group_info[3] else "Active"
            connection.execute(
                """
                UPDATE study_groups
                SET status = %s, last_activity_at = NOW(), inactivity_warned_at = NULL, updated_at = NOW()
                WHERE group_id = %s
                """,
                (new_status, group_id),
            )
            _log_event(connection, user_id, group_id, "WAITLIST_OFFER_ACCEPTED", {"requestId": str(req[0])})
    return {"requestId": str(req[0]), "groupId": str(group_id), "groupStatus": new_status}


def decline_waitlist_offer(pool: ConnectionPool, user_id: UUID, group_id: UUID) -> dict[str, Any]:
    with pool.connection() as connection:
        with connection.transaction():
            _lock_joinable_group(connection, group_id)
            req = connection.execute(
                """
                SELECT request_id, offer_expires_at
                FROM join_requests
                WHERE group_id = %s AND user_id = %s AND status = 'Waitlisted' AND slot_offered_at IS NOT NULL
                ORDER BY created_at DESC
                LIMIT 1
                FOR UPDATE
                """,
                (group_id, user_id),
            ).fetchone()
            if req is None:
                raise AppError(403, "NO_ACTIVE_WAITLIST_OFFER", "Bạn hiện không có suất giữ chỗ Waitlist nào.")
            if req[1] is None or req[1] <= datetime.now(timezone.utc):
                raise AppError(400, "WAITLIST_OFFER_EXPIRED", "Thời hạn giữ chỗ 24 giờ đã hết hạn.")

            connection.execute(
                "UPDATE join_requests SET status = 'Cancelled', updated_at = NOW() WHERE request_id = %s",
                (req[0],),
            )
            invited_next = offer_next_waitlist_slot(connection, group_id)
            _log_event(connection, user_id, group_id, "WAITLIST_OFFER_DECLINED", {"invitedNext": invited_next})
    return {"requestId": str(req[0]), "status": "Cancelled", "invitedNext": invited_next}