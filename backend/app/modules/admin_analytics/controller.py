from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
import uuid

from fastapi import APIRouter, Depends, Request, status
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool
from pydantic import BaseModel, Field

from app.config.db import get_db_pool
from app.exceptions import AppError
from app.middlewares.rbac import CurrentUser, require_roles
from app.modules.admin_analytics import service
from app.modules.admin_analytics.schemas import (
    AuditLogFilter,
    DEFAULT_AUDIT_LOG_LIMIT,
    DashboardFilter,
    MAX_ACTION_FILTER_LENGTH,
    MAX_AUDIT_LOG_LIMIT,
    MAX_AUDIT_LOG_PAGE,
)

router = APIRouter(tags=["Admin Dashboard & Audit Logs"])


@dataclass(frozen=True)
class AdminAnalyticsContext:
    actor: CurrentUser
    pool: ConnectionPool


def _get_analytics_context(
    actor: CurrentUser = Depends(require_roles("SchoolAdmin", "DepartmentAdmin")),
    pool: ConnectionPool = Depends(get_db_pool),
) -> AdminAnalyticsContext:
    return AdminAnalyticsContext(actor=actor, pool=pool)


def _extract_single_param(request: Request, name: str) -> str | None:
    values = request.query_params.getlist(name)
    if len(values) > 1:
        raise AppError(400, "INVALID_REQUEST", f"Tham số {name} không được truyền lặp lại.")
    if not values:
        return None
    cleaned = values[0].strip()
    return cleaned if cleaned else None


def _extract_aliased_param(
    request: Request,
    names: tuple[str, ...],
    *,
    case_insensitive: bool = False,
) -> str | None:
    found: list[tuple[str, str]] = []
    for name in names:
        val = _extract_single_param(request, name)
        if val is not None:
            found.append((name, val))
    comparable = {val.lower() if case_insensitive else val for _, val in found}
    if len(found) > 1 and len(comparable) > 1:
        joined = " và ".join(name for name, _ in found)
        raise AppError(400, "INVALID_REQUEST", f"Tham số {joined} không khớp nhau.")
    return found[0][1] if found else None


def _parse_optional_uuid(raw_value: str | None, field_label: str) -> str | None:
    if raw_value is None:
        return None
    try:
        return str(uuid.UUID(raw_value))
    except ValueError as exc:
        raise AppError(
            400,
            "INVALID_REQUEST",
            f"Tham số {field_label} không đúng định dạng UUID.",
        ) from exc


def _parse_optional_bound(raw_value: str | None, *, is_upper: bool) -> tuple[datetime | None, bool]:
    if raw_value is None:
        return None, False
    if len(raw_value) == 10 and raw_value[4] == "-" and raw_value[7] == "-":
        try:
            parsed_date = date.fromisoformat(raw_value)
        except ValueError as exc:
            raise AppError(400, "INVALID_DATE_RANGE", "Định dạng thời gian lọc không hợp lệ.") from exc
        start_utc = datetime(parsed_date.year, parsed_date.month, parsed_date.day, tzinfo=timezone.utc)
        return (start_utc + timedelta(days=1), True) if is_upper else (start_utc, False)

    if "-" not in raw_value or ("T" not in raw_value and "t" not in raw_value and " " not in raw_value):
        raise AppError(
            400,
            "INVALID_DATE_RANGE",
            "Định dạng thời gian phải là YYYY-MM-DD hoặc ISO 8601 (YYYY-MM-DDTHH:MM:SSZ).",
        )
    iso_candidate = f"{raw_value[:-1]}+00:00" if raw_value.endswith(("Z", "z")) else raw_value
    try:
        parsed_dt = datetime.fromisoformat(iso_candidate)
    except ValueError as exc:
        raise AppError(400, "INVALID_DATE_RANGE", "Định dạng thời gian lọc không hợp lệ.") from exc
    if parsed_dt.tzinfo is None:
        parsed_dt = parsed_dt.replace(tzinfo=timezone.utc)
    return parsed_dt.astimezone(timezone.utc), False


def _parse_int_param(
    request: Request,
    name: str,
    bounds: tuple[int, int, int],
) -> int:
    default_val, min_val, max_val = bounds
    raw = _extract_single_param(request, name)
    if raw is None:
        return default_val
    try:
        parsed = int(raw)
    except ValueError as exc:
        raise AppError(400, "INVALID_REQUEST", f"Tham số {name} phải là số nguyên.") from exc
    if parsed < min_val or parsed > max_val:
        raise AppError(
            400,
            "INVALID_REQUEST",
            f"Tham số {name} phải nằm trong khoảng từ {min_val} đến {max_val}.",
        )
    return parsed


def _get_dashboard_filter(request: Request) -> DashboardFilter:
    raw_dept = _extract_aliased_param(request, ("departmentId", "department_id"), case_insensitive=True)
    return DashboardFilter(department_id=_parse_optional_uuid(raw_dept, "departmentId"))


