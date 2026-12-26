from dataclasses import dataclass
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import AliasChoices, BaseModel, Field, field_validator

from app.middlewares.rbac import CurrentUser

ReportTargetType = Literal["User", "Message", "File", "Group", "Review"]
ReportStatus = Literal["New", "In Review", "Escalated", "Resolved", "Rejected"]
EscalateTargetRole = Literal["DepartmentAdmin", "SchoolAdmin"]
ViewerModerationTier = Literal["Moderator", "DepartmentAdmin", "SchoolAdmin"]


def _trim_required(value: object) -> object:
    return value.strip() if isinstance(value, str) else value


def _trim_optional(value: object) -> object:
    if isinstance(value, str):
        return value.strip() or None
    return value


class CreateReportRequest(BaseModel):
    target_type: Annotated[
        ReportTargetType,
        Field(validation_alias=AliasChoices("targetType", "target_type")),
    ]
    target_id: Annotated[
        UUID,
        Field(validation_alias=AliasChoices("targetId", "target_id")),
    ]
    reason: Annotated[str, Field(min_length=1, max_length=150)]
    description: Annotated[str | None, Field(default=None, max_length=2000)] = None

    @field_validator("reason", mode="before")
    @classmethod
    def normalize_reason(cls, value: object) -> object:
        return _trim_required(value)

    @field_validator("description", mode="before")
    @classmethod
    def normalize_description(cls, value: object) -> object:
        return _trim_optional(value)


class EscalateReportRequest(BaseModel):
    escalate_to: Annotated[
        EscalateTargetRole,
        Field(validation_alias=AliasChoices("escalateTo", "escalate_to")),
    ]
    note: Annotated[str, Field(min_length=5, max_length=1000)]

    @field_validator("note", mode="before")
    @classmethod
    def normalize_note(cls, value: object) -> object:
        return _trim_required(value)


class ResolveReportRequest(BaseModel):
    resolution_note: Annotated[
        str,
        Field(
            min_length=1,
            max_length=1000,
            validation_alias=AliasChoices("resolutionNote", "resolution_note", "note", "reason"),
        ),
    ]
    hide_target_content: Annotated[
        bool,
        Field(
            default=False,
            validation_alias=AliasChoices("hideTargetContent", "hide_target_content"),
        ),
    ]

    @field_validator("resolution_note", mode="before")
    @classmethod
    def normalize_resolution_note(cls, value: object) -> object:
        return _trim_required(value)


class RejectReportRequest(BaseModel):
    resolution_note: Annotated[
        str,
        Field(
            min_length=1,
            max_length=1000,
            validation_alias=AliasChoices("resolutionNote", "resolution_note", "note", "reason"),
        ),
    ]

    @field_validator("resolution_note", mode="before")
    @classmethod
    def normalize_resolution_note(cls, value: object) -> object:
        return _trim_required(value)


@dataclass(frozen=True)
class MyReportsFilter:
    status: ReportStatus | None = None
    page: int = 1
    limit: int = 20


@dataclass(frozen=True)
class ModerationQueueFilter:
    status: ReportStatus | None = None
    department_id: str | None = None
    target_type: ReportTargetType | None = None
    page: int = 1
    limit: int = 20


@dataclass(frozen=True)
class ModerationScopeRule:
    department_id: str | None = None
    category: str | None = None
    allow_dept_escalated: bool = False


@dataclass(frozen=True)
class ModerationAccessScope:
    is_unrestricted: bool
    viewer_tier: ViewerModerationTier = "Moderator"
    rules: tuple[ModerationScopeRule, ...] = ()


@dataclass(frozen=True)
class EscalateReportParams:
    report_id: str
    escalate_to: EscalateTargetRole
    note: str
    actor: CurrentUser


@dataclass(frozen=True)
class CloseReportParams:
    report_id: str
    target_status: Literal["Resolved", "Rejected"]
    resolution_note: str
    hide_target_content: bool
    actor: CurrentUser


@dataclass(frozen=True)
class ResolvedTargetInfo:
    department_id: str | None
    summary: str | None = None
    group_id: str | None = None
    owner_user_id: str | None = None
    reviewee_user_id: str | None = None


@dataclass(frozen=True)
class ModerationActionInput:
    report_id: str
    actor_id: str
    action_type: str
    note: str | None = None


@dataclass(frozen=True)
class AuditLogEntry:
    actor_id: str
    action: str
    entity_type: str
    entity_id: str
    reason: str | None = None
    metadata: dict[str, Any] | None = None


@dataclass(frozen=True)
class NotificationEntry:
    user_id: str
    title: str
    body: str
    link_url: str | None = None

