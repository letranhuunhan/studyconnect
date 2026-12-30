import logging
from collections.abc import Callable

from psycopg_pool import ConnectionPool

from app.exceptions import AppError
from app.middlewares.rbac import CurrentUser
from app.modules.room_lifecycle import repository

logger = logging.getLogger(__name__)

WARN_ACTION = "INACTIVITY_WARNING_SENT"
ARCHIVE_ACTION = "AUTO_ARCHIVE_INACTIVE_GROUP"
ADMIN_LIFECYCLE_LINK = "/admin/rooms/lifecycle"
LOCK_ACTION = "LOCK_GROUP"
UNLOCK_ACTION = "UNLOCK_GROUP"
ADMIN_ARCHIVE_ACTION = "ARCHIVE_GROUP"
RESTORE_ACTION = "RESTORE_GROUP"

def _room_link(group_id: str) -> str:
    return f"/rooms/{group_id}"

def _warn_one_group(
    pool: ConnectionPool, group_id: str, warning_days: int, grace_days: int
) -> bool:
    """Cảnh báo một phòng trong 1 transaction; trả True nếu thực sự đã cảnh báo."""
    with pool.connection() as conn:
        group = repository.mark_group_warned(conn, group_id, warning_days)
        if group is None:
            return False
        member_ids = repository.list_active_member_ids(conn, group_id)
        repository.insert_notifications(
            conn,
            member_ids,
            "Phòng học sắp bị lưu trữ",
            f'Phòng "{group["name"]}" đã {warning_days} ngày không có tương tác hợp lệ. '
            f"Nếu tiếp tục không hoạt động thêm {grace_days} ngày, phòng sẽ bị lưu trữ (Archived).",
            _room_link(group_id),
        )
        repository.create_system_audit_log(
            conn,
            WARN_ACTION,
            group_id,
            {"warningDays": warning_days, "notifiedMembers": len(member_ids)},
        )
        return True

def _archive_one_group(
    pool: ConnectionPool, group_id: str, warning_days: int, grace_days: int
) -> bool:
    """Archive một phòng trong 1 transaction; báo Admin phụ trách + thành viên."""
    with pool.connection() as conn:
        group = repository.archive_group_if_still_inactive(
            conn, group_id, warning_days, grace_days
        )
        if group is None:
            return False
        cancelled_requests = repository.cancel_open_join_requests(conn, group_id)
        ended_meetings = repository.end_in_progress_meetings(conn, group_id)
        admin_ids = repository.list_responsible_admin_ids(conn, group["departmentId"])
        # Admin đã nhận thông báo riêng, không gửi trùng thêm thông báo cho thành viên
        member_ids = [
            m for m in repository.list_active_member_ids(conn, group_id) if m not in admin_ids
        ]
        repository.insert_notifications(
            conn,
            admin_ids,
            "Phòng học đã tự động lưu trữ",
            f'Phòng "{group["name"]}" đã chuyển sang Archived do không hoạt động '
            f"{warning_days + grace_days} ngày. Có thể khôi phục trong thời hạn lưu trữ.",
            ADMIN_LIFECYCLE_LINK,
        )
        repository.insert_notifications(
            conn,
            member_ids,
            "Phòng học đã được lưu trữ",
            f'Phòng "{group["name"]}" đã được lưu trữ do không hoạt động. '
            "Liên hệ Admin trường nếu cần khôi phục.",
            _room_link(group_id),
        )
        repository.create_system_audit_log(
            conn,
            ARCHIVE_ACTION,
            group_id,
            {
                "inactiveDays": warning_days + grace_days,
                "notifiedAdmins": len(admin_ids),
                "cancelledJoinRequests": cancelled_requests,
                "endedMeetings": ended_meetings,
            },
        )
        return True

