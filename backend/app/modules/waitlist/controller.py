from fastapi import APIRouter, Depends, status
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.middlewares.rbac import CurrentUser, require_roles
from app.modules.waitlist.cron import run_waitlist_cron_once

router = APIRouter(tags=["Internal Cron"])


@router.post("/expire-waitlist-invites", status_code=status.HTTP_200_OK)
def expire_waitlist_invites(
    _: CurrentUser = Depends(require_roles("SchoolAdmin")),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    # [OPEN-02] Endpoint kích hoạt thủ công cho SchoolAdmin/QA demo AC-05, dùng chung advisory lock
    summary = run_waitlist_cron_once(pool)
    data: dict[str, int] = {
        "expiredCount": summary["expiredCount"],
        "newlyInvitedCount": summary["promotedCount"],
        "reopenedGroupsCount": summary["reopenedGroupCount"],
        "failedGroupCount": summary["failedGroupCount"],
    }
    if summary.get("skippedLock"):
        data["skippedLock"] = summary["skippedLock"]
        return {
            "success": True,
            "message": "Tiến trình quét Waitlist đang chạy ở worker khác.",
            "data": data,
        }
    return {
        "success": True,
        "message": "Đã quét danh sách chờ quá hạn 24 giờ.",
        "data": data,
    }
