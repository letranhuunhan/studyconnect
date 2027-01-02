from typing import Any
from uuid import UUID

from psycopg_pool import ConnectionPool

from app.exceptions import AppError
from app.modules.group_members import repository
from app.modules.group_members.schemas import (
    AuditLogInput,
    GroupSummary,
    LeaveGroupInput,
    LockedGroup,
    NotificationInput,
    RemoveMemberInput,
    SuccessionContext,
    TransferLeadershipInput,
    UpdateMemberRoleInput,
    WaitlistCheckInput,
)

_ACCESSIBLE_GROUP_STATUSES = ("Active", "Full")
_SYSTEM_ADMIN_ROLES = ("SchoolAdmin",)


def _group_link_url(group_id: UUID) -> str:
    """Đường dẫn thông báo khớp route frontend /rooms/{group_id}."""
    return f"/rooms/{group_id}"


def _lock_accessible_group(connection: Any, group_id: UUID) -> LockedGroup:
    group = repository.lock_group_for_update(connection, group_id)
    if group is None:
        raise AppError(404, "GROUP_NOT_FOUND", "Không tìm thấy phòng học.")
    if group.status not in _ACCESSIBLE_GROUP_STATUSES:
        raise AppError(
            403,
            "GROUP_NOT_ACCESSIBLE",
            "Phòng học hiện không khả dụng để thực hiện thao tác.",
        )
    return group


def _require_active_membership(
    connection: Any,
    group_id: UUID,
    user_id: UUID,
) -> tuple[UUID, str]:
    row = repository.lock_active_membership(connection, group_id, user_id)
    if row is None:
        raise AppError(
            403,
            "NOT_GROUP_MEMBER",
            "Bạn không phải thành viên đang hoạt động của nhóm.",
        )
    return row


def _require_leader(connection: Any, group_id: UUID, actor_id: UUID) -> tuple[UUID, str]:
    membership_id, role = _require_active_membership(connection, group_id, actor_id)
    if role != "Leader":
        raise AppError(
            403,
            "GROUP_ROLE_FORBIDDEN",
            "Chỉ Trưởng nhóm mới có quyền thực hiện thao tác này.",
        )
    return membership_id, role


def _authorize_member_list_viewer(
    connection: Any,
    group: GroupSummary,
    current_user: dict[str, Any],
) -> None:
    actor_id = UUID(str(current_user["id"]))
    system_role = str(current_user.get("role") or "Student")
    is_member = repository.is_active_member(connection, group.group_id, actor_id)

    if is_member and group.status in _ACCESSIBLE_GROUP_STATUSES:
        return
    if system_role in _SYSTEM_ADMIN_ROLES:
        return
    if system_role == "DepartmentAdmin":
        if repository.is_department_admin_in_scope(connection, actor_id, group.department_id):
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

    eligible_pool = [m for m in remaining_members if m[4] == "Active"] or remaining_members
    for member in eligible_pool:
        if member[2] == "ViceLeader":
            return member, "vice_leader"
    return eligible_pool[0], "longest_member"


def _validate_designated_successor(
    remaining_members: list[tuple[Any, ...]],
    leave_input: LeaveGroupInput,
) -> None:
    successor_id = leave_input.successor_id
    if successor_id is None:
        return
    if successor_id == leave_input.actor_id:
        raise AppError(
            400,
            "INVALID_SUCCESSOR",
            "Không thể chỉ định chính mình làm người kế nhiệm.",
        )
    matched = next((m for m in remaining_members if m[1] == successor_id), None)
    if matched is None:
        raise AppError(
            400,
            "INVALID_SUCCESSOR",
            "Người được chỉ định kế nhiệm không phải thành viên đang hoạt động của nhóm.",
        )
    if matched[4] != "Active":
        raise AppError(
            400,
            "INVALID_SUCCESSOR",
            "Tài khoản của người được chỉ định kế nhiệm hiện không hoạt động.",
        )


def _check_waitlist_ineligible_reason(
    connection: Any,
    check_input: WaitlistCheckInput,
) -> str | None:
    if check_input.account_status != "Active":
        return "Tài khoản của bạn hiện không ở trạng thái hoạt động."
    if repository.is_active_member(connection, check_input.group_id, check_input.user_id):
        return "Bạn đã là thành viên của phòng học này."
    if repository.has_active_waitlist_offer(
        connection,
        check_input.group_id,
        check_input.user_id,
    ):
        return "Bạn đang có một lời mời giữ chỗ còn hiệu lực tại phòng này."
    if (
        repository.count_user_active_groups(connection, check_input.user_id)
        >= check_input.max_active_groups
    ):
        return f"Bạn đã đạt giới hạn tối đa {check_input.max_active_groups} nhóm đang hoạt động."
    return None


