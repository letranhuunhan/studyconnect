import uuid

from fastapi import APIRouter, Body, Depends, status
from fastapi.concurrency import run_in_threadpool
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.middlewares.rbac import CurrentUser, require_roles
from app.modules.chat.socket_service import evict_all_users_from_room
from app.modules.room_lifecycle import service
from app.modules.room_lifecycle.schemas import (
    LockOrArchiveGroupRequest,
    RestoreGroupRequest,
    UnlockGroupRequest,
)

router = APIRouter(tags=["Admin Room Lifecycle"])


@router.post("/{group_id}/lock", status_code=status.HTTP_200_OK)
async def lock_study_group(
    group_id: uuid.UUID,
    body: LockOrArchiveGroupRequest,
    actor: CurrentUser = Depends(require_roles("SchoolAdmin", "DepartmentAdmin")),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    """[FR-GROUP-07, FR-ADMIN-05, AC-10] Khóa phòng học kèm lý do & thu hồi kết nối thời gian thực."""
    data = await run_in_threadpool(
        service.lock_study_group, pool, actor, str(group_id), body.reason
    )
    await evict_all_users_from_room(str(group_id), reason="GROUP_LOCKED")
    return {"success": True, "message": "Đã khóa phòng học thành công.", "data": data}


@router.post("/{group_id}/unlock", status_code=status.HTTP_200_OK)
def unlock_study_group(
    group_id: uuid.UUID,
    body: UnlockGroupRequest | None = Body(default=None),
    actor: CurrentUser = Depends(require_roles("SchoolAdmin", "DepartmentAdmin")),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    """[FR-GROUP-07, FR-ADMIN-05, AC-10] Mở khóa phòng học đang Locked."""
    reason = body.reason if body is not None else None
    data = service.unlock_study_group(pool, actor, str(group_id), reason)
    return {"success": True, "message": "Đã mở khóa phòng học thành công.", "data": data}


@router.post("/{group_id}/archive", status_code=status.HTTP_200_OK)
async def archive_study_group(
    group_id: uuid.UUID,
    body: LockOrArchiveGroupRequest,
    actor: CurrentUser = Depends(require_roles("SchoolAdmin", "DepartmentAdmin")),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    """[FR-GROUP-07, BR-13, AC-09, AC-10] Giải tán / chuyển phòng sang Archived (>= 90 ngày)."""
    data = await run_in_threadpool(
        service.archive_study_group, pool, actor, str(group_id), body.reason
    )
    await evict_all_users_from_room(str(group_id), reason="GROUP_ARCHIVED")
    return {"success": True, "message": "Đã giải tán và lưu trữ phòng học.", "data": data}


@router.post("/{group_id}/restore", status_code=status.HTTP_200_OK)
def restore_study_group(
    group_id: uuid.UUID,
    body: RestoreGroupRequest,
    actor: CurrentUser = Depends(require_roles("SchoolAdmin")),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    """[OPEN-12, AC-09] Chỉ SchoolAdmin khôi phục phòng Archived trong 90 ngày lưu trữ."""
    data = service.restore_archived_group(pool, actor.user_id, str(group_id), body.reason)
    return {"success": True, "message": "Đã khôi phục phòng học.", "data": data}
