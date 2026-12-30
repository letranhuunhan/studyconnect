from typing import Annotated

from pydantic import BaseModel, Field, field_validator


class RestoreGroupRequest(BaseModel):
    reason: Annotated[str, Field(min_length=1, max_length=500)]

    @field_validator("reason", mode="before")
    @classmethod
    def trim_reason(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value


class LockOrArchiveGroupRequest(BaseModel):
    """[FR-GROUP-07, FR-ADMIN-05] Khóa hoặc giải tán/lưu trữ phòng bắt buộc lý do."""

    reason: Annotated[str, Field(min_length=3, max_length=1000)]

    @field_validator("reason", mode="before")
    @classmethod
    def trim_reason(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value


class UnlockGroupRequest(BaseModel):
    """[FR-GROUP-07, FR-ADMIN-05] Mở khóa phòng học (ghi chú tùy chọn)."""

    reason: Annotated[str | None, Field(default=None, max_length=1000)]

    @field_validator("reason", mode="before")
    @classmethod
    def trim_reason(cls, value: object) -> object:
        if isinstance(value, str):
            cleaned = value.strip()
            return cleaned if cleaned else None
        return value
