from typing import Literal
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
