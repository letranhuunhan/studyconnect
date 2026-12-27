from dataclasses import dataclass
from uuid import UUID

from fastapi import APIRouter, Depends, status
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.middlewares.rbac import CurrentUser, require_group_role
from app.modules.schedule import service
from app.modules.schedule.schemas import (
    CreateMeetingInput,
    CreateMeetingRequest,
    EndMeetingInput,
    UpdateAvailabilityInput,
    UpdateAvailabilityRequest,
)

router = APIRouter(tags=["Schedule & Simulated Meetings"])


@dataclass(frozen=True)
class GroupMemberContext:
    actor: CurrentUser
    pool: ConnectionPool


def get_group_member_context(
    actor: CurrentUser = Depends(require_group_role()),
    pool: ConnectionPool = Depends(get_db_pool),
) -> GroupMemberContext:
    return GroupMemberContext(actor=actor, pool=pool)


@router.get("/{group_id}/availability", status_code=status.HTTP_200_OK)
def get_group_availability(
    group_id: UUID,
    ctx: GroupMemberContext = Depends(get_group_member_context),
) -> dict[str, object]:
    data = service.get_group_availability(ctx.pool, str(group_id))
    return {
        "success": True,
        "message": "Lấy lịch rảnh nhóm thành công.",
        "data": data,
    }


@router.put("/{group_id}/availability/me", status_code=status.HTTP_200_OK)
def update_my_availability(
    group_id: UUID,
    payload: UpdateAvailabilityRequest,
    ctx: GroupMemberContext = Depends(get_group_member_context),
) -> dict[str, object]:
    data = service.update_my_availability(
        ctx.pool,
        UpdateAvailabilityInput(
            group_id=str(group_id),
            actor=ctx.actor,
            slots=payload.slots,
        ),
    )
    message = (
        "Cập nhật lịch rảnh thành công."
        if data["hasChanged"]
        else "Lịch rảnh không có thay đổi so với trước đó."
    )
    return {
        "success": True,
        "message": message,
        "data": data,
    }


@router.get("/{group_id}/meetings/active", status_code=status.HTTP_200_OK)
def get_active_meeting(
    group_id: UUID,
    ctx: GroupMemberContext = Depends(get_group_member_context),
) -> dict[str, object]:
    data = service.get_active_meeting(ctx.pool, str(group_id))
    return {
        "success": True,
        "message": (
            "Lấy phiên họp đang diễn ra thành công."
            if data is not None
            else "Hiện chưa có phiên họp nào đang diễn ra."
        ),
        "data": data,
    }


@router.post("/{group_id}/meetings", status_code=status.HTTP_201_CREATED)
def create_meeting(
    group_id: UUID,
    payload: CreateMeetingRequest,
    ctx: GroupMemberContext = Depends(get_group_member_context),
) -> dict[str, object]:
    data = service.create_meeting(
        ctx.pool,
        CreateMeetingInput(
            group_id=str(group_id),
            actor=ctx.actor,
            title=payload.title,
        ),
    )
    return {
        "success": True,
        "message": "Khởi tạo phiên họp mô phỏng thành công.",
        "data": data,
    }


@router.post("/{group_id}/meetings/{meeting_id}/end", status_code=status.HTTP_200_OK)
def end_meeting(
    group_id: UUID,
    meeting_id: UUID,
    ctx: GroupMemberContext = Depends(get_group_member_context),
) -> dict[str, object]:
    data = service.end_meeting(
        ctx.pool,
        EndMeetingInput(
            group_id=str(group_id),
            meeting_id=str(meeting_id),
            actor=ctx.actor,
        ),
    )
    return {
        "success": True,
        "message": "Kết thúc phiên họp mô phỏng thành công.",
        "data": data,
    }
