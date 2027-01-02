from typing import Any
from uuid import UUID

from fastapi import APIRouter, Body, Depends, status
from fastapi.concurrency import run_in_threadpool
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.modules.auth.dependencies import get_current_user
from app.modules.chat.socket_service import evict_user_from_room
from app.modules.group_members import service
from app.modules.group_members.schemas import (
    LeaveGroupInput,
    LeaveGroupRequest,
    RemoveMemberInput,
    TransferLeadershipInput,
    TransferLeadershipRequest,
    UpdateMemberRoleInput,
    UpdateMemberRoleRequest,
)

router = APIRouter(tags=["Group Members & Leadership"])


@router.get("/{group_id}/members", status_code=status.HTTP_200_OK)
def get_group_members(
    group_id: UUID,
    current_user: dict[str, Any] = Depends(get_current_user),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    data = service.list_group_members(pool, group_id, current_user)
    return {
        "success": True,
        "message": "Lấy danh sách thành viên nhóm thành công.",
        "data": data,
    }


@router.patch("/{group_id}/members/{user_id}/role", status_code=status.HTTP_200_OK)
def update_member_role(
    group_id: UUID,
    user_id: UUID,
    payload: UpdateMemberRoleRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    data = service.update_member_role(
        pool,
        UpdateMemberRoleInput(
            group_id=group_id,
            actor_id=UUID(str(current_user["id"])),
            target_user_id=user_id,
            new_role=payload.group_role,
        ),
    )
    action_label = (
        "Bổ nhiệm Phó nhóm"
        if payload.group_role == "ViceLeader"
        else "Bãi nhiệm Phó nhóm"
    )
    return {
        "success": True,
        "message": f"{action_label} thành công.",
        "data": data,
    }


@router.post("/{group_id}/transfer-leadership", status_code=status.HTTP_200_OK)
def transfer_leadership(
    group_id: UUID,
    payload: TransferLeadershipRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    data = service.transfer_leadership(
        pool,
        TransferLeadershipInput(
            group_id=group_id,
            actor_id=UUID(str(current_user["id"])),
            new_leader_id=payload.new_leader_id,
        ),
    )
    return {
        "success": True,
        "message": "Chuyển giao quyền Trưởng nhóm thành công.",
        "data": data,
    }


@router.post("/{group_id}/leave", status_code=status.HTTP_200_OK)
async def leave_study_group(
    group_id: UUID,
    payload: LeaveGroupRequest | None = Body(default=None),
    current_user: dict[str, Any] = Depends(get_current_user),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    actor_id = UUID(str(current_user["id"]))
    successor_id = payload.successor_id if payload is not None else None
    leave_input = LeaveGroupInput(
        group_id=group_id,
        actor_id=actor_id,
        successor_id=successor_id,
    )
    data = await run_in_threadpool(service.leave_group, pool, leave_input)
    await evict_user_from_room(str(group_id), str(actor_id))
    return {
        "success": True,
        "message": "Rời phòng học và thu hồi quyền truy cập thành công.",
        "data": data,
    }


@router.delete("/{group_id}/members/{user_id}", status_code=status.HTTP_200_OK)
async def remove_group_member(
    group_id: UUID,
    user_id: UUID,
    current_user: dict[str, Any] = Depends(get_current_user),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    actor_id = UUID(str(current_user["id"]))
    data = await run_in_threadpool(
        service.remove_member,
        pool,
        RemoveMemberInput(
            group_id=group_id,
            actor_id=actor_id,
            target_user_id=user_id,
        ),
    )
    await evict_user_from_room(str(group_id), str(user_id))
    return {
        "success": True,
        "message": "Đã trục xuất thành viên khỏi phòng học.",
        "data": data,
    }
