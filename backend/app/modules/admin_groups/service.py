from typing import Any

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
        # [AC-10] DepartmentAdmin chỉ được xem danh sách phòng thuộc các khoa được phân công
        allowed_dept_ids = tuple(sorted(actor.get_managed_department_ids()))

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


def approve_study_group(
    pool: ConnectionPool,
    decision: GroupDecisionParams,
) -> dict[str, Any]:
    with pool.connection() as connection:
        with connection.transaction():
            locked_group = repository.get_study_group_for_update(connection, decision.group_id)
            group = _validate_pending_group_action(locked_group, decision.actor)

            updated_group = repository.update_group_approval_status(
                connection,
                UpdateGroupStatusPayload(
                    group_id=decision.group_id,
                    status="Active",
                    approved_by=decision.actor.user_id,
                ),
            )
            repository.ensure_creator_is_leader(
                connection,
                decision.group_id,
                group["createdBy"],
            )
            repository.create_audit_log(
                connection,
                AuditLogEntry(
                    actor_id=decision.actor.user_id,
                    action="APPROVE_GROUP",
                    entity_type="study_groups",
                    entity_id=decision.group_id,
                    reason=decision.reason_or_note,
                    metadata={
                        "previousStatus": group["status"],
                        "newStatus": "Active",
                        "departmentId": group["departmentId"],
                    },
                ),
            )
            repository.create_notification(
                connection,
                NotificationEntry(
                    user_id=group["createdBy"],
                    title="Phòng học đã được phê duyệt",
                    body=f"Phòng học '{group['name']}' đã được phê duyệt và sẵn sàng hoạt động.",
                    link_url=f"/groups/{decision.group_id}",
                ),
            )
    return updated_group


def reject_study_group(
    pool: ConnectionPool,
    decision: GroupDecisionParams,
) -> dict[str, Any]:
    # [OPEN-08] [FR-GROUP-04] Từ chối phòng bắt buộc phải có lý do rõ ràng
    reason = (decision.reason_or_note or "").strip()
    if not reason:
        raise AppError(400, "REJECTION_REASON_REQUIRED", "Bắt buộc nhập lý do khi từ chối phòng học.")

    with pool.connection() as connection:
        with connection.transaction():
            locked_group = repository.get_study_group_for_update(connection, decision.group_id)
            group = _validate_pending_group_action(locked_group, decision.actor)

            updated_group = repository.update_group_approval_status(
                connection,
                UpdateGroupStatusPayload(
                    group_id=decision.group_id,
                    status="Rejected",
                    approved_by=decision.actor.user_id,
                    rejection_reason=reason,
                ),
            )
            repository.create_audit_log(
                connection,
                AuditLogEntry(
                    actor_id=decision.actor.user_id,
                    action="REJECT_GROUP",
                    entity_type="study_groups",
                    entity_id=decision.group_id,
                    reason=reason,
                    metadata={
                        "previousStatus": group["status"],
                        "newStatus": "Rejected",
                        "departmentId": group["departmentId"],
                    },
                ),
            )
            repository.create_notification(
                connection,
                NotificationEntry(
                    user_id=group["createdBy"],
                    title="Phòng học bị từ chối",
                    body=f"Phòng học '{group['name']}' đã bị từ chối. Lý do: {reason}",
                    link_url=f"/groups/{decision.group_id}",
                ),
            )
    return updated_group
