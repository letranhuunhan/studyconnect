import uuid

from fastapi import APIRouter, Depends, status
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.middlewares.rbac import CurrentUser, require_roles
from app.modules.room_lifecycle import service
from app.modules.room_lifecycle.schemas import RestoreGroupRequest

router = APIRouter(tags=["Admin Room Lifecycle"])


@router.post("/{group_id}/restore", status_code=status.HTTP_200_OK)
def restore_study_group(
    group_id: uuid.UUID,
    body: RestoreGroupRequest,
    actor: CurrentUser = Depends(require_roles("SchoolAdmin")),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    # [OPEN-12] [AC-09] Chỉ SchoolAdmin khôi phục phòng Archived trong 90 ngày lưu trữ
    data = service.restore_archived_group(pool, actor.user_id, str(group_id), body.reason)
    return {"success": True, "message": "Đã khôi phục phòng học.", "data": data}
