from dataclasses import dataclass
from typing import Any, Literal
from uuid import UUID

from pydantic import AliasChoices, BaseModel, ConfigDict, Field, field_validator


class UpdateMemberRoleRequest(BaseModel):
    """[FR-MEMBER-01] Yêu cầu bổ nhiệm hoặc bãi nhiệm Phó nhóm."""

    model_config = ConfigDict(populate_by_name=True, extra="ignore")

    group_role: Literal["ViceLeader", "Member"] = Field(
        validation_alias=AliasChoices("groupRole", "group_role"),
    )


class TransferLeadershipRequest(BaseModel):
    """[FR-MEMBER-02] Yêu cầu chuyển giao quyền Trưởng nhóm cho thành viên khác."""

    model_config = ConfigDict(populate_by_name=True, extra="ignore")

    new_leader_id: UUID = Field(
        validation_alias=AliasChoices("newLeaderId", "new_leader_id"),
    )


class LeaveGroupRequest(BaseModel):
    """[FR-MEMBER-03..04, BR-10] Yêu cầu rời phòng, có thể kèm người kế nhiệm chỉ định."""

    model_config = ConfigDict(populate_by_name=True, extra="ignore")

    successor_id: UUID | None = Field(
        default=None,
        validation_alias=AliasChoices("successorId", "successor_id"),
    )

    @field_validator("successor_id", mode="before")
    @classmethod
    def normalize_empty_successor(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return None
        return value


@dataclass(frozen=True)
class LockedGroup:
    group_id: UUID
    name: str
    status: str
    max_members: int
    department_id: UUID | None


@dataclass(frozen=True)
class GroupSummary:
    group_id: UUID
    status: str
    department_id: UUID | None


@dataclass(frozen=True)
class UpdateMemberRoleInput:
    group_id: UUID
    actor_id: UUID
    target_user_id: UUID
    new_role: Literal["ViceLeader", "Member"]


@dataclass(frozen=True)
class TransferLeadershipInput:
    group_id: UUID
    actor_id: UUID
    new_leader_id: UUID


@dataclass(frozen=True)
class LeaveGroupInput:
    group_id: UUID
    actor_id: UUID
    successor_id: UUID | None = None


@dataclass(frozen=True)
class RemoveMemberInput:
    group_id: UUID
    actor_id: UUID
    target_user_id: UUID


@dataclass(frozen=True)
class AuditLogInput:
    actor_id: UUID
    action: str
    entity_id: UUID
    reason: str | None = None
    metadata: dict[str, Any] | None = None


@dataclass(frozen=True)
class NotificationInput:
    user_id: UUID
    title: str
    body: str
    link_url: str


@dataclass(frozen=True)
class WaitlistCheckInput:
    group_id: UUID
    user_id: UUID
    account_status: str
    max_active_groups: int


@dataclass(frozen=True)
class SuccessionContext:
    leave_input: LeaveGroupInput
    remaining_members: list[tuple[Any, ...]]
