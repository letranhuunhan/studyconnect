from datetime import datetime, timezone
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator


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
        # bcrypt chỉ nhận tối đa 72 byte UTF-8 (tiếng Việt chiếm 2-3 byte/ký tự)
        if value is not None and len(value.encode("utf-8")) > 72:
            raise ValueError("invite_code không được vượt quá 72 byte UTF-8.")
        return value

    @model_validator(mode="after")
    def validate_business_inputs(self) -> "CreateStudyGroupRequest":
        if self.privacy == "Public":
            # Phòng Public không dùng mã mời: bỏ đi để service không hash/lưu thừa
            self.invite_code = None
        elif not self.invite_code:
            # [FR-GROUP-08] Phòng riêng tư cần mã mời để kiểm tra khi tự động/xin tham gia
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
        # Chuỗi rỗng / toàn khoảng trắng -> None để không tạo điều kiện lọc sai
        if isinstance(value, str):
            cleaned = value.strip()
            return cleaned or None
        return value


class JoinStudyGroupRequest(BaseModel):
    # Chỉ cần khi tham gia phòng Private; phòng Public có thể gửi body rỗng
    invite_code: Annotated[str | None, Field(default=None, max_length=50)] = None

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
        # bcrypt chỉ nhận tối đa 72 byte UTF-8
        if value is not None and len(value.encode("utf-8")) > 72:
            raise ValueError("Mã mời không được vượt quá 72 byte UTF-8.")
        return value
