from collections.abc import Callable
from dataclasses import dataclass
import logging
from typing import Any

from psycopg import Connection
from psycopg_pool import ConnectionPool

from app.modules.notifications.repository import create_notification
from app.modules.notifications.schemas import NotificationCreateInput
from app.modules.waitlist import repository

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class WaitlistGroupContext:
    group_id: str
    group_name: str
    group_status: str
    max_members: int
    hold_hours: int
    max_active_groups: int


def _load_group_context(
    connection: Connection[Any],
    group_id: str,
) -> WaitlistGroupContext | None:
    group = repository.get_group_for_waitlist_update(connection, group_id)
    if group is None:
        return None
    return WaitlistGroupContext(
        group_id=group["groupId"],
        group_name=group["name"],
        group_status=group["status"],
        max_members=group["maxMembers"],
        hold_hours=repository.get_int_config(connection, "waitlist_hold_hours", 24),
        max_active_groups=repository.get_int_config(connection, "max_active_groups_per_student", 10),
    )


def _notify_expired_offer(
    connection: Connection[Any],
    ctx: WaitlistGroupContext,
    user_id: str,
) -> None:
    create_notification(
        connection,
        NotificationCreateInput(
            user_id=user_id,
            title="Lời mời giữ chỗ đã hết hạn",
            body=(
                f"Lời mời tham gia phòng học '{ctx.group_name}' "
                f"đã hết hạn sau {ctx.hold_hours} giờ không phản hồi."
            ),
            link_url=f"/groups/{ctx.group_id}",
        ),
    )


def _check_candidate_ineligible_reason(
    connection: Connection[Any],
    ctx: WaitlistGroupContext,
    candidate: tuple[str, str, str],
) -> str | None:
    _, user_id, account_status = candidate
    if account_status != "Active":
        return "Tài khoản của bạn hiện không ở trạng thái hoạt động."
    if repository.is_active_group_member(connection, ctx.group_id, user_id):
        return "Bạn đã là thành viên của phòng học này."
    if repository.has_active_waitlist_offer(connection, ctx.group_id, user_id):
        return "Bạn đang có một lời mời giữ chỗ còn hiệu lực tại phòng này."

    # [BR-03] Kiểm tra trần số nhóm trước khi mời giữ chỗ từ Waitlist
    if repository.count_user_active_groups(connection, user_id) >= ctx.max_active_groups:
        return f"Bạn đã đạt giới hạn tối đa {ctx.max_active_groups} nhóm đang hoạt động."
    return None


def _try_promote_one_candidate(
    connection: Connection[Any],
    ctx: WaitlistGroupContext,
) -> tuple[bool, str | None]:
    """Xét ứng viên kế tiếp trong hàng đợi; trả về (đã_hết_hàng_đợi, promoted_request_id)."""
    candidate = repository.pop_next_waitlist_candidate(connection, ctx.group_id)
    if candidate is None:
        return True, None

    request_id, user_id, _ = candidate
    ineligible_reason = _check_candidate_ineligible_reason(connection, ctx, candidate)
    if ineligible_reason is not None:
        repository.mark_waitlist_request_cancelled(connection, request_id)
        create_notification(
            connection,
            NotificationCreateInput(
                user_id=user_id,
                title="Yêu cầu chờ tham gia nhóm đã bị hủy",
                body=f"Không thể giữ chỗ tại phòng '{ctx.group_name}': {ineligible_reason}",
                link_url=f"/groups/{ctx.group_id}",
            ),
        )
        return False, None

    repository.assign_waitlist_slot_offer(connection, request_id, ctx.hold_hours)
    create_notification(
        connection,
        NotificationCreateInput(
            user_id=user_id,
            title="Lời mời giữ chỗ phòng học",
            body=(
                f"Phòng học '{ctx.group_name}' vừa có chỗ trống. "
                f"Vui lòng xác nhận tham gia trong vòng {ctx.hold_hours} giờ."
            ),
            link_url=f"/groups/{ctx.group_id}",
        ),
    )
    return False, request_id


