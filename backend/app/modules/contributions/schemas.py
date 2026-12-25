from dataclasses import dataclass
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import AliasChoices, BaseModel, Field, field_validator

from app.middlewares.rbac import CurrentUser

SystemSignalType = Literal["valid_message", "file_uploaded", "schedule_updated"]

ALLOWED_REVIEW_CRITERIA = frozenset({"participation", "sharing", "punctuality"})


def _validate_criteria_detail(value: object) -> object:
    if value is None:
        return None
    if not isinstance(value, dict):
        raise ValueError(
            "criteriaDetail phải là đối tượng JSON gồm các tiêu chí chuẩn (participation, sharing, punctuality)."
        )
    if not value:
        raise ValueError("criteriaDetail không được để rỗng nếu đã truyền vào.")

    normalized: dict[str, int] = {}
    for raw_key, raw_score in value.items():
        if not isinstance(raw_key, str) or not raw_key.strip():
            raise ValueError("Tên tiêu chí trong criteriaDetail không hợp lệ.")
        key = raw_key.strip()
        if key not in ALLOWED_REVIEW_CRITERIA:
            allowed_str = ", ".join(sorted(ALLOWED_REVIEW_CRITERIA))
            raise ValueError(
                f"Tiêu chí '{key}' không hợp lệ. Chỉ chấp nhận các tiêu chí chuẩn: {allowed_str}."
            )
        if isinstance(raw_score, bool) or not isinstance(raw_score, int):
            raise ValueError(f"Điểm của tiêu chí '{key}' phải là số nguyên từ 1 đến 5.")
        if raw_score < 1 or raw_score > 5:
            raise ValueError(f"Điểm của tiêu chí '{key}' phải nằm trong khoảng 1 đến 5.")
        normalized[key] = raw_score
    return normalized


class CreateMemberReviewRequest(BaseModel):
    reviewee_id: Annotated[
        UUID,
        Field(validation_alias=AliasChoices("revieweeId", "reviewee_id")),
    ]
    score: Annotated[int, Field(ge=1, le=5)]
    criteria_detail: Annotated[
        dict[str, int] | None,
        Field(
            default=None,
            validation_alias=AliasChoices("criteriaDetail", "criteria_detail"),
        ),
    ] = None
    comment: Annotated[str | None, Field(default=None, max_length=1000)] = None

    @field_validator("criteria_detail", mode="before")
    @classmethod
    def check_criteria_detail(cls, value: object) -> object:
        return _validate_criteria_detail(value)

    @field_validator("comment", mode="before")
    @classmethod
    def normalize_comment(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip() or None
        return value


class RecordSystemSignalRequest(BaseModel):
    user_id: Annotated[
        UUID,
        Field(validation_alias=AliasChoices("userId", "user_id")),
    ]
    signal_type: Annotated[
        SystemSignalType,
        Field(validation_alias=AliasChoices("signalType", "signal_type")),
    ]
    delta: Annotated[int, Field(default=1, ge=1, le=50)] = 1


@dataclass(frozen=True)
class SubmitReviewInput:
    group_id: str
    reviewer: CurrentUser
    payload: CreateMemberReviewRequest


@dataclass(frozen=True)
class RecordSignalInput:
    group_id: str
    user_id: str
    signal_type: SystemSignalType
    delta: int = 1
    touch_group_activity: bool = True


@dataclass(frozen=True)
class AdminRecordSignalInput:
    group_id: str
    actor: CurrentUser
    payload: RecordSystemSignalRequest


@dataclass(frozen=True)
class MetricCounters:
    valid_messages_cnt: int
    files_uploaded_cnt: int
    schedule_updates_cnt: int
    peer_score: float
    review_count: int


@dataclass(frozen=True)
class MetricUpsertData:
    group_id: str
    user_id: str
    valid_messages_cnt: int
    files_uploaded_cnt: int
    schedule_updates_cnt: int
    system_score: float
    peer_score: float
    final_score: float


@dataclass(frozen=True)
class ReviewUpsertInput:
    group_id: str
    reviewer_id: str
    reviewee_id: str
    score: int
    criteria_detail: dict[str, int] | None
    comment: str | None


@dataclass(frozen=True)
class AuditLogPayload:
    actor_id: str
    action: str
    entity_type: str
    entity_id: str
    reason: str | None = None
    metadata: dict[str, Any] | None = None
