from datetime import time
from typing import Any

from psycopg import Connection

from app.modules.schedule.schemas import (
    MemberSlotRecord,
    NewMeetingData,
    ReplaceUserSlotsData,
    TimeSlotRange,
)


def _convert_minutes_to_time(total_minutes: int) -> time:
    hours, minutes = divmod(total_minutes, 60)
    return time(hour=hours, minute=minutes)


def lock_group_status(connection: Connection[Any], group_id: str) -> str | None:
    """Khóa dòng study_groups trước group_memberships để đồng nhất lock order với leave_group."""
    row = connection.execute(
        """
        SELECT status::text
        FROM study_groups
        WHERE group_id = %s::uuid
        FOR UPDATE
        """,
        (group_id,),
    ).fetchone()
    return str(row[0]) if row else None


def lock_active_membership_role(
    connection: Connection[Any],
    group_id: str,
    user_id: str,
) -> str | None:
    row = connection.execute(
        """
        SELECT group_role::text
        FROM group_memberships
        WHERE group_id = %s::uuid AND user_id = %s::uuid AND is_active = TRUE
        FOR UPDATE
        """,
        (group_id, user_id),
    ).fetchone()
    return str(row[0]) if row else None


def count_active_group_members(connection: Connection[Any], group_id: str) -> int:
    row = connection.execute(
        """
        SELECT COUNT(*)
        FROM group_memberships gm
        JOIN users u ON u.user_id = gm.user_id
        WHERE gm.group_id = %s::uuid
          AND gm.is_active = TRUE
          AND u.status = 'Active'::account_status
        """,
        (group_id,),
    ).fetchone()
    return int(row[0]) if row else 0


def list_active_group_slots(
    connection: Connection[Any],
    group_id: str,
) -> list[MemberSlotRecord]:
    """[OPEN-05] Chỉ lấy khung giờ rảnh của thành viên đang Active trong nhóm."""
    rows = connection.execute(
        """
        SELECT
            s.slot_id::text,
            s.user_id::text,
            u.full_name,
            s.day_of_week,
            s.start_time,
            s.end_time
        FROM availability_slots s
        JOIN group_memberships gm
          ON gm.group_id = s.group_id
         AND gm.user_id = s.user_id
         AND gm.is_active = TRUE
        JOIN users u
          ON u.user_id = s.user_id
         AND u.status = 'Active'::account_status
        WHERE s.group_id = %s::uuid
        ORDER BY ((s.day_of_week + 6) %% 7) ASC, s.start_time ASC, s.end_time ASC, u.full_name ASC, s.user_id ASC, s.slot_id ASC
        """,
        (group_id,),
    ).fetchall()
    return [
        MemberSlotRecord(
            slot_id=str(row[0]),
            user_id=str(row[1]),
            full_name=str(row[2]),
            day_of_week=int(row[3]),
            start_time=row[4],
            end_time=row[5],
        )
        for row in rows
    ]


def list_user_slots(
    connection: Connection[Any],
    group_id: str,
    user_id: str,
) -> list[TimeSlotRange]:
    rows = connection.execute(
        """
        SELECT day_of_week, start_time, end_time
        FROM availability_slots
        WHERE group_id = %s::uuid AND user_id = %s::uuid
        ORDER BY day_of_week ASC, start_time ASC, end_time ASC
        """,
        (group_id, user_id),
    ).fetchall()
    return [
        TimeSlotRange(
            day_of_week=int(row[0]),
            start_minute=row[1].hour * 60 + row[1].minute,
            end_minute=row[2].hour * 60 + row[2].minute,
        )
        for row in rows
    ]


def delete_user_slots(connection: Connection[Any], group_id: str, user_id: str) -> None:
    connection.execute(
        """
        DELETE FROM availability_slots
        WHERE group_id = %s::uuid AND user_id = %s::uuid
        """,
        (group_id, user_id),
    )


