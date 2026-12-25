from typing import Any

from psycopg import Connection
from psycopg_pool import ConnectionPool

from app.config.env import settings
from app.exceptions import AppError
from app.middlewares.rbac import CurrentUser
from app.modules.chat import socket_service
from app.modules.reports import repository
from app.modules.reports.schemas import (
    AuditLogEntry,
    CloseReportParams,
    CreateReportRequest,
    EscalateReportParams,
    EscalateTargetRole,
    ModerationAccessScope,
    ModerationActionInput,
    ModerationQueueFilter,
    ModerationScopeRule,
    MyReportsFilter,
    NotificationEntry,
    ReportTargetType,
    ResolvedTargetInfo,
    ViewerModerationTier,
)


def _normalize_category(raw_category: str | None) -> str | None:
    if not raw_category:
        return None
    cleaned = raw_category.strip()
    if not cleaned or cleaned.lower() == "general":
        return None
    return cleaned


def _build_actor_scope_rules(
    actor: CurrentUser,
) -> tuple[bool, ViewerModerationTier, tuple[ModerationScopeRule, ...]]:
    """Chuyển danh sách role assignments thành tập quy tắc phạm vi và cấp xử lý của người xem."""
    if actor.is_school_admin():
        return True, "SchoolAdmin", ()

    rules: list[ModerationScopeRule] = []
    has_dept_admin = False
    for item in actor.assignments:
        if item.role == "DepartmentAdmin" and item.department_id is not None:
            has_dept_admin = True
            rules.append(
                ModerationScopeRule(
                    department_id=item.department_id,
                    category=None,
                    allow_dept_escalated=True,
                )
            )
        elif item.role == "Moderator":
            category = _normalize_category(item.assigned_category)
            rules.append(
                ModerationScopeRule(
                    department_id=item.department_id,
                    category=category,
                    allow_dept_escalated=False,
                )
            )

    viewer_tier: ViewerModerationTier = (
        "DepartmentAdmin" if has_dept_admin else "Moderator"
    )
    return False, viewer_tier, tuple(rules)


def _resolve_moderation_scope(
    actor: CurrentUser,
    requested_department_id: str | None = None,
) -> ModerationAccessScope:
    """Xác định phạm vi xem hàng đợi kiểm duyệt theo từng phân công (OPEN-09, AC-10, AC-11)."""
    is_unrestricted, viewer_tier, rules = _build_actor_scope_rules(actor)
    if is_unrestricted:
        return ModerationAccessScope(
            is_unrestricted=True,
            viewer_tier=viewer_tier,
        )

    if not rules:
        raise AppError(
            403,
            "DEPARTMENT_SCOPE_FORBIDDEN",
            "Tài khoản chưa được gán phạm vi khoa hoặc chuyên mục kiểm duyệt hợp lệ.",
        )

    if requested_department_id is not None:
        can_view_dept = any(
            rule.department_id is None or rule.department_id == requested_department_id
            for rule in rules
        )
        if not can_view_dept:
            raise AppError(
                403,
                "DEPARTMENT_SCOPE_FORBIDDEN",
                "Bạn không có quyền xem báo cáo ngoài phạm vi khoa được phân công.",
            )

    return ModerationAccessScope(
        is_unrestricted=False,
        viewer_tier=viewer_tier,
        rules=rules,
    )


def _rule_matches_report(
    rule: ModerationScopeRule,
    report: dict[str, Any],
) -> bool:
    report_dept_id = report["departmentId"]
    if rule.department_id is not None and report_dept_id != rule.department_id:
        return False

    if rule.category is not None:
        cat_lower = rule.category.lower()
        reason_lower = (report["reason"] or "").lower()
        target_lower = (report["targetType"] or "").lower()
        if cat_lower not in reason_lower and cat_lower not in target_lower:
            return False

    return True


def _ensure_actor_can_access_report(
    actor: CurrentUser,
    report: dict[str, Any],
) -> None:
    is_unrestricted, _, rules = _build_actor_scope_rules(actor)
    if is_unrestricted:
        return
    if any(_rule_matches_report(rule, report) for rule in rules):
        return

    raise AppError(
        403,
        "DEPARTMENT_SCOPE_FORBIDDEN",
        "Bạn không có quyền thao tác với báo cáo ngoài phạm vi được phân công.",
    )