def process_inactive_groups(
    pool: ConnectionPool,
    should_stop: Callable[[], bool] | None = None,
) -> dict[str, int]:
    """BR-12 / OPEN-11: archive phòng quá hạn trước, rồi cảnh báo phòng mới đủ 14 ngày."""
    with pool.connection() as conn:
        warning_days = repository.get_int_config(
            conn, "inactivity_warning_days", repository.DEFAULT_WARNING_DAYS
        )
        grace_days = repository.get_int_config(
            conn, "inactivity_archive_grace_days", repository.DEFAULT_ARCHIVE_GRACE_DAYS
        )
        archive_ids = repository.list_archive_candidate_ids(conn, warning_days, grace_days)
        warn_ids = repository.list_warning_candidate_ids(conn, warning_days)

    summary = {"warnedGroupsCount": 0, "archivedGroupsCount": 0, "failedGroupCount": 0}
    steps: list[tuple[list[str], Callable[..., bool], str]] = [
        (archive_ids, _archive_one_group, "archivedGroupsCount"),
        (warn_ids, _warn_one_group, "warnedGroupsCount"),
    ]
    for group_ids, handler, counter in steps:
        for group_id in group_ids:
            if should_stop is not None and should_stop():
                return summary
            try:
                if handler(pool, group_id, warning_days, grace_days):
                    summary[counter] += 1
            except Exception:
                summary["failedGroupCount"] += 1
                logger.exception("Room lifecycle cron lỗi ở nhóm %s", group_id)
    return summary


def restore_archived_group(
    pool: ConnectionPool, actor_id: str, group_id: str, reason: str
) -> dict[str, str]:
    """[OPEN-12] [AC-09] SchoolAdmin khôi phục phòng Archived trong thời hạn lưu trữ."""
    with pool.connection() as conn:
        retention_days = repository.get_int_config(
            conn, "archived_retention_days", repository.DEFAULT_RETENTION_DAYS
        )
        group = repository.lock_group_for_restore(conn, group_id, retention_days)
        if group is None:
            raise AppError(404, "GROUP_NOT_FOUND", "Không tìm thấy phòng học.")
        if group["status"] != "Archived":
            raise AppError(409, "GROUP_NOT_ARCHIVED", "Chỉ khôi phục được phòng đang Archived.")
        if not group["withinRetention"]:
            raise AppError(
                409,
                "RESTORE_WINDOW_EXPIRED",
                f"Phòng đã quá thời hạn lưu trữ {retention_days} ngày, không thể khôi phục.",
            )
        members = repository.count_active_members(conn, group_id)
        new_status = "Full" if members >= group["maxMembers"] else "Active"
        restored_at = repository.restore_group_status(conn, group_id, new_status)
        repository.create_admin_audit_log(
            conn,
            actor_id,
            RESTORE_ACTION,
            group_id,
            reason,
            {"previousStatus": "Archived", "newStatus": new_status, "activeMembers": members},
        )
        repository.insert_notifications(
            conn,
            repository.list_active_member_ids(conn, group_id),
            "Phòng học đã được khôi phục",
            f'Phòng "{group["name"]}" đã được Admin trường khôi phục. Lý do: {reason}',
            _room_link(group_id),
        )
        return {"groupId": group_id, "status": new_status, "restoredAt": restored_at.isoformat()}


def _ensure_department_scope(actor: CurrentUser, department_id: str | None) -> None:
    """[AC-10, OPEN-08] Chặn DepartmentAdmin thao tác phòng thuộc khoa khác."""
    if actor.is_school_admin():
        return
    if not department_id or not actor.can_manage_department(department_id):
        raise AppError(
            403,
            "DEPARTMENT_SCOPE_FORBIDDEN",
            "Bạn không có quyền thao tác phòng học ngoài phạm vi khoa được phân công.",
        )


def lock_study_group(
    pool: ConnectionPool, actor: CurrentUser, group_id: str, reason: str
) -> dict[str, object]:
    """[FR-GROUP-07, FR-ADMIN-05, AC-10] Khóa phòng Active/Full -> Locked + AuditLog + Notification."""
    with pool.connection() as conn:
        with conn.transaction():
            group = repository.lock_group_for_admin_action(conn, group_id)
            if group is None:
                raise AppError(404, "GROUP_NOT_FOUND", "Không tìm thấy phòng học.")
            _ensure_department_scope(actor, group["departmentId"])
            previous_status = group["status"]
            if previous_status not in ("Active", "Full"):
                raise AppError(
                    409,
                    "GROUP_CANNOT_BE_LOCKED",
                    "Chỉ có thể khóa phòng học đang ở trạng thái Hoạt động (Active) hoặc Đủ chỗ (Full).",
                )
            locked_at = repository.set_group_locked(conn, group_id)
            repository.create_admin_audit_log(
                conn,
                actor.user_id,
                LOCK_ACTION,
                group_id,
                reason,
                {
                    "previousStatus": previous_status,
                    "newStatus": "Locked",
                    "departmentId": group["departmentId"],
                },
            )
            repository.insert_notifications(
                conn,
                repository.list_active_member_ids(conn, group_id),
                "Phòng học đã bị khóa tạm thời",
                f'Phòng "{group["name"]}" đã bị quản trị viên khóa. Lý do: {reason}',
                _room_link(group_id),
            )
            return {
                "groupId": group_id,
                "status": "Locked",
                "lockedAt": locked_at.isoformat() if locked_at else None,
                "lockReason": reason,
            }