def _notify_expired_waitlist_users(
    connection: Any,
    group: LockedGroup,
    hold_hours: int,
) -> None:
    expired_rows = repository.expire_overdue_waitlist_offers(connection, group.group_id)
    link_url = _group_link_url(group.group_id)
    for _, expired_user_id in expired_rows:
        repository.insert_notification(
            connection,
            NotificationInput(
                user_id=expired_user_id,
                title="Lời mời giữ chỗ đã hết hạn",
                body=(
                    f'Lời mời tham gia phòng học "{group.name}" '
                    f"đã hết hạn sau {hold_hours} giờ không phản hồi."
                ),
                link_url=link_url,
            ),
        )


def _try_promote_waitlist_candidate(
    connection: Any,
    group: LockedGroup,
    hold_hours: int,
) -> tuple[bool, UUID | None]:
    candidate = repository.pop_next_waitlist_candidate(connection, group.group_id)
    if candidate is None:
        return True, None

    request_id, user_id, account_status = candidate
    max_groups = repository.get_int_config(connection, "max_active_groups_per_student", 10)
    reason = _check_waitlist_ineligible_reason(
        connection,
        WaitlistCheckInput(
            group_id=group.group_id,
            user_id=user_id,
            account_status=account_status,
            max_active_groups=max_groups,
        ),
    )
    link_url = _group_link_url(group.group_id)
    if reason is not None:
        repository.cancel_waitlist_request(connection, request_id)
        repository.insert_notification(
            connection,
            NotificationInput(
                user_id=user_id,
                title="Yêu cầu chờ tham gia nhóm đã bị hủy",
                body=f'Không thể giữ chỗ tại phòng "{group.name}": {reason}',
                link_url=link_url,
            ),
        )
        return False, None

    repository.assign_waitlist_offer(connection, request_id, hold_hours)
    repository.insert_notification(
        connection,
        NotificationInput(
            user_id=user_id,
            title="Có chỗ trống trong phòng học bạn đang chờ",
            body=(
                f'Phòng "{group.name}" vừa có thành viên rời nhóm. '
                f"Bạn có {hold_hours} giờ để xác nhận tham gia."
            ),
            link_url=link_url,
        ),
    )
    return False, user_id


def _process_waitlist_on_leave(
    connection: Any,
    group: LockedGroup,
) -> tuple[str, UUID | None]:
    """[FR-MEMBER-05, OPEN-02] Dọn lời mời quá hạn, giữ chỗ 24h hoặc mở lại Active."""
    hold_hours = repository.get_int_config(connection, "waitlist_hold_hours", 24)
    _notify_expired_waitlist_users(connection, group, hold_hours)

    remaining_count = repository.count_active_members(connection, group.group_id)
    active_offers = repository.count_active_waitlist_offers(connection, group.group_id)
    first_offered_user_id: UUID | None = None

    while remaining_count + active_offers < group.max_members:
        queue_empty, offered_user_id = _try_promote_waitlist_candidate(
            connection,
            group,
            hold_hours,
        )
        if queue_empty:
            break
        if offered_user_id is not None:
            if first_offered_user_id is None:
                first_offered_user_id = offered_user_id
            active_offers += 1

    repository.recompress_waitlist_positions(connection, group.group_id)
    target_status = "Full" if remaining_count + active_offers >= group.max_members else "Active"
    if target_status != group.status:
        repository.update_group_status(connection, group.group_id, target_status)
    return target_status, first_offered_user_id