def _is_dept_admin_for_report(
    actor: CurrentUser,
    report: dict[str, Any],
) -> bool:
    if actor.is_school_admin():
        return False
    return actor.can_manage_department(report["departmentId"])


def _actor_tier_for_report(
    actor: CurrentUser,
    report: dict[str, Any],
) -> int:
    if actor.is_school_admin():
        return 3
    if _is_dept_admin_for_report(actor, report):
        return 2
    return 1


def _user_tier_for_department(
    connection: Connection[Any],
    user_id: str | None,
    department_id: str | None,
) -> int:
    if user_id is None:
        return 0
    assignments = repository.get_user_role_assignments(connection, user_id)
    if any(role == "SchoolAdmin" for role, _ in assignments):
        return 3
    if department_id is not None and any(
        role == "DepartmentAdmin" and dept_id == department_id
        for role, dept_id in assignments
    ):
        return 2
    return 1


def _ensure_in_review_authority(
    connection: Connection[Any],
    actor: CurrentUser,
    report: dict[str, Any],
) -> None:
    """Chặn Moderator ngang cấp ghi đè báo cáo đang In Review của người khác."""
    assigned_to = report["assignedTo"]
    if assigned_to == actor.user_id or actor.is_school_admin():
        return

    actor_tier = _actor_tier_for_report(actor, report)
    assignee_tier = _user_tier_for_department(
        connection,
        assigned_to,
        report["departmentId"],
    )
    if actor_tier > assignee_tier:
        return

    raise AppError(
        403,
        "REPORT_ASSIGNED_TO_OTHER",
        "Báo cáo đang được người kiểm duyệt khác thụ lý, bạn không có quyền thao tác đè.",
    )


def _ensure_no_conflict_of_interest(
    connection: Connection[Any],
    actor: CurrentUser,
    report: dict[str, Any],
) -> None:
    """Chặn người xử lý (không phải SchoolAdmin) tự kiểm duyệt báo cáo của mình hoặc nhắm vào mình."""
    if actor.is_school_admin():
        return

    if report["reporterId"] == actor.user_id:
        raise AppError(
            403,
            "CONFLICT_OF_INTEREST",
            "Không thể tự xử lý báo cáo vi phạm do chính bạn gửi.",
        )

    involved_user_ids: set[str] = set()
    if report["targetType"] == "User":
        involved_user_ids.add(str(report["targetId"]))

    target_info = repository.resolve_target_for_report(
        connection,
        report["targetType"],
        str(report["targetId"]),
    )
    if target_info is not None:
        if target_info.owner_user_id:
            involved_user_ids.add(target_info.owner_user_id)
        if target_info.reviewee_user_id:
            involved_user_ids.add(target_info.reviewee_user_id)

    if actor.user_id in involved_user_ids:
        raise AppError(
            403,
            "CONFLICT_OF_INTEREST",
            "Không thể tự xử lý báo cáo liên quan trực tiếp đến bạn hoặc nội dung của bạn.",
        )


def _ensure_reporter_can_report_target(
    connection: Connection[Any],
    actor_user_id: str,
    target_info: tuple[ReportTargetType, ResolvedTargetInfo],
) -> None:
    """[OPEN-05] [AC-08] [FR-RATE-06] Kiểm tra tư cách thành viên khi báo cáo nội dung nội bộ nhóm."""
    target_type, info = target_info
    if target_type in ("Message", "File"):
        member_role = (
            repository.get_active_group_member_role(
                connection,
                info.group_id,
                actor_user_id,
            )
            if info.group_id
            else None
        )
        if member_role is None:
            raise AppError(
                403,
                "NOT_GROUP_MEMBER",
                "Chỉ thành viên đang hoạt động trong nhóm mới có quyền báo cáo nội dung nội bộ nhóm.",
            )
        return

    if target_type == "Review":
        member_role = (
            repository.get_active_group_member_role(
                connection,
                info.group_id,
                actor_user_id,
            )
            if info.group_id
            else None
        )
        is_active_reviewee = (
            actor_user_id == info.reviewee_user_id and member_role is not None
        )
        is_active_leader = member_role == "Leader"
        if not (is_active_reviewee or is_active_leader):
            raise AppError(
                403,
                "REVIEW_APPEAL_FORBIDDEN",
                "Chỉ thành viên bị đánh giá (đang hoạt động trong nhóm) hoặc Trưởng nhóm mới có quyền khiếu nại đánh giá này.",
            )


