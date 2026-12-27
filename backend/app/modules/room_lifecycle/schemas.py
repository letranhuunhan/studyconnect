from typing import Annotated

from pydantic import BaseModel, Field, field_validator


class RestoreGroupRequest(BaseModel):
    reason: Annotated[str, Field(min_length=1, max_length=500)]

    @field_validator("reason", mode="before")
    @classmethod
    def trim_reason(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value