def _archive_empty_group_and_notify(
    connection: Any,
    group: LockedGroup,
    actor_id: UUID,
) -> None:
    """[AD-05, BR-17, FR-LIFE-04] Tự động lưu trữ phòng trống, hủy yêu cầu treo & báo Admin."""
    repository.archive_empty_group(connection, group.group_id)
    repository.cancel_group_open_join_requests(connection, group.group_id)
    repository.insert_audit_log(
        connection,
        AuditLogInput(
            actor_id=actor_id,
            action="GROUP_AUTO_ARCHIVED_EMPTY",
            entity_id=group.group_id,
            metadata={"previous_leader_id": str(actor_id)},
        ),
    )
    admin_ids = repository.list_active_admins_for_department(connection, group.department_id)
    link_url = _group_link_url(group.group_id)
    for admin_id in admin_ids:
        repository.insert_notification(
            connection,
            NotificationInput(
                user_id=admin_id,
                title="Phòng học tự động lưu trữ do không còn thành viên",
                body=(
                    f'Phòng học "{group.name}" đã chuyển sang trạng thái Archived '
                    "vì thành viên cuối cùng vừa rời phòng."
                ),
                link_url=link_url,
            ),
        )


def _apply_leader_succession(
    connection: Any,
    group: LockedGroup,
    context: SuccessionContext,
) -> tuple[UUID | None, str, str]:
    leave_input = context.leave_input
    if not context.remaining_members:
        _archive_empty_group_and_notify(connection, group, leave_input.actor_id)
        return None, "group_archived_empty", "Archived"

    chosen, succession_reason = _select_successor(
        context.remaining_members,
        leave_input.successor_id,
    )
    chosen_membership_id, new_leader_id = chosen[0], chosen[1]
    repository.update_membership_role(connection, chosen_membership_id, "Leader")
    repository.insert_audit_log(
        connection,
        AuditLogInput(
            actor_id=leave_input.actor_id,
            action="LEADER_LEFT_SUCCESSION",
            entity_id=group.group_id,
            metadata={
                "previous_leader_id": str(leave_input.actor_id),
                "new_leader_id": str(new_leader_id),
                "succession_reason": succession_reason,
            },
        ),
    )
    repository.insert_notification(
        connection,
        NotificationInput(
            user_id=new_leader_id,
            title="Bạn đã kế nhiệm chức Trưởng nhóm",
            body=(
                f'Trưởng nhóm trước đã rời phòng "{group.name}". '
                "Bạn trở thành Trưởng nhóm mới theo quy tắc kế nhiệm."
            ),
            link_url=_group_link_url(group.group_id),
        ),
    )
    return new_leader_id, succession_reason, group.status


def _notify_role_change(
    connection: Any,
    group: LockedGroup,
    payload: UpdateMemberRoleInput,
) -> None:
    if payload.new_role == "ViceLeader":
        title = "Bạn được bổ nhiệm làm Phó nhóm"
        body = f'Trưởng nhóm đã bổ nhiệm bạn làm Phó nhóm của phòng "{group.name}".'
    else:
        title = "Quyền Phó nhóm đã được thu hồi"
        body = f'Chức vụ của bạn trong phòng "{group.name}" đã được chuyển về Thành viên.'
    repository.insert_notification(
        connection,
        NotificationInput(
            user_id=payload.target_user_id,
            title=title,
            body=body,
            link_url=_group_link_url(group.group_id),
        ),
    )


def list_group_members(
    pool: ConnectionPool,
    group_id: UUID,
    current_user: dict[str, Any],
) -> dict[str, Any]:
    """[FR-MEMBER-01..04] Lấy danh sách thành viên đang hoạt động của phòng học."""
    with pool.connection() as connection:
        group = repository.fetch_group_summary(connection, group_id)
        if group is None:
            raise AppError(404, "GROUP_NOT_FOUND", "Không tìm thấy phòng học.")

        _authorize_member_list_viewer(connection, group, current_user)
        rows = repository.list_active_members(connection, group_id)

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
    return {"groupId": str(group_id), "total": len(items), "items": items}


def _lock_role_change_target(
    connection: Any,
    payload: UpdateMemberRoleInput,
) -> tuple[UUID, str]:
    if payload.target_user_id == payload.actor_id:
        raise AppError(
            400,
            "CANNOT_CHANGE_OWN_ROLE",
            "Trưởng nhóm không thể tự đổi chức vụ của chính mình.",
        )
    target = repository.lock_target_member_with_status(
        connection,
        payload.group_id,
        payload.target_user_id,
    )
    if target is None:
        raise AppError(
            404,
            "MEMBER_NOT_FOUND",
            "Không tìm thấy thành viên đang hoạt động trong nhóm.",
        )
    target_membership_id, previous_role, target_status = target
    if payload.new_role == "ViceLeader" and target_status != "Active":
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
    return target_membership_id, previous_role