def _resolve_effective_escalation_target(
    connection: Connection[Any],
    report: dict[str, Any],
) -> EscalateTargetRole:
    recorded = repository.get_latest_escalation_target(connection, report["reportId"])
    if recorded is not None:
        return recorded
    return "SchoolAdmin" if report["departmentId"] is None else "DepartmentAdmin"


def create_user_report(
    pool: ConnectionPool,
    actor: CurrentUser,
    payload: CreateReportRequest,
) -> dict[str, Any]:
    """[FR-REPORT-01..02] [FR-RATE-06] Người dùng gửi báo cáo vi phạm hoặc khiếu nại điểm."""
    target_id = str(payload.target_id)
    if payload.target_type == "User" and target_id == actor.user_id:
        raise AppError(
            400,
            "SELF_REPORT_FORBIDDEN",
            "Không thể tự gửi báo cáo vi phạm đối với chính tài khoản của bạn.",
        )

    with pool.connection() as connection:
        with connection.transaction():
            target_info = repository.resolve_target_for_report(
                connection,
                payload.target_type,
                target_id,
            )
            if target_info is None:
                raise AppError(
                    404,
                    "TARGET_NOT_FOUND",
                    "Không tìm thấy đối tượng cần báo cáo.",
                )

            _ensure_reporter_can_report_target(
                connection,
                actor.user_id,
                (payload.target_type, target_info),
            )

            repository.acquire_reporter_rate_lock(connection, actor.user_id)
            if repository.has_open_duplicate_report(
                connection,
                actor.user_id,
                payload.target_type,
                target_id,
            ):
                raise AppError(
                    409,
                    "DUPLICATE_OPEN_REPORT",
                    "Bạn đã gửi báo cáo cho đối tượng này và báo cáo vẫn đang được xử lý.",
                )

            recent_reports_cnt = repository.count_recent_reports_by_reporter(
                connection,
                actor.user_id,
            )
            if recent_reports_cnt >= settings.report_max_per_minute:
                raise AppError(
                    429,
                    "REPORT_RATE_LIMIT_EXCEEDED",
                    f"Bạn gửi báo cáo quá nhanh (tối đa {settings.report_max_per_minute} lượt/phút). Vui lòng thử lại sau.",
                )

            created_report = repository.insert_report(
                connection,
                reporter_id=actor.user_id,
                target_type=payload.target_type,
                target_id=target_id,
                department_id=target_info.department_id,
                reason=payload.reason,
                description=payload.description,
            )
            repository.create_audit_log(
                connection,
                AuditLogEntry(
                    actor_id=actor.user_id,
                    action="CREATE_REPORT",
                    entity_type="reports",
                    entity_id=created_report["reportId"],
                    reason=payload.reason,
                    metadata={
                        "targetType": payload.target_type,
                        "targetId": target_id,
                        "departmentId": target_info.department_id,
                    },
                ),
            )

    return created_report


def list_my_reports(
    pool: ConnectionPool,
    actor: CurrentUser,
    filters: MyReportsFilter,
) -> dict[str, Any]:
    with pool.connection() as connection:
        items, total = repository.list_reports_by_reporter(
            connection,
            actor.user_id,
            filters,
        )
    return {
        "items": items,
        "total": total,
        "page": filters.page,
        "limit": filters.limit,
    }


def list_moderation_queue(
    pool: ConnectionPool,
    actor: CurrentUser,
    filters: ModerationQueueFilter,
) -> dict[str, Any]:
    scope = _resolve_moderation_scope(actor, filters.department_id)
    with pool.connection() as connection:
        items, total = repository.list_moderation_reports(connection, filters, scope)
    return {
        "items": items,
        "total": total,
        "page": filters.page,
        "limit": filters.limit,
        "pagination": {
            "page": filters.page,
            "limit": filters.limit,
            "total": total,
        },
    }


