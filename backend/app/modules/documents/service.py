"""
[T-25] Nghiệp vụ Tài liệu nhóm: upload riêng tư, xem trước bảo mật, xóa trong 24h.

Quy tắc chính:
- Mọi thao tác đều yêu cầu là thành viên ACTIVE -> rời nhóm là mất quyền ngay (OPEN-05).
- Không bao giờ trả URL/storage_key ra ngoài (NFR-SEC-03, BR-14).
- Upload = tương tác hợp lệ: reset đồng hồ 14 ngày (OPEN-11) và tính lại điểm đóng góp (T-23).
"""
import json
import logging
from datetime import datetime, timedelta, timezone
from typing import Any

from psycopg_pool import ConnectionPool

from app.exceptions import AppError
from app.middlewares.upload_security import ValidatedUploadFile
from app.modules.contributions import repository as contrib_repository
from app.modules.contributions import service as contrib_service
from app.modules.documents import repository, storage

logger = logging.getLogger(__name__)


def _ensure_active_member(connection: Any, group_id: str, user_id: str) -> None:
    if not repository.is_active_member(connection, group_id, user_id):
        raise AppError(
            403,
            "NOT_GROUP_MEMBER",
            "Bạn không phải thành viên đang hoạt động của phòng học này.",
        )


def _get_file_or_404(connection: Any, group_id: str, file_id: str) -> dict[str, Any]:
    file = repository.get_file(connection, group_id, file_id)
    if file is None:
        raise AppError(404, "FILE_NOT_FOUND", "Không tìm thấy tài liệu.")
    return file


def list_group_files(pool: ConnectionPool, group_id: str, user_id: str) -> list[dict[str, Any]]:
    with pool.connection() as connection:
        _ensure_active_member(connection, group_id, user_id)
        return repository.list_files(connection, group_id)


def upload_group_file(
    pool: ConnectionPool,
    group_id: str,
    user_id: str,
    validated: ValidatedUploadFile,
) -> dict[str, Any]:
    # Kiểm tra quyền TRƯỚC khi tốn công upload lên Cloudinary
    with pool.connection() as connection:
        _ensure_active_member(connection, group_id, user_id)

    storage_key = storage.upload_private_file(validated)

    with pool.connection() as connection:
        with connection.transaction():
            # Kiểm tra lại trong transaction (có thể vừa rời nhóm trong lúc upload)
            _ensure_active_member(connection, group_id, user_id)
            file_id = repository.insert_file(
                connection,
                group_id,
                user_id,
                validated.original_name,
                validated.mime_type,
                validated.size,
                storage_key,
            )
            # KHÔNG gọi record_system_signal_in_tx(file_uploaded) ở đây: số file được
            # đếm từ group_files nên sẽ bị cộng đôi. Chỉ reset hoạt động + tính lại điểm.
            contrib_repository.touch_group_last_activity(connection, group_id)
            contrib_service.sync_member_contribution_in_tx(connection, group_id, user_id)
            return _get_file_or_404(connection, group_id, file_id)


def get_preview(
    pool: ConnectionPool, group_id: str, file_id: str, user_id: str
) -> tuple[bytes, str, str]:
    """Trả (bytes, mime_type, file_name). Controller stream inline, không lộ URL."""
    with pool.connection() as connection:
        _ensure_active_member(connection, group_id, user_id)
        file = _get_file_or_404(connection, group_id, file_id)
        storage_key = repository.get_storage_key(connection, file_id)
    if storage_key is None:
        raise AppError(404, "FILE_NOT_FOUND", "Không tìm thấy tài liệu.")
    content = storage.fetch_private_file(storage_key)
    return content, file["mimeType"], file["fileName"]


def delete_group_file(
    pool: ConnectionPool, group_id: str, file_id: str, user_id: str
) -> None:
    with pool.connection() as connection:
        with connection.transaction():
            _ensure_active_member(connection, group_id, user_id)
            file = _get_file_or_404(connection, group_id, file_id)
            if file["ownerId"] != user_id:
                raise AppError(
                    403, "FILE_FORBIDDEN", "Chỉ người tải lên mới được xóa tài liệu này."
                )
            # Khóa dòng file để tránh vừa xóa vừa được duyệt tải (race)
            connection.execute(
                "SELECT 1 FROM group_files WHERE file_id = %s::uuid FOR UPDATE", (file_id,)
            )
            created_at = datetime.fromisoformat(file["createdAt"])
            window = timedelta(hours=repository.FILE_DELETE_WINDOW_HOURS)
            if datetime.now(timezone.utc) - created_at > window:
                raise AppError(
                    403,
                    "FILE_DELETE_WINDOW_EXPIRED",
                    "Đã quá 24 giờ kể từ lúc tải lên, không thể xóa tài liệu.",
                )
            if repository.has_approved_download(connection, file_id):
                raise AppError(
                    409,
                    "FILE_ALREADY_APPROVED_FOR_DOWNLOAD",
                    "Tài liệu đã được duyệt cho người khác tải, không thể xóa.",
                )
            repository.soft_delete_file(connection, file_id)
            repository.create_audit_log(
                connection,
                user_id,
                "FILE_SOFT_DELETED",
                file_id,
                json.dumps({"groupId": group_id, "fileName": file["fileName"]}),
            )
            contrib_service.sync_member_contribution_in_tx(connection, group_id, user_id)
