from collections import defaultdict
from datetime import time
from typing import Any

from psycopg import Connection
from psycopg_pool import ConnectionPool

from app.exceptions import AppError
from app.modules.contributions.schemas import RecordSignalInput
from app.modules.contributions.service import record_system_signal_in_tx
from app.modules.schedule import repository
from app.modules.schedule.schemas import (
    AvailabilitySlotInput,
    CreateMeetingInput,
    EndMeetingInput,
    MemberSlotRecord,
    NewMeetingData,
    ReplaceUserSlotsData,
    TimeSlotRange,
    UpdateAvailabilityInput,
)

_ACCESSIBLE_GROUP_STATUSES = ("Active", "Full")


def _get_day_sort_order(day_of_week: int) -> int:
    # Sắp xếp chuẩn tuần Việt Nam: Thứ 2 (1) -> Thứ 7 (6) -> Chủ nhật (0)
    return (day_of_week + 6) % 7


def _format_minutes(total_minutes: int) -> str:
    hours, minutes = divmod(total_minutes, 60)
    return f"{hours:02d}:{minutes:02d}"


def _convert_time_to_minutes(value: time) -> int:
    return value.hour * 60 + value.minute


def merge_slot_ranges(slots: list[TimeSlotRange]) -> list[TimeSlotRange]:
    """Chuẩn hóa và gộp các khung giờ chồng lấn hoặc liền kề trong từng ngày."""
    grouped: dict[int, list[TimeSlotRange]] = defaultdict(list)
    for slot in slots:
        grouped[slot.day_of_week].append(slot)

    merged: list[TimeSlotRange] = []
    for day in sorted(grouped.keys(), key=_get_day_sort_order):
        ordered = sorted(grouped[day], key=lambda item: (item.start_minute, item.end_minute))
        current = ordered[0]
        for nxt in ordered[1:]:
            if nxt.start_minute <= current.end_minute:
                current = TimeSlotRange(
                    day_of_week=day,
                    start_minute=current.start_minute,
                    end_minute=max(current.end_minute, nxt.end_minute),
                )
            else:
                merged.append(current)
                current = nxt
        merged.append(current)
    return merged


def _build_day_atomic_segments(
    records: list[MemberSlotRecord],
) -> list[tuple[int, int, tuple[tuple[str, str], ...]]]:
    """Quét sweep-line tạo các đoạn nguyên tử không trùng lặp, khử trùng user_id trong cùng ô."""
    boundaries = sorted(
        {
            minute
            for rec in records
            for minute in (_convert_time_to_minutes(rec.start_time), _convert_time_to_minutes(rec.end_time))
        }
    )
    raw_segments: list[tuple[int, int, tuple[tuple[str, str], ...]]] = []
    for start_min, end_min in zip(boundaries, boundaries[1:]):
        if end_min <= start_min:
            continue
        users_map = {
            rec.user_id: rec.full_name
            for rec in records
            if _convert_time_to_minutes(rec.start_time) <= start_min
            and _convert_time_to_minutes(rec.end_time) >= end_min
        }
        if not users_map:
            continue
        sorted_members = tuple(sorted(users_map.items(), key=lambda pair: (pair[1], pair[0])))
        if raw_segments and raw_segments[-1][1] == start_min and raw_segments[-1][2] == sorted_members:
            prev_start, _, prev_members = raw_segments[-1]
            raw_segments[-1] = (prev_start, end_min, prev_members)
        else:
            raw_segments.append((start_min, end_min, sorted_members))
    return raw_segments


