from dataclasses import dataclass
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import AliasChoices, BaseModel, EmailStr, Field, field_validator

from app.middlewares.rbac import CurrentUser

AccountStatusValue = Literal[
    "Pending Verification",
    "Active",
    "Temporarily Suspended",
    "Disabled",
]
TargetAccountStatus = Literal["Active", "Temporarily Suspended", "Disabled"]
SystemRoleFilter = Literal["Student", "Moderator", "DepartmentAdmin", "SchoolAdmin"]
AssignableStaffRole = Literal["DepartmentAdmin", "Moderator"]


def _normalize_optional_str(value: object) -> object:
    if isinstance(value, str):
        return value.strip() or None
    return value


class UpdateUserStatusRequest(BaseModel):
    status: TargetAccountStatus
    reason: Annotated[
        str | None,
        Field(
            default=None,
            max_length=1000,
            validation_alias=AliasChoices("reason", "note"),
        ),
    ] = None

    @field_validator("reason", mode="before")
    @classmethod
    def trim_reason(cls, value: object) -> object:
        return _normalize_optional_str(value)


class CreateStaffUserRequest(BaseModel):
    email: EmailStr
    full_name: Annotated[
        str,
        Field(
            min_length=1,
            max_length=150,
            validation_alias=AliasChoices("full_name", "fullName"),
        ),
    ]
    password: Annotated[str, Field(min_length=8, max_length=72)]
    role: AssignableStaffRole
    department_ids: Annotated[
        list[UUID],
        Field(
            default_factory=list,
            validation_alias=AliasChoices("department_ids", "departmentIds"),
        ),
    ]
    assigned_category: Annotated[
        str | None,
        Field(
            default=None,
            max_length=100,
            validation_alias=AliasChoices("assigned_category", "assignedCategory"),
        ),
    ] = None

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value

    @field_validator("full_name", mode="before")
    @classmethod
    def trim_full_name(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @field_validator("assigned_category", mode="before")
    @classmethod
    def trim_category(cls, value: object) -> object:
        return _normalize_optional_str(value)

    @field_validator("password")
    @classmethod
    def limit_password_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Mật khẩu không được vượt quá 72 byte UTF-8.")
        return value


class UpdateUserRolesRequest(BaseModel):
    role: AssignableStaffRole
    department_ids: Annotated[
        list[UUID],
        Field(
            default_factory=list,
            validation_alias=AliasChoices("department_ids", "departmentIds"),
        ),
    ]
    assigned_category: Annotated[
        str | None,
        Field(
            default=None,
            max_length=100,
            validation_alias=AliasChoices("assigned_category", "assignedCategory"),
        ),
    ] = None
    reason: Annotated[
        str | None,
        Field(
            default=None,
            max_length=1000,
            validation_alias=AliasChoices("reason", "note"),
        ),
    ] = None

    @field_validator("assigned_category", "reason", mode="before")
    @classmethod
    def trim_optional_fields(cls, value: object) -> object:
        return _normalize_optional_str(value)


@dataclass(frozen=True)
class ListUsersFilter:
    q: str | None = None
    status: AccountStatusValue | None = None
    role: SystemRoleFilter | None = None
    department_id: str | None = None
    page: int = 1
    limit: int = 20


@dataclass(frozen=True)
class UserStatusChangeParams:
    user_id: str
    target_status: TargetAccountStatus
    reason: str | None
    actor: CurrentUser


@dataclass(frozen=True)
class RoleScopeUpdateParams:
    user_id: str
    role: AssignableStaffRole
    department_ids: tuple[str, ...]
    assigned_category: str | None
    reason: str | None
    actor: CurrentUser


@dataclass(frozen=True)
class RevokeRoleParams:
    user_id: str
    assignment_id: str
    reason: str | None
    actor: CurrentUser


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