def update_member_role(
    pool: ConnectionPool,
    payload: UpdateMemberRoleInput,
) -> dict[str, str]:
    """[FR-MEMBER-01] Trưởng nhóm bổ nhiệm hoặc bãi nhiệm Phó nhóm."""
    with pool.connection() as connection:
        with connection.transaction():
            group = _lock_accessible_group(connection, payload.group_id)
            _require_leader(connection, payload.group_id, payload.actor_id)
            target_membership_id, previous_role = _lock_role_change_target(connection, payload)
            if previous_role != payload.new_role:
                repository.update_membership_role(
                    connection,
                    target_membership_id,
                    payload.new_role,
                )
                action = (
                    "APPOINT_VICE_LEADER"
                    if payload.new_role == "ViceLeader"
                    else "REVOKE_VICE_LEADER"
                )
                repository.insert_audit_log(
                    connection,
                    AuditLogInput(
                        actor_id=payload.actor_id,
                        action=action,
                        entity_id=payload.group_id,
                        metadata={
                            "target_user_id": str(payload.target_user_id),
                            "previous_role": previous_role,
                            "new_role": payload.new_role,
                        },
                    ),
                )
                _notify_role_change(connection, group, payload)

    return {
        "groupId": str(payload.group_id),
        "userId": str(payload.target_user_id),
        "previousRole": previous_role,
        "groupRole": payload.new_role,
    }


def _lock_transfer_target(connection: Any, payload: TransferLeadershipInput) -> UUID:
    if payload.new_leader_id == payload.actor_id:
        raise AppError(
            400,
            "CANNOT_TRANSFER_TO_SELF",
            "Không thể chuyển quyền Trưởng nhóm cho chính mình.",
        )
    target = repository.lock_target_member_with_status(
        connection,
        payload.group_id,
        payload.new_leader_id,
    )
    if target is None:
        raise AppError(
            404,
            "MEMBER_NOT_FOUND",
            "Không tìm thấy thành viên đang hoạt động trong nhóm.",
        )
    target_membership_id, _, target_status = target
    if target_status != "Active":
        raise AppError(
            409,
            "MEMBER_ACCOUNT_INACTIVE",
            "Tài khoản của thành viên được chọn hiện không hoạt động.",
        )
    return target_membership_id


def transfer_leadership(
    pool: ConnectionPool,
    payload: TransferLeadershipInput,
) -> dict[str, str]:
    """[FR-MEMBER-02] Trưởng nhóm chủ động chuyển giao quyền Trưởng nhóm cho thành viên khác."""
    with pool.connection() as connection:
        with connection.transaction():
            group = _lock_accessible_group(connection, payload.group_id)
            actor_membership_id, _ = _require_leader(
                connection,
                payload.group_id,
                payload.actor_id,
            )
            target_membership_id = _lock_transfer_target(connection, payload)
            repository.update_membership_role(connection, actor_membership_id, "Member")
            repository.update_membership_role(connection, target_membership_id, "Leader")
            repository.insert_audit_log(
                connection,
                AuditLogInput(
                    actor_id=payload.actor_id,
                    action="TRANSFER_LEADERSHIP",
                    entity_id=payload.group_id,
                    metadata={
                        "previous_leader_id": str(payload.actor_id),
                        "new_leader_id": str(payload.new_leader_id),
                    },
                ),
            )
            repository.insert_notification(
                connection,
                NotificationInput(
                    user_id=payload.new_leader_id,
                    title="Bạn đã trở thành Trưởng nhóm",
                    body=f'Quyền Trưởng nhóm của phòng "{group.name}" đã được chuyển giao cho bạn.',
                    link_url=_group_link_url(group.group_id),
                ),
            )

    return {
        "groupId": str(payload.group_id),
        "previousLeaderId": str(payload.actor_id),
        "newLeaderId": str(payload.new_leader_id),
        "previousLeaderNewRole": "Member",
    }


def _prepare_leader_remaining_members(
    connection: Any,
    payload: LeaveGroupInput,
) -> list[tuple[Any, ...]]:
    remaining = repository.lock_remaining_active_members(
        connection,
        payload.group_id,
        payload.actor_id,
    )
    _validate_designated_successor(remaining, payload)
    return remaining


def _record_member_left_audit(connection: Any, payload: LeaveGroupInput, role: str) -> None:
    repository.insert_audit_log(
        connection,
        AuditLogInput(
            actor_id=payload.actor_id,
            action="MEMBER_LEFT_GROUP",
            entity_id=payload.group_id,
            metadata={"previous_role": role},
        ),
    )