def _ensure_escalation_view_permission(
    connection: Connection[Any],
    actor: CurrentUser,
    report: dict[str, Any],
) -> None:
    """[P2-1] Đồng bộ quyền xem chi tiết báo cáo Escalated với quyền hiển thị trên hàng đợi."""
    if report["status"] != "Escalated" or actor.is_school_admin():
        return

    current_target = _resolve_effective_escalation_target(connection, report)
    if current_target == "SchoolAdmin":
        raise AppError(
            403,
            "ESCALATED_TO_SCHOOL_ADMIN_ONLY",
            "Báo cáo đã được chuyển cấp lên Admin trường, chỉ Admin trường mới có quyền xem chi tiết và xử lý.",
        )

    if not _is_dept_admin_for_report(actor, report):
        raise AppError(
            403,
            "ESCALATED_REPORT_REQUIRES_ADMIN",
            "Báo cáo đã được chuyển cấp lên Khoa, chỉ Admin khoa phụ trách hoặc Admin trường mới có quyền xem chi tiết và xử lý.",
        )


def get_moderation_report_detail(
    pool: ConnectionPool,
    actor: CurrentUser,
    report_id: str,
) -> dict[str, Any]:
    with pool.connection() as connection:
        report = repository.get_report_by_id(connection, report_id)
        if report is None:
            raise AppError(404, "REPORT_NOT_FOUND", "Không tìm thấy báo cáo vi phạm.")

        _ensure_actor_can_access_report(actor, report)
        _ensure_escalation_view_permission(connection, actor, report)
        evidence_snapshot = repository.build_evidence_snapshot(
            connection,
            report["targetType"],
            report["targetId"],
        )
        actions = repository.get_report_actions(connection, report_id)

    return {
        **report,
        "evidenceSnapshot": evidence_snapshot,
        "actions": actions,
    }


def claim_report(
    pool: ConnectionPool,
    actor: CurrentUser,
    report_id: str,
) -> dict[str, Any]:
    """[FR-REPORT-04] Tiếp nhận xử lý báo cáo (New -> In Review)."""
    with pool.connection() as connection:
        with connection.transaction():
            report = repository.get_report_by_id(connection, report_id, for_update=True)
            if report is None:
                raise AppError(404, "REPORT_NOT_FOUND", "Không tìm thấy báo cáo vi phạm.")

            _ensure_actor_can_access_report(actor, report)
            _ensure_no_conflict_of_interest(connection, actor, report)

            if report["status"] != "New":
                raise AppError(
                    409,
                    "REPORT_NOT_CLAIMABLE",
                    "Chỉ có thể tiếp nhận báo cáo đang ở trạng thái Mới (New).",
                )

            repository.update_report_claim(connection, report_id, actor.user_id)
            repository.create_moderation_action(
                connection,
                ModerationActionInput(
                    report_id=report_id,
                    actor_id=actor.user_id,
                    action_type="CLAIM",
                    note="Tiếp nhận xử lý báo cáo.",
                ),
            )
            repository.create_audit_log(
                connection,
                AuditLogEntry(
                    actor_id=actor.user_id,
                    action="CLAIM_REPORT",
                    entity_type="reports",
                    entity_id=report_id,
                    metadata={
                        "previousStatus": "New",
                        "newStatus": "In Review",
                        "departmentId": report["departmentId"],
                    },
                ),
            )
            updated = repository.get_report_by_id(connection, report_id)

    if updated is None:
        raise AppError(500, "REPORT_CLAIM_FAILED", "Không thể tải lại báo cáo sau khi tiếp nhận.")
    return updated


def _validate_escalation_permissions(
    connection: Connection[Any],
    params: EscalateReportParams,
    report: dict[str, Any],
) -> None:
    actor = params.actor
    current_status = report["status"]
    if current_status in ("Resolved", "Rejected"):
        raise AppError(
            409,
            "REPORT_ALREADY_CLOSED",
            "Báo cáo đã được đóng, không thể chuyển cấp.",
        )

    if current_status == "New":
        raise AppError(
            409,
            "REPORT_MUST_BE_CLAIMED_FIRST",
            "Vui lòng tiếp nhận xử lý (claim) báo cáo trước khi thực hiện chuyển cấp.",
        )

    if current_status == "In Review":
        _ensure_in_review_authority(connection, actor, report)

    is_dept_admin_for_report = _is_dept_admin_for_report(actor, report)
    if current_status == "Escalated":
        current_target = _resolve_effective_escalation_target(connection, report)
        if current_target == "SchoolAdmin":
            raise AppError(
                409,
                "ALREADY_AT_HIGHEST_ESCALATION",
                "Báo cáo đã được chuyển cấp lên Admin trường, không thể chuyển cấp thêm.",
            )
        if not is_dept_admin_for_report:
            raise AppError(
                403,
                "ESCALATED_REPORT_REQUIRES_ADMIN",
                "Báo cáo đã được chuyển cấp lên Khoa, chỉ Admin khoa phụ trách mới được chuyển cấp tiếp.",
            )

    if is_dept_admin_for_report and params.escalate_to != "SchoolAdmin":
        raise AppError(
            403,
            "ESCALATE_TARGET_FORBIDDEN",
            "Admin khoa chỉ có thể chuyển cấp báo cáo lên Admin trường.",
        )

    if params.escalate_to == "DepartmentAdmin" and report["departmentId"] is None:
        raise AppError(
            400,
            "DEPARTMENT_REQUIRED_FOR_ESCALATION",
            "Báo cáo không gắn Khoa cụ thể, vui lòng chuyển cấp lên Admin trường.",
        )