def compute_recommended_slots(
    member_slots: list[MemberSlotRecord],
    total_active_members: int,
) -> list[dict[str, Any]]:
    """[FR-TIME-02..03] Tính các khung giờ đồng hạng đông thành viên rảnh chung nhất."""
    if not member_slots or total_active_members <= 0:
        return []

    by_day: dict[int, list[MemberSlotRecord]] = defaultdict(list)
    for rec in member_slots:
        by_day[rec.day_of_week].append(rec)

    candidates: list[dict[str, Any]] = []
    max_count = 0
    for day in sorted(by_day.keys(), key=_get_day_sort_order):
        for start_min, end_min, members in _build_day_atomic_segments(by_day[day]):
            count = len(members)
            if count > max_count:
                max_count = count
            candidates.append(
                {
                    "dayOfWeek": day,
                    "startTime": _format_minutes(start_min),
                    "endTime": _format_minutes(end_min),
                    "availableCount": count,
                    "availableMembers": [name for _, name in members],
                }
            )

    min_threshold = 2 if total_active_members >= 2 else 1
    if max_count < min_threshold:
        return []
    return [item for item in candidates if item["availableCount"] == max_count]


def _serialize_member_slot(record: MemberSlotRecord) -> dict[str, Any]:
    return {
        "slotId": record.slot_id,
        "userId": record.user_id,
        "fullName": record.full_name,
        "dayOfWeek": record.day_of_week,
        "startTime": _format_minutes(_convert_time_to_minutes(record.start_time)),
        "endTime": _format_minutes(_convert_time_to_minutes(record.end_time)),
    }


def _build_availability_payload(connection: Connection[Any], group_id: str) -> dict[str, Any]:
    total_active = repository.count_active_group_members(connection, group_id)
    records = repository.list_active_group_slots(connection, group_id)
    recommended = compute_recommended_slots(records, total_active)
    return {
        "groupId": group_id,
        "totalActiveMembers": total_active,
        "memberSlots": [_serialize_member_slot(item) for item in records],
        "recommendedSlots": recommended,
    }


def _ensure_locked_group_and_member(
    connection: Connection[Any],
    group_id: str,
    user_id: str,
) -> str:
    status = repository.lock_group_status(connection, group_id)
    if status is None:
        raise AppError(404, "GROUP_NOT_FOUND", "Không tìm thấy phòng học.")
    # [AC-09] [OPEN-12] Chặn thao tác ghi khi phòng không ở trạng thái Active/Full
    if status not in _ACCESSIBLE_GROUP_STATUSES:
        raise AppError(403, "GROUP_NOT_ACCESSIBLE", "Phòng học hiện không khả dụng để truy cập.")
    role = repository.lock_active_membership_role(connection, group_id, user_id)
    if role is None:
        raise AppError(403, "NOT_GROUP_MEMBER", "Bạn không phải thành viên đang hoạt động của nhóm.")
    return role


def _convert_inputs_to_ranges(slots: list[AvailabilitySlotInput]) -> list[TimeSlotRange]:
    return [
        TimeSlotRange(
            day_of_week=item.day_of_week,
            start_minute=_convert_time_to_minutes(item.start_time),
            end_minute=_convert_time_to_minutes(item.end_time),
        )
        for item in slots
    ]


def get_group_availability(pool: ConnectionPool, group_id: str) -> dict[str, Any]:
    """[FR-TIME-01..03] Lấy toàn bộ lịch rảnh nhóm và danh sách khung giờ tối ưu."""
    with pool.connection() as connection:
        return _build_availability_payload(connection, group_id)


def _persist_slot_change(
    connection: Connection[Any],
    data: ReplaceUserSlotsData,
    activity_recorded: bool,
) -> None:
    # Xóa trước khi gọi contributions.record_system_signal_in_tx để db_sched=0,
    # triệt tiêu hoàn toàn bẫy cộng đôi 0 -> 2 kể cả với slot được seed tay
    repository.delete_user_slots(connection, data.group_id, data.user_id)
    if activity_recorded:
        record_system_signal_in_tx(
            connection,
            RecordSignalInput(
                group_id=data.group_id,
                user_id=data.user_id,
                signal_type="schedule_updated",
                delta=1,
                touch_group_activity=True,
            ),
        )
    repository.insert_user_slots(connection, data)