def unlock_study_group(
    pool: ConnectionPool, actor: CurrentUser, group_id: str, reason: str | None = None
) -> dict[str, object]:
    """[FR-GROUP-07, FR-ADMIN-05, AC-10] Mở khóa phòng Locked -> Active/Full + AuditLog + Notification."""
    with pool.connection() as conn:
        with conn.transaction():
            group = repository.lock_group_for_admin_action(conn, group_id)
            if group is None:
                raise AppError(404, "GROUP_NOT_FOUND", "Không tìm thấy phòng học.")
            _ensure_department_scope(actor, group["departmentId"])
            if group["status"] != "Locked":
                raise AppError(
                    409,
                    "GROUP_NOT_LOCKED",
                    "Chỉ có thể mở khóa phòng học đang ở trạng thái Bị khóa (Locked).",
                )
            members = repository.count_active_members(conn, group_id)
            new_status = "Full" if members >= group["maxMembers"] else "Active"
            unlocked_at = repository.set_group_unlocked(conn, group_id, new_status)
            repository.create_admin_audit_log(
                conn,
                actor.user_id,
                UNLOCK_ACTION,
                group_id,
                reason,
                {
                    "previousStatus": "Locked",
                    "newStatus": new_status,
                    "activeMembers": members,
                    "departmentId": group["departmentId"],
                },
            )
            note_suffix = f" Ghi chú: {reason}" if reason else ""
            repository.insert_notifications(
                conn,
                repository.list_active_member_ids(conn, group_id),
                "Phòng học đã được mở khóa",
                f'Phòng "{group["name"]}" đã được mở khóa trở lại.{note_suffix}',
                _room_link(group_id),
            )
            return {
                "groupId": group_id,
                "status": new_status,
                "updatedAt": unlocked_at.isoformat() if unlocked_at else None,
            }


def archive_study_group(
    pool: ConnectionPool, actor: CurrentUser, group_id: str, reason: str
) -> dict[str, object]:
    """[FR-GROUP-07, BR-13, AC-09, AC-10] Giải tán/lưu trữ phòng -> Archived (giữ >= 90 ngày)."""
    with pool.connection() as conn:
        with conn.transaction():
            group = repository.lock_group_for_admin_action(conn, group_id)
            if group is None:
                raise AppError(404, "GROUP_NOT_FOUND", "Không tìm thấy phòng học.")
            _ensure_department_scope(actor, group["departmentId"])
            previous_status = group["status"]
            if previous_status not in ("Active", "Full", "Locked"):
                raise AppError(
                    409,
                    "GROUP_CANNOT_BE_ARCHIVED",
                    "Chỉ có thể giải tán/lưu trữ phòng đang Hoạt động, Đủ chỗ hoặc Đang khóa.",
                )
            archived_at = repository.set_group_archived_by_admin(conn, group_id)
            cancelled_requests = repository.cancel_open_join_requests(conn, group_id)
            ended_meetings = repository.end_in_progress_meetings(conn, group_id)
            repository.create_admin_audit_log(
                conn,
                actor.user_id,
                ADMIN_ARCHIVE_ACTION,
                group_id,
                reason,
                {
                    "previousStatus": previous_status,
                    "newStatus": "Archived",
                    "archiveSource": "ADMIN_DISSOLVED",
                    "departmentId": group["departmentId"],
                    "cancelledJoinRequests": cancelled_requests,
                    "endedMeetings": ended_meetings,
                },
            )
            repository.insert_notifications(
                conn,
                repository.list_active_member_ids(conn, group_id),
                "Phòng học đã bị giải tán và lưu trữ",
                f'Phòng "{group["name"]}" đã được quản trị viên chuyển sang trạng thái Lưu trữ (Archived). Lý do: {reason}',
                _room_link(group_id),
            )
            return {
                "groupId": group_id,
                "status": "Archived",
                "archivedAt": archived_at.isoformat() if archived_at else None,
                "archiveReason": reason,
                "archiveSource": "ADMIN_DISSOLVED",
            }