def escalate_report(
    pool: ConnectionPool,
    params: EscalateReportParams,
) -> dict[str, Any]:
    """[FR-REPORT-05] [OPEN-09] [AC-11] Chuyển cấp báo cáo vượt thẩm quyền lên Admin khoa hoặc Admin trường."""
    actor = params.actor
    if actor.is_school_admin():
        raise AppError(
            400,
            "CANNOT_ESCALATE_FROM_SCHOOL_ADMIN",
            "Admin trường là cấp xử lý cao nhất, không thể chuyển cấp thêm.",
        )

    with pool.connection() as connection:
        with connection.transaction():
            report = repository.get_report_by_id(connection, params.report_id, for_update=True)
            if report is None:
                raise AppError(404, "REPORT_NOT_FOUND", "Không tìm thấy báo cáo vi phạm.")

            _ensure_actor_can_access_report(actor, report)
            _ensure_no_conflict_of_interest(connection, actor, report)
            _validate_escalation_permissions(connection, params, report)

            current_status = report["status"]
            repository.update_report_escalate(connection, params.report_id)
            repository.create_moderation_action(
                connection,
                ModerationActionInput(
                    report_id=params.report_id,
                    actor_id=actor.user_id,
                    action_type="ESCALATE",
                    note=f"[{params.escalate_to}] {params.note}",
                ),
            )
            repository.create_audit_log(
                connection,
                AuditLogEntry(
                    actor_id=actor.user_id,
                    action="ESCALATE_REPORT",
                    entity_type="reports",
                    entity_id=params.report_id,
                    reason=params.note,
                    metadata={
                        "previousStatus": current_status,
                        "newStatus": "Escalated",
                        "escalateTo": params.escalate_to,
                        "departmentId": report["departmentId"],
                    },
                ),
            )

            recipient_ids = repository.find_escalation_recipient_ids(
                connection,
                params.escalate_to,
                report["departmentId"],
            )
            for recipient_id in recipient_ids:
                repository.create_notification(
                    connection,
                    NotificationEntry(
                        user_id=recipient_id,
                        title="Báo cáo vi phạm được chuyển cấp",
                        body=(
                            f"Báo cáo '{report['reason']}' ({report['targetType']}) đã được chuyển lên "
                            f"{params.escalate_to}. Ghi chú: {params.note}"
                        ),
                        link_url=f"/moderation/reports?reportId={params.report_id}",
                    ),
                )

            updated = repository.get_report_by_id(connection, params.report_id)

    if updated is None:
        raise AppError(500, "REPORT_ESCALATE_FAILED", "Không thể tải lại báo cáo sau khi chuyển cấp.")
    return updated


def _validate_close_permissions(
    connection: Connection[Any],
    actor: CurrentUser,
    report: dict[str, Any],
) -> None:
    current_status = report["status"]
    if current_status in ("Resolved", "Rejected"):
        raise AppError(
            409,
            "REPORT_ALREADY_CLOSED",
            "Báo cáo đã được xử lý xong trước đó.",
        )

    if current_status == "New":
        raise AppError(
            409,
            "REPORT_MUST_BE_CLAIMED_FIRST",
            "Vui lòng tiếp nhận xử lý (claim) báo cáo trước khi kết luận.",
        )

    if current_status == "In Review":
        _ensure_in_review_authority(connection, actor, report)
        return

    if current_status == "Escalated":
        current_target = _resolve_effective_escalation_target(connection, report)
        if current_target == "SchoolAdmin":
            if not actor.is_school_admin():
                raise AppError(
                    403,
                    "ESCALATED_TO_SCHOOL_ADMIN_ONLY",
                    "Báo cáo đã được chuyển cấp lên Admin trường, chỉ Admin trường mới có quyền kết luận.",
                )
            return

        if not (actor.is_school_admin() or _is_dept_admin_for_report(actor, report)):
            raise AppError(
                403,
                "ESCALATED_REPORT_REQUIRES_ADMIN",
                "Báo cáo đã chuyển cấp lên Khoa, chỉ Admin khoa phụ trách hoặc Admin trường mới có quyền kết luận.",
            )


