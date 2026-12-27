from fastapi import APIRouter, Depends, status
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.middlewares.rbac import CurrentUser, require_roles
from app.modules.room_lifecycle.cron import run_lifecycle_cron_once

router = APIRouter(tags=["Internal Cron"])


@router.post("/check-inactive-groups", status_code=status.HTTP_200_OK)
def check_inactive_groups(
    _: CurrentUser = Depends(require_roles("SchoolAdmin")),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    # [BR-12] [OPEN-11] Endpoint kích hoạt thủ công cho SchoolAdmin/QA, dùng chung advisory lock
    summary = run_lifecycle_cron_once(pool)
    data: dict[str, int] = {
        "warnedGroupsCount": summary["warnedGroupsCount"],
        "archivedGroupsCount": summary["archivedGroupsCount"],
        "failedGroupCount": summary["failedGroupCount"],
    }
    if summary.get("skippedLock"):
        data["skippedLock"] = summary["skippedLock"]
        return {
            "success": True,
            "message": "Tiến trình quét vòng đời phòng đang chạy ở worker khác.",
            "data": data,
        }
    return {
        "success": True,
        "message": "Đã quét các phòng học không hoạt động.",
        "data": data,
    }
