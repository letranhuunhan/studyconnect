from datetime import datetime, timezone
import math
from typing import Any

from psycopg_pool import ConnectionPool

from app.exceptions import AppError
from app.middlewares.rbac import CurrentUser
from app.modules.admin_analytics import repository
from app.modules.admin_analytics.schemas import (
    ALL_GROUP_STATUSES,
    AuditLogFilter,
    AuditLogQueryContext,
    AuditLogRecord,
    DashboardFilter,
    ENTITY_TYPE_ALIASES,
    ResolvedAdminScope,
)


def _format_iso_utc(value: datetime) -> str:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z")
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def _resolve_admin_scope(
    connection: Any,
    actor: CurrentUser,
    requested_department_id: str | None,
) -> ResolvedAdminScope:
    """[OPEN-08, AC-10] SchoolAdmin xem toàn trường/theo khoa; DepartmentAdmin khóa đúng khoa được giao."""
    if actor.is_school_admin():
        if requested_department_id is None:
            return ResolvedAdminScope(is_school_wide=True, department_ids=None)
        if not repository.department_exists(connection, requested_department_id):
            raise AppError(404, "DEPARTMENT_NOT_FOUND", "Không tìm thấy khoa yêu cầu.")
        return ResolvedAdminScope(is_school_wide=False, department_ids=(requested_department_id,))

    managed = tuple(sorted(actor.get_managed_department_ids()))
    if not managed:
        raise AppError(
            403,
            "DEPARTMENT_SCOPE_FORBIDDEN",
            "Tài khoản quản trị khoa chưa được gán phạm vi khoa nào.",
        )
    if requested_department_id is not None:
        if not actor.can_manage_department(requested_department_id):
            raise AppError(
                403,
                "DEPARTMENT_SCOPE_FORBIDDEN",
                "Bạn không có quyền truy cập dữ liệu ngoài phạm vi khoa được phân công.",
            )
        return ResolvedAdminScope(is_school_wide=False, department_ids=(requested_department_id,))
    return ResolvedAdminScope(is_school_wide=False, department_ids=managed)


def _normalize_group_status_map(raw_counts: dict[str, int]) -> dict[str, int]:
    return {status_key: raw_counts.get(status_key, 0) for status_key in ALL_GROUP_STATUSES}


def _calculate_active_rate(groups_by_status: dict[str, int]) -> tuple[int, float]:
    total_groups = sum(groups_by_status.values())
    if total_groups == 0:
        return 0, 0.0
    active_groups = groups_by_status["Active"] + groups_by_status["Full"]
    return total_groups, round((active_groups / total_groups) * 100.0, 2)


def get_dashboard_summary(
    pool: ConnectionPool,
    actor: CurrentUser,
    filters: DashboardFilter,
) -> dict[str, Any]:
    """[FR-ADMIN-08, AC-10] Tổng hợp KPI & biểu đồ Dashboard thống kê (chỉ đọc)."""
    with pool.connection() as connection:
        with connection.transaction():
            repository.set_readonly_repeatable_read(connection)
            scope = _resolve_admin_scope(connection, actor, filters.department_id)
            total_users, active_users = repository.fetch_user_counts(connection, scope.department_ids)
            raw_statuses = repository.fetch_groups_by_status(connection, scope.department_ids)
            dept_counts = repository.fetch_groups_by_department(connection, scope.department_ids)
            pending_reports = repository.fetch_pending_reports_count(connection, scope.department_ids)
            trend_points = repository.fetch_activity_trend_7_days(connection, scope.department_ids)

    groups_by_status = _normalize_group_status_map(raw_statuses)
    total_groups, active_group_rate = _calculate_active_rate(groups_by_status)
    return {
        "scope": "school" if scope.is_school_wide else "department",
        "departmentIds": list(scope.department_ids) if scope.department_ids is not None else None,
        "totalUsers": total_users,
        "activeUsers": active_users,
        "totalGroups": total_groups,
        "activeGroupRate": active_group_rate,
        "groupsByStatus": groups_by_status,
        "groupsByDepartment": [
            {
                "departmentId": str(item.department_id),
                "departmentCode": item.department_code,
                "departmentName": item.department_name,
                "count": item.count,
            }
            for item in dept_counts
        ],
        "pendingReportsCount": pending_reports,
        "activityTrend7Days": [
            {
                "date": point.date_str,
                "messages": point.messages,
                "files": point.files,
                "newMembers": point.new_members,
            }
            for point in trend_points
        ],
    }


def _resolve_entity_type_variants(raw_entity_type: str | None) -> tuple[str, ...] | None:
    if raw_entity_type is None:
        return None
    normalized = raw_entity_type.strip().lower()
    if not normalized:
        return None
    return ENTITY_TYPE_ALIASES.get(normalized, (normalized,))


def _serialize_audit_log(record: AuditLogRecord) -> dict[str, Any]:
    return {
        "logId": str(record.log_id),
        "actorId": str(record.actor_id) if record.actor_id is not None else None,
        "actorName": record.actor_name,
        "actorEmail": record.actor_email,
        "action": record.action,
        "entityType": record.entity_type,
        "entityId": str(record.entity_id) if record.entity_id is not None else None,
        "reason": record.reason,
        "metadata": record.metadata,
        "createdAt": _format_iso_utc(record.created_at),
    }


def list_audit_logs(
    pool: ConnectionPool,
    actor: CurrentUser,
    filters: AuditLogFilter,
) -> dict[str, Any]:
    """[FR-ADMIN-09, NFR-AUD-01, AC-10] Tra cứu nhật ký hệ thống có phân trang & giới hạn khoa."""
    if filters.from_dt is not None and filters.to_dt is not None:
        invalid_range = (
            filters.from_dt >= filters.to_dt
            if filters.to_exclusive
            else filters.from_dt > filters.to_dt
        )
        if invalid_range:
            raise AppError(
                400,
                "INVALID_DATE_RANGE",
                "Thời điểm bắt đầu (from) không được lớn hơn thời điểm kết thúc (to).",
            )

    variants = _resolve_entity_type_variants(filters.entity_type)
    with pool.connection() as connection:
        with connection.transaction():
            repository.set_readonly_repeatable_read(connection)
            scope = _resolve_admin_scope(connection, actor, filters.department_id)
            records, total = repository.fetch_audit_logs(
                connection,
                AuditLogQueryContext(
                    filters=filters,
                    department_ids=scope.department_ids,
                    entity_type_variants=variants,
                ),
            )

    total_pages = math.ceil(total / filters.limit) if total > 0 else 0
    return {
        "items": [_serialize_audit_log(item) for item in records],
        "pagination": {
            "page": filters.page,
            "limit": filters.limit,
            "total": total,
            "totalPages": total_pages,
        },
    }
