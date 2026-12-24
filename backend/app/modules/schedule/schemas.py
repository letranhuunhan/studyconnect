from dataclasses import dataclass
from datetime import time
import re
from typing import Annotated

from pydantic import AliasChoices, BaseModel, Field, field_validator, model_validator

from app.middlewares.rbac import CurrentUser

MAX_AVAILABILITY_SLOTS = 336
_TIME_FORMAT_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)(?::00)?$")


def _parse_hhmm_time(raw_value: object) -> time:
    if not isinstance(raw_value, str):
        raise ValueError("Thời gian phải là chuỗi định dạng HH:MM (từ 00:00 đến 23:59).")
    cleaned = raw_value.strip()
    match = _TIME_FORMAT_RE.fullmatch(cleaned)
    if match is None:
        raise ValueError(
            "Thời gian không hợp lệ. Chỉ chấp nhận định dạng HH:MM trong khoảng 00:00–23:59."
        )
    return time(hour=int(match.group(1)), minute=int(match.group(2)))


class AvailabilitySlotInput(BaseModel):
    day_of_week: Annotated[
        int,
        Field(ge=0, le=6, validation_alias=AliasChoices("dayOfWeek", "day_of_week")),
    ]
    start_time: Annotated[
        time,
        Field(validation_alias=AliasChoices("startTime", "start_time")),
    ]
    end_time: Annotated[
        time,
        Field(validation_alias=AliasChoices("endTime", "end_time")),
    ]

    @field_validator("day_of_week", mode="before")
    @classmethod
    def validate_day_of_week_int(cls, value: object) -> object:
        if isinstance(value, bool) or not isinstance(value, int):
            raise ValueError("dayOfWeek phải là số nguyên từ 0 (Chủ nhật) đến 6 (Thứ 7).")
        return value

    @field_validator("start_time", "end_time", mode="before")
    @classmethod
    def validate_time_value(cls, value: object) -> time:
        return _parse_hhmm_time(value)

    @model_validator(mode="after")
    def validate_time_range(self) -> "AvailabilitySlotInput":
        if self.end_time <= self.start_time:
            raise ValueError("Giờ kết thúc (endTime) phải lớn hơn giờ bắt đầu (startTime).")
        return self


class UpdateAvailabilityRequest(BaseModel):
    slots: Annotated[list[AvailabilitySlotInput], Field(max_length=MAX_AVAILABILITY_SLOTS)]


class CreateMeetingRequest(BaseModel):
    title: Annotated[str, Field(min_length=1, max_length=200)]

    @field_validator("title", mode="before")
    @classmethod
    def normalize_title(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value


@dataclass(frozen=True)
class TimeSlotRange:
    day_of_week: int
    start_minute: int
    end_minute: int


@dataclass(frozen=True)
class MemberSlotRecord:
    slot_id: str
    user_id: str
    full_name: str
    day_of_week: int
    start_time: time
    end_time: time


@dataclass(frozen=True)
class UpdateAvailabilityInput:
    group_id: str
    actor: CurrentUser
    slots: list[AvailabilitySlotInput]


@dataclass(frozen=True)
class CreateMeetingInput:
    group_id: str
    actor: CurrentUser
    title: str


@dataclass(frozen=True)
class EndMeetingInput:
    group_id: str
    meeting_id: str
    actor: CurrentUser


@dataclass(frozen=True)
class ReplaceUserSlotsData:
    group_id: str
    user_id: str
    slots: list[TimeSlotRange]


@dataclass(frozen=True)
class NewMeetingData:
    group_id: str
    created_by: str
    title: str