def _reconcile_group_waitlist_slots(
    connection: Connection[Any],
    ctx: WaitlistGroupContext,
) -> dict[str, Any]:
    # [OPEN-02] Chỉ mời tiếp hoặc đồng bộ Active/Full khi phòng đang Active hoặc Full
    if ctx.group_status not in ("Active", "Full"):
        return {"promotedRequestId": None, "promotedCount": 0, "reopened": False}

    active_members, active_offers = repository.get_group_capacity_counts(connection, ctx.group_id)
    available_slots = ctx.max_members - active_members - active_offers
    promoted_ids: list[str] = []

    while available_slots > 0:
        queue_empty, promoted_id = _try_promote_one_candidate(connection, ctx)
        if queue_empty:
            break
        if promoted_id is not None:
            promoted_ids.append(promoted_id)
            available_slots -= 1

    repository.recompress_waitlist_positions(connection, ctx.group_id)

    reopened = False
    if ctx.group_status == "Full" and available_slots > 0:
        reopened = repository.update_group_waitlist_status(connection, ctx.group_id, "Active")
    elif ctx.group_status == "Active" and available_slots <= 0:
        repository.update_group_waitlist_status(connection, ctx.group_id, "Full")

    return {
        "promotedRequestId": promoted_ids[0] if promoted_ids else None,
        "promotedCount": len(promoted_ids),
        "reopened": reopened,
    }


def _expire_and_reconcile_locked_group(
    connection: Connection[Any],
    ctx: WaitlistGroupContext,
    *,
    skip_reconcile_if_none_expired: bool,
) -> dict[str, Any]:
    expired_rows = repository.expire_overdue_offers_for_group(connection, ctx.group_id)
    for _, expired_user_id in expired_rows:
        _notify_expired_offer(connection, ctx, expired_user_id)

    if skip_reconcile_if_none_expired and not expired_rows:
        return {"expiredCount": 0, "promotedRequestId": None, "promotedCount": 0, "reopened": False}

    reconcile_result = _reconcile_group_waitlist_slots(connection, ctx)
    return {
        "expiredCount": len(expired_rows),
        **reconcile_result,
    }


def offer_next_waitlist_slot(
    connection: Connection[Any],
    group_id: str,
) -> dict[str, Any]:
    """Hàm dùng chung cho T-15/T-17 khi có thành viên rời phòng: dọn offer quá hạn, mời tiếp hoặc mở lại Active."""
    ctx = _load_group_context(connection, group_id)
    if ctx is None:
        return {"expiredCount": 0, "promotedRequestId": None, "promotedCount": 0, "reopened": False}
    return _expire_and_reconcile_locked_group(
        connection,
        ctx,
        skip_reconcile_if_none_expired=False,
    )


def _process_single_group_expirations(
    pool: ConnectionPool,
    group_id: str,
) -> tuple[int, int, bool]:
    # [NFR-REL-01] Khóa dòng phòng theo từng transaction độc lập để tránh race condition giữ chỗ
    with pool.connection() as connection:
        with connection.transaction():
            ctx = _load_group_context(connection, group_id)
            if ctx is None:
                return 0, 0, False
            result = _expire_and_reconcile_locked_group(
                connection,
                ctx,
                skip_reconcile_if_none_expired=True,
            )
            return int(result["expiredCount"]), int(result["promotedCount"]), bool(result["reopened"])


def process_expired_waitlist_offers(
    pool: ConnectionPool,
    should_stop: Callable[[], bool] | None = None,
) -> dict[str, int]:
    """Quét toàn bộ lời mời giữ chỗ quá hạn 24h, chuyển Expired và mời người kế tiếp."""
    with pool.connection() as connection:
        group_ids = repository.list_group_ids_with_expired_offers(connection)

    summary = {"expiredCount": 0, "promotedCount": 0, "reopenedGroupCount": 0, "failedGroupCount": 0}
    for group_id in group_ids:
        if should_stop is not None and should_stop():
            break
        try:
            exp_cnt, prom_cnt, reopened = _process_single_group_expirations(pool, group_id)
            summary["expiredCount"] += exp_cnt
            summary["promotedCount"] += prom_cnt
            if reopened:
                summary["reopenedGroupCount"] += 1
        except Exception:
            summary["failedGroupCount"] += 1
            logger.exception("Lỗi xử lý Waitlist quá hạn cho phòng %s.", group_id)

    return summary
