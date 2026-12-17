from typing import Any, Literal

from psycopg import Connection
from psycopg_pool import ConnectionPool

from app.exceptions import AppError
from app.middlewares.rbac import CurrentUser, check_department_scope
from app.modules.admin_groups import repository
from app.modules.admin_groups.schemas import (
    AuditLogEntry,
    GroupDecisionParams,
    ListGroupsFilter,
    NotificationEntry,
    UpdateGroupStatusPayload,
)


def list_admin_study_groups(
    pool: ConnectionPool,
    actor: CurrentUser,
    filters: ListGroupsFilter,
) -> list[dict[str, Any]]:
    allowed_dept_ids: tuple[str, ...] | None = None
    if filters.department_id is not None:
        check_department_scope(actor, filters.department_id)
    elif not actor.is_school_admin():
        managed_dept_ids = actor.get_managed_department_ids()
        if not managed_dept_ids:
            raise AppError(
                403,
                "DEPARTMENT_SCOPE_FORBIDDEN",
                "Tài khoản quản trị khoa chưa được gán phạm vi khoa nào.",
            )
        # [AC-10] DepartmentAdmin chỉ được xem danh sách phòng thuộc các khoa được phân công
        allowed_dept_ids = tuple(sorted(managed_dept_ids))

    effective_filters = ListGroupsFilter(
        status_filter=filters.status_filter,
        department_id=filters.department_id,
        allowed_department_ids=allowed_dept_ids,
    )
    with pool.connection() as connection:
        return repository.get_study_groups(connection, effective_filters)


def _validate_pending_group_action(
    group: dict[str, Any] | None,
    actor: CurrentUser,
) -> dict[str, Any]:
    if group is None:
        raise AppError(404, "GROUP_NOT_FOUND", "Không tìm thấy phòng học.")

    # [OPEN-08] [AC-10] Chặn Admin khoa thao tác trên phòng khoa khác hoặc phòng liên khoa
    check_department_scope(actor, group["departmentId"])

    if group["status"] != "Pending Approval":
        raise AppError(
            409,
            "GROUP_NOT_PENDING_APPROVAL",
            "Phòng học không ở trạng thái chờ phê duyệt.",
        )
    return group


def _validate_approve_preconditions(
    connection: Connection[Any],
    group: dict[str, Any],
) -> None:
    # [FR-GROUP-02] Chỉ phê duyệt phòng khi người tạo đã xác nhận cam kết mục đích
    if not group.get("purposeCommitted"):
        raise AppError(
            400,
            "PURPOSE_NOT_COMMITTED",
            "Phòng học chưa xác nhận cam kết sử dụng đúng mục đích.",
        )
    # [AC-02] Chặn kích hoạt phòng nếu tài khoản người tạo không còn Active
    if group.get("creatorStatus") != "Active":
        raise AppError(
            409,
            "CREATOR_NOT_ACTIVE",
            "Tài khoản người tạo phòng hiện không ở trạng thái hoạt động.",
        )
    # [BR-03] [AC-03] Không cho phép phê duyệt thêm nếu người tạo đã chạm trần nhóm hoạt động
    max_groups = repository.get_max_active_groups_limit(connection)
    if repository.count_user_active_groups(connection, group["createdBy"]) >= max_groups:
        raise AppError(
            409,
            "MAX_GROUPS_REACHED",
            f"Người tạo phòng đã đạt giới hạn tối đa {max_groups} nhóm đang hoạt động.",
        )


def _build_decision_notification(
    group: dict[str, Any],
    target_status: Literal["Active", "Rejected"],
    reason: str,
) -> NotificationEntry:
    if target_status == "Active":
        title = "Phòng học đã được phê duyệt"
        body = f"Phòng học '{group['name']}' đã được phê duyệt và sẵn sàng hoạt động."
    else:
        title = "Phòng học bị từ chối"
        body = f"Phòng học '{group['name']}' đã bị từ chối. Lý do: {reason}"

    return NotificationEntry(
        user_id=group["createdBy"],
        title=title,
        body=body,
        link_url=f"/groups/{group['groupId']}",
    )


def _build_audit_entry(
    decision: GroupDecisionParams,
    group: dict[str, Any],
    target_status: Literal["Active", "Rejected"],
) -> AuditLogEntry:
    is_approve = target_status == "Active"
    normalized_reason = (decision.reason_or_note or "").strip() or None
    return AuditLogEntry(
        actor_id=decision.actor.user_id,
        action="APPROVE_GROUP" if is_approve else "REJECT_GROUP",
        entity_type="study_groups",
        entity_id=decision.group_id,
        reason=normalized_reason,
        metadata={
            "previousStatus": group["status"],
            "newStatus": target_status,
            "departmentId": group["departmentId"],
        },
    )


def _apply_group_decision(
    pool: ConnectionPool,
    decision: GroupDecisionParams,
    target_status: Literal["Active", "Rejected"],
) -> dict[str, Any]:
    is_approve = target_status == "Active"
    reason = (decision.reason_or_note or "").strip()
    if not is_approve and not reason:
        # [OPEN-08] [FR-GROUP-04] Từ chối phòng bắt buộc phải có lý do rõ ràng
        raise AppError(400, "REJECTION_REASON_REQUIRED", "Bắt buộc nhập lý do khi từ chối phòng học.")

    # [BR-04] [BR-05] [FR-ADMIN-05] [OPEN-08] Phê duyệt hoặc từ chối phòng chờ duyệt trong 1 transaction
    with pool.connection() as connection:
        with connection.transaction():
            locked_group = repository.get_study_group_for_update(connection, decision.group_id)
            group = _validate_pending_group_action(locked_group, decision.actor)
            if is_approve:
                _validate_approve_preconditions(connection, group)

            updated_group = repository.update_group_approval_status(
                connection,
                UpdateGroupStatusPayload(
                    group_id=decision.group_id,
                    status=target_status,
                    approved_by=decision.actor.user_id if is_approve else None,
                    rejection_reason=None if is_approve else reason,
                ),
            )
            if is_approve:
                repository.ensure_creator_is_leader(connection, decision.group_id, group["createdBy"])
            else:
                repository.deactivate_group_memberships(connection, decision.group_id)

            repository.create_audit_log(connection, _build_audit_entry(decision, group, target_status))
            repository.create_notification(
                connection,
                _build_decision_notification(group, target_status, reason),
            )
    return updated_group


def approve_study_group(
    pool: ConnectionPool,
    decision: GroupDecisionParams,
) -> dict[str, Any]:
    return _apply_group_decision(pool, decision, "Active")


def reject_study_group(
    pool: ConnectionPool,
    decision: GroupDecisionParams,
) -> dict[str, Any]:
    return _apply_group_decision(pool, decision, "Rejected")
