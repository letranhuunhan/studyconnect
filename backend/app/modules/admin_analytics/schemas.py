from dataclasses import dataclass
from datetime import datetime
from typing import Any
from uuid import UUID

ALL_GROUP_STATUSES: tuple[str, ...] = (
    "Pending Approval",
    "Active",
    "Full",
    "Locked",
    "Archived",
    "Rejected",
)
OPEN_REPORT_STATUSES: tuple[str, ...] = ("New", "In Review", "Escalated")
DEFAULT_AUDIT_LOG_LIMIT = 25
MAX_AUDIT_LOG_LIMIT = 100
MAX_AUDIT_LOG_PAGE = 5000
MAX_ACTION_FILTER_LENGTH = 100
DASHBOARD_TREND_DAYS = 7

ENTITY_TYPE_ALIASES: dict[str, tuple[str, ...]] = {
    "study_group": ("study_group", "study_groups"),
    "study_groups": ("study_group", "study_groups"),
    "user": ("user", "users"),
    "users": ("user", "users"),
    "group_message": ("group_message", "group_messages"),
    "group_messages": ("group_message", "group_messages"),
    "group_file": ("group_file", "group_files"),
    "group_files": ("group_file", "group_files"),
    "report": ("report", "reports"),
    "reports": ("report", "reports"),
    "member_review": ("member_review", "member_reviews"),
    "member_reviews": ("member_review", "member_reviews"),
    "join_request": ("join_request", "join_requests"),
    "join_requests": ("join_request", "join_requests"),
    "simulated_meeting": ("simulated_meeting", "simulated_meetings"),
    "simulated_meetings": ("simulated_meeting", "simulated_meetings"),
    "availability_slot": ("availability_slot", "availability_slots"),
    "availability_slots": ("availability_slot", "availability_slots"),
}


@dataclass(frozen=True)
class DashboardFilter:
    department_id: str | None = None


@dataclass(frozen=True)
class AuditLogFilter:
    actor_id: str | None = None
    department_id: str | None = None
    action: str | None = None
    entity_type: str | None = None
    entity_id: str | None = None
    from_dt: datetime | None = None
    to_dt: datetime | None = None
    to_exclusive: bool = False
    page: int = 1
    limit: int = DEFAULT_AUDIT_LOG_LIMIT


@dataclass(frozen=True)
class ResolvedAdminScope:
    is_school_wide: bool
    department_ids: tuple[str, ...] | None


@dataclass(frozen=True)
class AuditLogQueryContext:
    filters: AuditLogFilter
    department_ids: tuple[str, ...] | None
    entity_type_variants: tuple[str, ...] | None


@dataclass(frozen=True)
class AuditLogRecord:
    log_id: UUID
    actor_id: UUID | None
    actor_name: str | None
    actor_email: str | None
    action: str
    entity_type: str
    entity_id: UUID | None
    reason: str | None
    metadata: dict[str, Any] | None
    created_at: datetime


@dataclass(frozen=True)
class DepartmentGroupCount:
    department_id: UUID
    department_code: str
    department_name: str
    count: int


@dataclass(frozen=True)
class DailyActivityPoint:
    date_str: str
    messages: int
    files: int
    new_members: int
