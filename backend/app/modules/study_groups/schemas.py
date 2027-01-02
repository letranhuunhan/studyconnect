from datetime import datetime, timezone
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AliasChoices, BaseModel, Field, field_validator, model_validator


class CreateStudyGroupRequest(BaseModel):
    name: Annotated[str, Field(min_length=3, max_length=200)]
    description: Annotated[str | None, Field(default=None, max_length=2000)] = None
    subject_name: Annotated[str, Field(min_length=2, max_length=150)]
    group_type: Annotated[str, Field(min_length=2, max_length=50)]
    department_id: UUID | None = None
    major: Annotated[str | None, Field(default=None, max_length=150)] = None
    purpose: Annotated[str, Field(min_length=10, max_length=1000)]
    purpose_committed: bool
    privacy: Literal["Public", "Private"] = "Public"
    invite_code: Annotated[str | None, Field(default=None, min_length=4, max_length=50)] = None
    max_members: Annotated[int, Field(ge=5, le=30)] = 10
    waitlist_limit: Annotated[int | None, Field(default=None, ge=2, le=5)] = None
    require_approval: bool = True
    expires_at: datetime | None = None

    @field_validator("name", "subject_name", "group_type", "purpose", mode="before")
    @classmethod
    def strip_required_strings(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @field_validator("description", "major", "invite_code", mode="before")
    @classmethod
    def strip_optional_strings(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        cleaned = value.strip()
        return cleaned if cleaned else None

    @field_validator("invite_code")
    @classmethod
    def validate_invite_code_bytes(cls, value: str | None) -> str | None:
        if value is not None and len(value.encode("utf-8")) > 72:
            raise ValueError("invite_code không được vượt quá 72 byte UTF-8.")
        return value

    @model_validator(mode="after")
    def validate_business_inputs(self) -> "CreateStudyGroupRequest":
        if self.privacy == "Public":
            self.invite_code = None
        elif not self.invite_code:
            raise ValueError("Phòng Private bắt buộc phải có invite_code (tối thiểu 4 ký tự).")

        if self.expires_at is not None:
            exp = self.expires_at
            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)
            if exp <= datetime.now(timezone.utc):
                raise ValueError("Thời hạn phòng (expires_at) phải ở tương lai.")
            self.expires_at = exp

        return self


class StudyGroupSearchParams(BaseModel):
    q: str | None = None
    subject_name: str | None = None
    department_id: UUID | None = None
    major: str | None = None
    group_type: str | None = None
    privacy: Literal["Public", "Private"] | None = None
    page: Annotated[int, Field(ge=1)] = 1
    limit: Annotated[int, Field(ge=1, le=50)] = 12

    @field_validator("q", "subject_name", "major", "group_type", mode="before")
    @classmethod
    def strip_search_strings(cls, value: object) -> object:
        if isinstance(value, str):
            cleaned = value.strip()
            return cleaned or None
        return value


class JoinStudyGroupRequest(BaseModel):
    # [P1-5] Nhận cả snake_case (invite_code) lẫn camelCase (inviteCode) theo Contract PR #23
    invite_code: Annotated[
        str | None,
        Field(
            default=None,
            max_length=50,
            validation_alias=AliasChoices("invite_code", "inviteCode"),
        ),
    ] = None

    @field_validator("invite_code", mode="before")
    @classmethod
    def strip_invite_code(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        cleaned = value.strip()
        return cleaned if cleaned else None

    @field_validator("invite_code")
    @classmethod
    def validate_invite_code_bytes(cls, value: str | None) -> str | None:
        if value is not None and len(value.encode("utf-8")) > 72:
            raise ValueError("Mật khẩu không được vượt quá 72 byte UTF-8.")
        return value


class UpdateStudyGroupRequest(BaseModel):
    description: Annotated[str | None, Field(default=None, max_length=2000)] = None
    purpose: Annotated[str | None, Field(default=None, min_length=10, max_length=1000)] = None
    require_approval: Annotated[
        bool | None,
        Field(default=None, validation_alias=AliasChoices("require_approval", "requireApproval")),
    ] = None
    invite_code: Annotated[
        str | None,
        Field(default=None, min_length=4, max_length=50, validation_alias=AliasChoices("invite_code", "inviteCode")),
    ] = None
    expires_at: Annotated[
        datetime | None,
        Field(default=None, validation_alias=AliasChoices("expires_at", "expiresAt")),
    ] = None

    @field_validator("description", "purpose", "invite_code", mode="before")
    @classmethod
    def strip_optional_text(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        cleaned = value.strip()
        return cleaned if cleaned else None

    @field_validator("invite_code")
    @classmethod
    def validate_invite_code_bytes(cls, value: str | None) -> str | None:
        if value is not None and len(value.encode("utf-8")) > 72:
            raise ValueError("Mật khẩu không được vượt quá 72 byte UTF-8.")
        return value

    @field_validator("expires_at")
    @classmethod
    def validate_future_expiry(cls, value: datetime | None) -> datetime | None:
        if value is None:
            return None
        exp = value if value.tzinfo is not None else value.replace(tzinfo=timezone.utc)
        if exp <= datetime.now(timezone.utc):
            raise ValueError("Thời hạn phòng (expires_at) phải ở tương lai.")
        return exp


class RejectJoinRequestPayload(BaseModel):
    reason: Annotated[str | None, Field(default=None, max_length=500)] = None

    @field_validator("reason", mode="before")
    @classmethod
    def strip_reason(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        cleaned = value.strip()
        return cleaned if cleaned else None