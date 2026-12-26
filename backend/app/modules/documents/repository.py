"""[T-25] Truy vấn DB cho bảng group_files / file_download_requests (không chứa logic nghiệp vụ)."""
from typing import Any

from psycopg import Connection

FILE_DELETE_WINDOW_HOURS = 24  # OPEN-01 (khớp system_configs.file_delete_window_hours)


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
    }


_SELECT_FILE = f"""
    SELECT f.file_id, f.group_id, f.owner_id, u.full_name, f.file_name,
           f.mime_type, f.file_size_bytes, f.created_at,
           (f.created_at + INTERVAL '{FILE_DELETE_WINDOW_HOURS} hours' > NOW()
            AND NOT EXISTS (
                SELECT 1 FROM file_download_requests r
                WHERE r.file_id = f.file_id AND r.status = 'Approved'
            )) AS can_delete
    FROM group_files f
    JOIN users u ON u.user_id = f.owner_id
"""


def is_active_member(connection: Connection[Any], group_id: str, user_id: str) -> bool:
    """OPEN-05: rời nhóm (is_active=FALSE) là mất quyền xem/tải ngay lập tức."""
    row = connection.execute(
        """
        SELECT 1 FROM group_memberships
        WHERE group_id = %s::uuid AND user_id = %s::uuid AND is_active = TRUE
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


def list_files(connection: Connection[Any], group_id: str) -> list[dict[str, Any]]:
    rows = connection.execute(
        _SELECT_FILE
        + " WHERE f.group_id = %s::uuid AND f.is_deleted = FALSE ORDER BY f.created_at DESC",
        (group_id,),
    ).fetchall()
    return [_file_to_dict(r) for r in rows]


def get_file(connection: Connection[Any], group_id: str, file_id: str) -> dict[str, Any] | None:
    row = connection.execute(
        _SELECT_FILE
        + " WHERE f.group_id = %s::uuid AND f.file_id = %s::uuid AND f.is_deleted = FALSE",
        (group_id, file_id),
    ).fetchone()
    return _file_to_dict(row) if row else None


def get_storage_key(connection: Connection[Any], file_id: str) -> str | None:
    row = connection.execute(
        "SELECT storage_key FROM group_files WHERE file_id = %s::uuid", (file_id,)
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
