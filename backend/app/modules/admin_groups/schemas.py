from dataclasses import dataclass
from typing import Annotated, Any, Literal

from pydantic import AliasChoices, BaseModel, Field, field_validator

from app.middlewares.rbac import CurrentUser

GroupStatusFilter = Literal[
    "Pending Approval",
    "Active",
    "Full",
    "Locked",
    "Archived",
    "Rejected",
]


class ApproveGroupRequest(BaseModel):
    note: Annotated[str | None, Field(default=None, max_length=500)] = None

    @field_validator("note", mode="before")
    @classmethod
    def normalize_note(cls, value: object) -> object:
        if isinstance(value, str):
            trimmed = value.strip()
            return trimmed or None
        return value


class RejectGroupRequest(BaseModel):
    rejection_reason: Annotated[
        str | None,
        Field(
            default=None,
            max_length=1000,
            validation_alias=AliasChoices("rejection_reason", "rejectionReason", "reason"),
        ),
    ] = None

    @field_validator("rejection_reason", mode="before")
    @classmethod
    def trim_reason(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip() or None
        return value


@dataclass(frozen=True)
class ListGroupsFilter:
    status_filter: GroupStatusFilter = "Pending Approval"
    department_id: str | None = None
    allowed_department_ids: tuple[str, ...] | None = None


@dataclass(frozen=True)
class GroupDecisionParams:
    group_id: str
    actor: CurrentUser
    reason_or_note: str | None = None


@dataclass(frozen=True)
class UpdateGroupStatusPayload:
    group_id: str
    status: Literal["Active", "Rejected"]
    approved_by: str | None = None
    rejection_reason: str | None = None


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