def _execute_leave_transaction(
    connection: Any,
    payload: LeaveGroupInput,
) -> dict[str, Any]:
    group = _lock_accessible_group(connection, payload.group_id)
    caller_membership_id, caller_role = _require_active_membership(
        connection,
        payload.group_id,
        payload.actor_id,
    )
    remaining_members = (
        _prepare_leader_remaining_members(connection, payload)
        if caller_role == "Leader"
        else []
    )
    repository.deactivate_membership(connection, caller_membership_id)
    repository.revoke_member_download_requests(connection, payload.group_id, payload.actor_id)

    new_leader_id: UUID | None = None
    succession_reason: str | None = None
    new_group_status = group.status
    waitlist_offered_user_id: UUID | None = None

    if caller_role == "Leader":
        new_leader_id, succession_reason, new_group_status = _apply_leader_succession(
            connection,
            group,
            SuccessionContext(payload, remaining_members),
        )
    else:
        _record_member_left_audit(connection, payload, caller_role)

    if new_group_status != "Archived":
        new_group_status, waitlist_offered_user_id = _process_waitlist_on_leave(connection, group)

    return {
        "groupId": str(payload.group_id),
        "leftUserId": str(payload.actor_id),
        "previousRole": caller_role,
        "newLeaderId": str(new_leader_id) if new_leader_id else None,
        "successionReason": succession_reason,
        "groupStatus": new_group_status,
        "waitlistOfferedUserId": str(waitlist_offered_user_id) if waitlist_offered_user_id else None,
    }


def leave_group(pool: ConnectionPool, payload: LeaveGroupInput) -> dict[str, Any]:
    """[FR-MEMBER-03..05, BR-10, OPEN-05, AC-07] Rời phòng, kế nhiệm tự động & thu hồi quyền."""
    with pool.connection() as connection:
        with connection.transaction():
            return _execute_leave_transaction(connection, payload)


def remove_member(pool: ConnectionPool, payload: RemoveMemberInput) -> dict[str, Any]:
    """Trưởng nhóm trục xuất thành viên khỏi phòng học."""
    if payload.target_user_id == payload.actor_id:
        raise AppError(
            400,
            "CANNOT_REMOVE_SELF",
            "Trưởng nhóm không thể tự trục xuất chính mình.",
        )

    with pool.connection() as connection:
        with connection.transaction():
            group = _lock_accessible_group(connection, payload.group_id)
            _require_leader(connection, payload.group_id, payload.actor_id)
            target = repository.lock_target_member_with_status(
                connection,
                payload.group_id,
                payload.target_user_id,
            )
            if target is None:
                raise AppError(
                    404,
                    "MEMBER_NOT_FOUND",
                    "Không tìm thấy thành viên đang hoạt động trong nhóm.",
                )
            target_membership_id, previous_role, _ = target
            if previous_role == "Leader":
                raise AppError(
                    400,
                    "CANNOT_REMOVE_LEADER",
                    "Không thể trục xuất Trưởng nhóm.",
                )

            repository.deactivate_membership(connection, target_membership_id)
            repository.revoke_member_download_requests(
                connection,
                payload.group_id,
                payload.target_user_id,
            )
            repository.insert_audit_log(
                connection,
                AuditLogInput(
                    actor_id=payload.actor_id,
                    action="MEMBER_REMOVED_BY_LEADER",
                    entity_id=payload.group_id,
                    metadata={
                        "target_user_id": str(payload.target_user_id),
                        "previous_role": previous_role,
                    },
                ),
            )
            repository.insert_notification(
                connection,
                NotificationInput(
                    user_id=payload.target_user_id,
                    title="Bạn đã bị xóa khỏi phòng học",
                    body=f'Trưởng nhóm đã trục xuất bạn khỏi phòng học "{group.name}".',
                    link_url="/rooms",
                ),
            )
            new_group_status, waitlist_offered_user_id = _process_waitlist_on_leave(
                connection,
                group,
            )

    return {
        "groupId": str(payload.group_id),
        "removedUserId": str(payload.target_user_id),
        "previousRole": previous_role,
        "groupStatus": new_group_status,
        "waitlistOfferedUserId": str(waitlist_offered_user_id) if waitlist_offered_user_id else None,
    }