def _get_audit_log_filter(request: Request) -> AuditLogFilter:
    raw_actor = _extract_aliased_param(request, ("actorId", "actor_id"), case_insensitive=True)
    raw_dept = _extract_aliased_param(request, ("departmentId", "department_id"), case_insensitive=True)
    raw_entity_type = _extract_aliased_param(request, ("entityType", "entity_type"), case_insensitive=True)
    raw_entity_id = _extract_aliased_param(request, ("entityId", "entity_id"), case_insensitive=True)
    raw_from = _extract_aliased_param(request, ("from", "fromDate", "from_date"))
    raw_to = _extract_aliased_param(request, ("to", "toDate", "to_date"))

    action_val = _extract_single_param(request, "action")
    if action_val is not None and len(action_val) > MAX_ACTION_FILTER_LENGTH:
        raise AppError(
            400,
            "INVALID_REQUEST",
            f"Tham số action tối đa {MAX_ACTION_FILTER_LENGTH} ký tự.",
        )

    from_dt, _ = _parse_optional_bound(raw_from, is_upper=False)
    to_dt, to_exclusive = _parse_optional_bound(raw_to, is_upper=True)
    return AuditLogFilter(
        actor_id=_parse_optional_uuid(raw_actor, "actorId"),
        department_id=_parse_optional_uuid(raw_dept, "departmentId"),
        action=action_val,
        entity_type=raw_entity_type,
        entity_id=_parse_optional_uuid(raw_entity_id, "entityId"),
        from_dt=from_dt,
        to_dt=to_dt,
        to_exclusive=to_exclusive,
        page=_parse_int_param(request, "page", (1, 1, MAX_AUDIT_LOG_PAGE)),
        limit=_parse_int_param(request, "limit", (DEFAULT_AUDIT_LOG_LIMIT, 1, MAX_AUDIT_LOG_LIMIT)),
    )


@router.get("/dashboard/summary", status_code=status.HTTP_200_OK)
def get_dashboard_summary(
    filters: DashboardFilter = Depends(_get_dashboard_filter),
    ctx: AdminAnalyticsContext = Depends(_get_analytics_context),
) -> dict[str, object]:
    """[FR-ADMIN-08, AC-10] KPI & biểu đồ Dashboard thống kê cấp Khoa / Toàn trường."""
    data = service.get_dashboard_summary(ctx.pool, ctx.actor, filters)
    return {
        "success": True,
        "message": "Lấy dữ liệu thống kê Dashboard thành công.",
        "data": data,
    }


@router.get("/audit-logs", status_code=status.HTTP_200_OK)
def get_audit_logs(
    filters: AuditLogFilter = Depends(_get_audit_log_filter),
    ctx: AdminAnalyticsContext = Depends(_get_analytics_context),
) -> dict[str, object]:
    """[FR-ADMIN-09, NFR-AUD-01, AC-10] Tra cứu nhật ký hệ thống AuditLog."""
    data = service.list_audit_logs(ctx.pool, ctx.actor, filters)
    return {
        "success": True,
        "message": "Lấy danh sách nhật ký hệ thống thành công.",
        "data": data,
    }


class UpdateConfigBody(BaseModel):
    config_value: str = Field(min_length=1, max_length=500, alias="configValue")
    reason: str | None = Field(default=None, max_length=500)

    model_config = {"populate_by_name": True}


@router.get("/configs", status_code=status.HTTP_200_OK)
def list_system_configs(
    actor: CurrentUser = Depends(require_roles("SchoolAdmin")),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    """[FR-GROUP-09] Admin trường xem danh sách cấu hình ngưỡng hệ thống."""
    _ = actor
    with pool.connection() as conn:
        rows = conn.execute(
            """
            SELECT config_key, config_value, description, updated_at
            FROM system_configs
            ORDER BY config_key ASC
            """
        ).fetchall()
    return {
        "success": True,
        "message": "Lấy danh sách cấu hình hệ thống thành công.",
        "data": [
            {
                "configKey": r[0],
                "configValue": r[1],
                "description": r[2],
                "updatedAt": r[3].isoformat() if r[3] else None,
            }
            for r in rows
        ],
    }


@router.patch("/configs/{config_key}", status_code=status.HTTP_200_OK)
def update_system_config(
    config_key: str,
    body: UpdateConfigBody,
    actor: CurrentUser = Depends(require_roles("SchoolAdmin")),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    """[FR-GROUP-09, BR-17] Admin trường cập nhật tham số hệ thống kèm ghi AuditLog."""
    cleaned_key = config_key.strip()
    cleaned_val = body.config_value.strip()
    if not cleaned_key or not cleaned_val:
        raise AppError(400, "INVALID_CONFIG", "Khóa và giá trị cấu hình không được để trống.")
    with pool.connection() as conn:
        with conn.transaction():
            old_row = conn.execute(
                "SELECT config_value FROM system_configs WHERE config_key = %s FOR UPDATE",
                (cleaned_key,),
            ).fetchone()
            if old_row is None:
                raise AppError(404, "CONFIG_NOT_FOUND", "Không tìm thấy tham số cấu hình yêu cầu.")
            updated = conn.execute(
                """
                UPDATE system_configs
                SET config_value = %s, updated_by = %s::uuid, updated_at = NOW()
                WHERE config_key = %s
                RETURNING config_key, config_value, description, updated_at
                """,
                (cleaned_val, actor.user_id, cleaned_key),
            ).fetchone()
            conn.execute(
                """
                INSERT INTO audit_logs (actor_id, action, entity_type, reason, metadata)
                VALUES (%s::uuid, 'UPDATE_SYSTEM_CONFIG', 'system_config', %s, %s)
                """,
                (
                    actor.user_id,
                    body.reason,
                    Jsonb(
                        {
                            "configKey": cleaned_key,
                            "previousValue": old_row[0],
                            "newValue": cleaned_val,
                        }
                    ),
                ),
            )
    return {
        "success": True,
        "message": "Cập nhật cấu hình hệ thống thành công.",
        "data": {
            "configKey": updated[0],
            "configValue": updated[1],
            "description": updated[2],
            "updatedAt": updated[3].isoformat() if updated[3] else None,
        },
    }