def close_report(
    pool: ConnectionPool,
    params: CloseReportParams,
) -> dict[str, Any]:
    """[FR-REPORT-04..06] Kết luận xử lý báo cáo (Resolved hoặc Rejected)."""
    actor = params.actor
    with pool.connection() as connection:
        with connection.transaction():
            report = repository.get_report_by_id(connection, params.report_id, for_update=True)
            if report is None:
                raise AppError(404, "REPORT_NOT_FOUND", "Không tìm thấy báo cáo vi phạm.")

            _ensure_actor_can_access_report(actor, report)
            _ensure_no_conflict_of_interest(connection, actor, report)
            _validate_close_permissions(connection, actor, report)

            current_status = report["status"]
            content_hidden = False
            hidden_message_group_id: str | None = None
            removed_review_snapshot: dict[str, Any] | None = None
            removed_review_meta: dict[str, str] | None = None
            should_purge_socket_message = (
                params.target_status == "Resolved"
                and params.hide_target_content
                and report["targetType"] == "Message"
            )
            if params.target_status == "Resolved" and params.hide_target_content:
                if report["targetType"] == "Review":
                    removed_review_snapshot = repository.build_evidence_snapshot(
                        connection,
                        "Review",
                        report["targetId"],
                    )
                    removed_review_meta = repository.get_review_pair_meta(
                        connection,
                        report["targetId"],
                    )
                content_hidden, hidden_message_group_id = (
                    repository.soft_hide_target_content(
                        connection,
                        report["targetType"],
                        report["targetId"],
                    )
                )

            repository.update_report_close(
                connection,
                params.report_id,
                params.target_status,
                params.resolution_note,
                actor.user_id,
            )
            action_type = "RESOLVE" if params.target_status == "Resolved" else "REJECT"
            audit_action = "RESOLVE_REPORT" if params.target_status == "Resolved" else "REJECT_REPORT"

            repository.create_moderation_action(
                connection,
                ModerationActionInput(
                    report_id=params.report_id,
                    actor_id=actor.user_id,
                    action_type=action_type,
                    note=params.resolution_note,
                ),
            )
            audit_metadata: dict[str, Any] = {
                "previousStatus": current_status,
                "newStatus": params.target_status,
                "hideTargetContent": params.hide_target_content,
                "contentHidden": content_hidden,
                "departmentId": report["departmentId"],
            }
            if content_hidden and removed_review_snapshot is not None:
                audit_metadata["removedReviewSnapshot"] = removed_review_snapshot
            if content_hidden and removed_review_meta is not None:
                audit_metadata["removedReviewMeta"] = removed_review_meta

            repository.create_audit_log(
                connection,
                AuditLogEntry(
                    actor_id=actor.user_id,
                    action=audit_action,
                    entity_type="reports",
                    entity_id=params.report_id,
                    reason=params.resolution_note,
                    metadata=audit_metadata,
                ),
            )

            notif_title = (
                "Báo cáo vi phạm đã được xử lý"
                if params.target_status == "Resolved"
                else "Kết quả xem xét báo cáo vi phạm"
            )
            repository.create_notification(
                connection,
                NotificationEntry(
                    user_id=report["reporterId"],
                    title=notif_title,
                    body=(
                        f"Báo cáo '{report['reason']}' đã cập nhật trạng thái {params.target_status}. "
                        f"Ghi chú: {params.resolution_note}"
                    ),
                    link_url="/reports/me",
                ),
            )
            updated = repository.get_report_by_id(connection, params.report_id)

    if should_purge_socket_message:
        socket_service.purge_and_notify_moderated_message(
            str(report["targetId"]),
            hidden_message_group_id,
        )

    if updated is None:
        raise AppError(500, "REPORT_CLOSE_FAILED", "Không thể tải lại báo cáo sau khi đóng.")
    return updated