def insert_user_slots(connection: Connection[Any], payload: ReplaceUserSlotsData) -> None:
    if not payload.slots:
        return
    with connection.cursor() as cursor:
        cursor.executemany(
            """
            INSERT INTO availability_slots (
                group_id, user_id, day_of_week, start_time, end_time, updated_at
            )
            VALUES (%s::uuid, %s::uuid, %s, %s, %s, NOW())
            """,
            [
                (
                    payload.group_id,
                    payload.user_id,
                    slot.day_of_week,
                    _convert_minutes_to_time(slot.start_minute),
                    _convert_minutes_to_time(slot.end_minute),
                )
                for slot in payload.slots
            ],
        )


def _serialize_meeting_row(row: tuple[Any, ...]) -> dict[str, Any]:
    return {
        "meetingId": str(row[0]),
        "groupId": str(row[1]),
        "title": str(row[2]),
        "createdBy": str(row[3]),
        "createdByName": str(row[4]),
        "status": str(row[5]),
        "startedAt": row[6].isoformat() if row[6] else None,
        "endedAt": row[7].isoformat() if row[7] else None,
    }


def fetch_active_meeting(
    connection: Connection[Any],
    group_id: str,
) -> dict[str, Any] | None:
    row = connection.execute(
        """
        SELECT
            m.meeting_id::text,
            m.group_id::text,
            m.title,
            m.created_by::text,
            u.full_name,
            m.status::text,
            m.started_at,
            m.ended_at
        FROM simulated_meetings m
        JOIN users u ON u.user_id = m.created_by
        WHERE m.group_id = %s::uuid AND m.status = 'In Progress'::meeting_status
        ORDER BY m.started_at DESC, m.meeting_id DESC
        LIMIT 1
        """,
        (group_id,),
    ).fetchone()
    return _serialize_meeting_row(row) if row else None


def insert_meeting(connection: Connection[Any], payload: NewMeetingData) -> dict[str, Any]:
    row = connection.execute(
        """
        WITH inserted AS (
            INSERT INTO simulated_meetings (group_id, title, created_by, status, started_at)
            VALUES (%s::uuid, %s, %s::uuid, 'In Progress'::meeting_status, NOW())
            RETURNING meeting_id, group_id, title, created_by, status, started_at, ended_at
        )
        SELECT
            i.meeting_id::text,
            i.group_id::text,
            i.title,
            i.created_by::text,
            u.full_name,
            i.status::text,
            i.started_at,
            i.ended_at
        FROM inserted i
        JOIN users u ON u.user_id = i.created_by
        """,
        (payload.group_id, payload.title, payload.created_by),
    ).fetchone()
    if row is None:
        raise RuntimeError("Không thể tạo bản ghi simulated_meetings.")
    return _serialize_meeting_row(row)


def lock_meeting_in_group(
    connection: Connection[Any],
    group_id: str,
    meeting_id: str,
) -> tuple[str, str] | None:
    """Khóa phiên họp theo cả meeting_id và group_id để chống IDOR chéo nhóm."""
    row = connection.execute(
        """
        SELECT created_by::text, status::text
        FROM simulated_meetings
        WHERE meeting_id = %s::uuid AND group_id = %s::uuid
        FOR UPDATE
        """,
        (meeting_id, group_id),
    ).fetchone()
    return (str(row[0]), str(row[1])) if row else None


def mark_meeting_ended(
    connection: Connection[Any],
    group_id: str,
    meeting_id: str,
) -> dict[str, Any]:
    row = connection.execute(
        """
        WITH updated AS (
            UPDATE simulated_meetings
            SET status = 'Ended'::meeting_status, ended_at = NOW()
            WHERE meeting_id = %s::uuid AND group_id = %s::uuid
            RETURNING meeting_id, group_id, title, created_by, status, started_at, ended_at
        )
        SELECT
            u_row.meeting_id::text,
            u_row.group_id::text,
            u_row.title,
            u_row.created_by::text,
            u.full_name,
            u_row.status::text,
            u_row.started_at,
            u_row.ended_at
        FROM updated u_row
        JOIN users u ON u.user_id = u_row.created_by
        """,
        (meeting_id, group_id),
    ).fetchone()
    if row is None:
        raise RuntimeError("Không thể cập nhật trạng thái kết thúc phiên họp.")
    return _serialize_meeting_row(row)