def update_my_availability(
    pool: ConnectionPool,
    payload: UpdateAvailabilityInput,
) -> dict[str, Any]:
    """[FR-TIME-01] [FR-TIME-04] [OPEN-11] Cập nhật lịch rảnh cá nhân và chống spam/cộng đôi."""
    user_id = payload.actor.user_id
    normalized_new = merge_slot_ranges(_convert_inputs_to_ranges(payload.slots))

    with pool.connection() as connection:
        with connection.transaction():
            _ensure_locked_group_and_member(connection, payload.group_id, user_id)
            normalized_old = merge_slot_ranges(
                repository.list_user_slots(connection, payload.group_id, user_id)
            )
            has_changed = normalized_new != normalized_old
            # [OPEN-11] Xóa trắng lịch không được coi là tương tác đóng góp để cày điểm/reset 14 ngày
            activity_recorded = has_changed and len(normalized_new) > 0

            if has_changed:
                _persist_slot_change(
                    connection,
                    ReplaceUserSlotsData(payload.group_id, user_id, normalized_new),
                    activity_recorded,
                )

            snapshot = _build_availability_payload(connection, payload.group_id)
            my_slots = [
                {
                    "slotId": item["slotId"],
                    "dayOfWeek": item["dayOfWeek"],
                    "startTime": item["startTime"],
                    "endTime": item["endTime"],
                }
                for item in snapshot["memberSlots"]
                if item["userId"] == user_id
            ]
            return {
                **snapshot,
                "mySlots": my_slots,
                "hasChanged": has_changed,
                "activityRecorded": activity_recorded,
            }


def get_active_meeting(pool: ConnectionPool, group_id: str) -> dict[str, Any] | None:
    """[FR-CALL-01..03] [AC-12] Lấy phiên họp mô phỏng đang In Progress hoặc None."""
    with pool.connection() as connection:
        return repository.fetch_active_meeting(connection, group_id)


def create_meeting(pool: ConnectionPool, payload: CreateMeetingInput) -> dict[str, Any]:
    """[FR-CALL-01..04] [BR-16] Khởi tạo phiên họp mô phỏng; không reset last_activity_at (OPEN-11)."""
    with pool.connection() as connection:
        with connection.transaction():
            _ensure_locked_group_and_member(connection, payload.group_id, payload.actor.user_id)
            active = repository.fetch_active_meeting(connection, payload.group_id)
            if active is not None:
                raise AppError(
                    409,
                    "MEETING_ALREADY_ACTIVE",
                    "Phòng học hiện đã có một phiên họp đang diễn ra.",
                )
            return repository.insert_meeting(
                connection,
                NewMeetingData(
                    group_id=payload.group_id,
                    created_by=payload.actor.user_id,
                    title=payload.title,
                ),
            )


def end_meeting(pool: ConnectionPool, payload: EndMeetingInput) -> dict[str, Any]:
    """[FR-CALL-02..03] Chỉ người tạo phiên họp hoặc Trưởng nhóm mới được kết thúc phiên."""
    with pool.connection() as connection:
        with connection.transaction():
            caller_role = _ensure_locked_group_and_member(
                connection,
                payload.group_id,
                payload.actor.user_id,
            )
            meeting = repository.lock_meeting_in_group(
                connection,
                payload.group_id,
                payload.meeting_id,
            )
            if meeting is None:
                raise AppError(404, "MEETING_NOT_FOUND", "Không tìm thấy phiên họp trong nhóm.")
            created_by, current_status = meeting
            if created_by != payload.actor.user_id and caller_role != "Leader":
                raise AppError(
                    403,
                    "GROUP_ROLE_FORBIDDEN",
                    "Chỉ người tạo phiên họp hoặc Trưởng nhóm mới được kết thúc cuộc họp.",
                )
            if current_status == "Ended":
                raise AppError(
                    409,
                    "MEETING_ALREADY_ENDED",
                    "Phiên họp này đã kết thúc trước đó.",
                )
            if current_status != "In Progress":
                raise AppError(
                    409,
                    "MEETING_NOT_IN_PROGRESS",
                    "Chỉ có thể kết thúc phiên họp đang diễn ra.",
                )
            return repository.mark_meeting_ended(
                connection,
                payload.group_id,
                payload.meeting_id,
            )
