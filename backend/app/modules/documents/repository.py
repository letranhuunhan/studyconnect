"""[T-25] Truy vấn DB cho bảng group_files / file_download_requests (không chứa logic nghiệp vụ)."""
from typing import Any

from psycopg import Connection

DEFAULT_FILE_DELETE_WINDOW_HOURS = 24  # fallback nếu thiếu system_configs.file_delete_window_hours (OPEN-01)
ACCESSIBLE_GROUP_STATUSES = ("Active", "Full")  # BR-13, AC-09


def _file_to_dict(row: Any) -> dict[str, Any]:
    # KHÔNG đưa storage_key vào dict trả ra ngoài (NFR-SEC-03); service tự lấy riêng khi cần.
    return {
        "fileId": str(row[0]),
        "groupId": str(row[1]),
        "ownerId": str(row[2]),
        "ownerName": str(row[3]),
        "fileName": str(row[4]),
        "mimeType": str(row[5]),
        "fileSizeBytes": int(row[6]),
        "createdAt": row[7].isoformat(),
        "canDelete": bool(row[8]),
        "myDownloadStatus": str(row[9]),
    }


_SELECT_FILE = """
    SELECT f.file_id, f.group_id, f.owner_id, u.full_name, f.file_name,
           f.mime_type, f.file_size_bytes, f.created_at,
           (f.owner_id = %s::uuid
            AND (NOW() - f.created_at) < make_interval(hours => %s)
            AND NOT EXISTS (
                SELECT 1 FROM file_download_requests r
                WHERE r.file_id = f.file_id AND r.status = 'Approved'
            )) AS can_delete,
           CASE WHEN f.owner_id = %s::uuid THEN 'Owner'
                ELSE COALESCE((
                    SELECT r.status::text FROM file_download_requests r
                    WHERE r.file_id = f.file_id AND r.requester_id = %s::uuid
                    ORDER BY r.updated_at DESC, r.created_at DESC LIMIT 1
                ), 'None')
           END AS my_download_status
    FROM group_files f
    JOIN users u ON u.user_id = f.owner_id
"""


def get_group_status(connection: Connection[Any], group_id: str) -> str | None:
    row = connection.execute(
        "SELECT status::text FROM study_groups WHERE group_id = %s::uuid", (group_id,)
    ).fetchone()
    return str(row[0]) if row else None


def get_delete_window_hours(connection: Connection[Any]) -> int:
    """OPEN-01: đọc động từ system_configs, fallback 24 nếu thiếu/sai."""
    row = connection.execute(
        "SELECT config_value FROM system_configs WHERE config_key = 'file_delete_window_hours'"
    ).fetchone()
    try:
        hours = int(row[0]) if row else DEFAULT_FILE_DELETE_WINDOW_HOURS
    except (TypeError, ValueError):
        hours = DEFAULT_FILE_DELETE_WINDOW_HOURS
    return hours if hours > 0 else DEFAULT_FILE_DELETE_WINDOW_HOURS


def is_active_member(connection: Connection[Any], group_id: str, user_id: str) -> bool:
    """OPEN-05: rời nhóm (is_active=FALSE) là mất quyền xem/tải ngay lập tức."""
    row = connection.execute(
        """
        SELECT 1
        FROM group_memberships gm
        JOIN users u ON u.user_id = gm.user_id AND u.status = 'Active'
        WHERE gm.group_id = %s::uuid AND gm.user_id = %s::uuid AND gm.is_active = TRUE
        """,
        (group_id, user_id),
    ).fetchone()
    return row is not None


def insert_file(
    connection: Connection[Any],
    group_id: str,
    owner_id: str,
    file_name: str,
    mime_type: str,
    size: int,
    storage_key: str,
) -> str:
    row = connection.execute(
        """
        INSERT INTO group_files (group_id, owner_id, file_name, mime_type, file_size_bytes, storage_key)
        VALUES (%s::uuid, %s::uuid, %s, %s, %s, %s)
        RETURNING file_id
        """,
        (group_id, owner_id, file_name[:255], mime_type, size, storage_key),
    ).fetchone()
    return str(row[0])


def list_files(
    connection: Connection[Any], group_id: str, viewer_id: str, window_hours: int
) -> list[dict[str, Any]]:
    rows = connection.execute(
        _SELECT_FILE
        + " WHERE f.group_id = %s::uuid AND f.is_deleted = FALSE ORDER BY f.created_at DESC",
        (viewer_id, window_hours, viewer_id, viewer_id, group_id),
    ).fetchall()
    return [_file_to_dict(r) for r in rows]


def get_file(
    connection: Connection[Any],
    group_id: str,
    file_id: str,
    viewer_id: str,
    window_hours: int,
) -> dict[str, Any] | None:
    row = connection.execute(
        _SELECT_FILE
        + " WHERE f.group_id = %s::uuid AND f.file_id = %s::uuid AND f.is_deleted = FALSE",
        (viewer_id, window_hours, viewer_id, viewer_id, group_id, file_id),
    ).fetchone()
    return _file_to_dict(row) if row else None


def lock_file_for_delete(
    connection: Connection[Any],
    group_id: str,
    file_id: str,
    window_hours: int,
) -> dict[str, Any] | None:
    """Khóa bi quan dòng file (FOR UPDATE) và tính hạn xóa bằng đồng hồ PostgreSQL."""
    row = connection.execute(
        """
        SELECT owner_id, file_name, (NOW() - created_at) < make_interval(hours => %s)
        FROM group_files
        WHERE group_id = %s::uuid AND file_id = %s::uuid AND is_deleted = FALSE
        FOR UPDATE
        """,
        (window_hours, group_id, file_id),
    ).fetchone()
    if row is None:
        return None
    return {"ownerId": str(row[0]), "fileName": str(row[1]), "withinWindow": bool(row[2])}


def get_storage_key(connection: Connection[Any], group_id: str, file_id: str) -> str | None:
    row = connection.execute(
        """
        SELECT storage_key FROM group_files
        WHERE file_id = %s::uuid AND group_id = %s::uuid AND is_deleted = FALSE
        """,
        (file_id, group_id),
    ).fetchone()
    return str(row[0]) if row else None


def has_approved_download(connection: Connection[Any], file_id: str) -> bool:
    row = connection.execute(
        "SELECT 1 FROM file_download_requests WHERE file_id = %s::uuid AND status = 'Approved' LIMIT 1",
        (file_id,),
    ).fetchone()
    return row is not None


def soft_delete_file(connection: Connection[Any], file_id: str) -> None:
    """OPEN-01: xóa mềm, giữ metadata cho kiểm duyệt & AuditLog."""
    connection.execute(
        "UPDATE group_files SET is_deleted = TRUE, deleted_at = NOW() WHERE file_id = %s::uuid",
        (file_id,),
    )


def expire_pending_requests(connection: Connection[Any], file_id: str) -> None:
    """Dọn yêu cầu tải còn Pending khi file bị xóa mềm."""
    connection.execute(
        """
        UPDATE file_download_requests
        SET status = 'Expired', updated_at = NOW()
        WHERE file_id = %s::uuid AND status = 'Pending'
        """,
        (file_id,),
    )


def create_audit_log(
    connection: Connection[Any], actor_id: str, action: str, file_id: str, metadata: str
) -> None:
    connection.execute(
        """
        INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, metadata)
        VALUES (%s::uuid, %s, 'group_file', %s::uuid, %s::jsonb)
        """,
        (actor_id, action, file_id, metadata),
    )
