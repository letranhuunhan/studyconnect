"""[T-25 / FR-FILE-04..07] Truy vấn DB cho bảng file_download_requests."""
from typing import Any

from psycopg import Connection


def get_active_file_for_update(
    connection: Connection[Any], group_id: str, file_id: str
) -> dict[str, Any] | None:
    """Khóa dòng file (FOR UPDATE) để tránh vừa xin tải vừa bị xóa / xin trùng đồng thời."""
    row = connection.execute(
        """
        SELECT owner_id, file_name
        FROM group_files
        WHERE group_id = %s::uuid AND file_id = %s::uuid AND is_deleted = FALSE
        FOR UPDATE
        """,
        (group_id, file_id),
    ).fetchone()
    if row is None:
        return None
    return {"ownerId": str(row[0]), "fileName": str(row[1])}


def has_open_request(connection: Connection[Any], file_id: str, requester_id: str) -> bool:
    """Đã có yêu cầu đang chờ (Pending) hoặc đã được duyệt (Approved) của người này."""
    row = connection.execute(
        """
        SELECT 1 FROM file_download_requests
        WHERE file_id = %s::uuid AND requester_id = %s::uuid
          AND status IN ('Pending', 'Approved')
        LIMIT 1
        """,
        (file_id, requester_id),
    ).fetchone()
    return row is not None


def insert_request(
    connection: Connection[Any], file_id: str, requester_id: str
) -> dict[str, Any]:
    row = connection.execute(
        """
        INSERT INTO file_download_requests (file_id, requester_id, status)
        VALUES (%s::uuid, %s::uuid, 'Pending')
        RETURNING download_req_id, status::text, created_at, updated_at
        """,
        (file_id, requester_id),
    ).fetchone()
    return {
        "downloadReqId": str(row[0]),
        "status": str(row[1]),
        "createdAt": row[2].isoformat(),
        "updatedAt": row[3].isoformat(),
    }


def get_user_basic(connection: Connection[Any], user_id: str) -> dict[str, str]:
    row = connection.execute(
        "SELECT full_name, email FROM users WHERE user_id = %s::uuid", (user_id,)
    ).fetchone()
    return {"fullName": str(row[0]), "email": str(row[1])}


def insert_notification(
    connection: Connection[Any], user_id: str, title: str, body: str, link_url: str | None
) -> None:
    connection.execute(
        "INSERT INTO notifications (user_id, title, body, link_url) VALUES (%s::uuid, %s, %s, %s)",
        (user_id, title, body, link_url),
    )


def _request_to_dict(row: Any) -> dict[str, Any]:
    return {
        "downloadReqId": str(row[0]),
        "groupId": str(row[1]),
        "fileId": str(row[2]),
        "fileName": str(row[3]),
        "ownerId": str(row[4]),
        "requesterId": str(row[5]),
        "requesterName": str(row[6]),
        "requesterEmail": str(row[7]),
        "status": str(row[8]),
        "decidedBy": str(row[9]) if row[9] else None,
        "decidedByName": str(row[10]) if row[10] else None,
        "createdAt": row[11].isoformat(),
        "updatedAt": row[12].isoformat(),
    }


_SELECT_REQUEST = """
    SELECT r.download_req_id, f.group_id, f.file_id, f.file_name, f.owner_id,
           r.requester_id, ru.full_name, ru.email, r.status::text,
           r.decided_by, du.full_name, r.created_at, r.updated_at
    FROM file_download_requests r
    JOIN group_files f ON f.file_id = r.file_id
    JOIN users ru ON ru.user_id = r.requester_id
    LEFT JOIN users du ON du.user_id = r.decided_by
"""


def list_requests(
    connection: Connection[Any], group_id: str, user_id: str, scope: str
) -> list[dict[str, Any]]:
    """scope=owned: yêu cầu xin file CỦA TÔI; scope=requested: yêu cầu TÔI đã gửi."""
    column = "f.owner_id" if scope == "owned" else "r.requester_id"
    rows = connection.execute(
        _SELECT_REQUEST
        + f"""
        WHERE f.group_id = %s::uuid AND f.is_deleted = FALSE AND {column} = %s::uuid
        ORDER BY r.created_at DESC
        """,  # noqa: S608 - `column` chỉ nhận 2 giá trị cố định ở trên
        (group_id, user_id),
    ).fetchall()
    return [_request_to_dict(r) for r in rows]


def get_request_for_update(
    connection: Connection[Any], group_id: str, download_req_id: str
) -> dict[str, Any] | None:
    """Khóa group_files TRƯỚC rồi mới khóa file_download_requests.

    Cùng thứ tự khóa với delete_group_file / create_download_request nên tránh được
    cả TOCTOU (vừa xóa file vừa Approved) lẫn deadlock.
    """
    ref = connection.execute(
        """
        SELECT r.file_id
        FROM file_download_requests r
        JOIN group_files f ON f.file_id = r.file_id
        WHERE r.download_req_id = %s::uuid AND f.group_id = %s::uuid
        """,
        (download_req_id, group_id),
    ).fetchone()
    if ref is None:
        return None
    file_id = str(ref[0])

    locked_file = connection.execute(
        """
        SELECT 1 FROM group_files
        WHERE file_id = %s::uuid AND group_id = %s::uuid AND is_deleted = FALSE
        FOR UPDATE
        """,
        (file_id, group_id),
    ).fetchone()
    if locked_file is None:
        return None  # file đã bị xóa mềm (có thể vừa xong) -> coi như không tồn tại

    row = connection.execute(
        """
        SELECT r.download_req_id, f.file_id, f.file_name, f.owner_id, r.requester_id, r.status::text
        FROM file_download_requests r
        JOIN group_files f ON f.file_id = r.file_id
        WHERE r.download_req_id = %s::uuid
        FOR UPDATE OF r
        """,
        (download_req_id,),
    ).fetchone()
    if row is None:
        return None
    return {
        "downloadReqId": str(row[0]),
        "fileId": str(row[1]),
        "fileName": str(row[2]),
        "ownerId": str(row[3]),
        "requesterId": str(row[4]),
        "status": str(row[5]),
    }


def update_request_status(
    connection: Connection[Any], download_req_id: str, status: str, decided_by: str
) -> dict[str, Any]:
    connection.execute(
        """
        UPDATE file_download_requests
        SET status = %s::download_request_status, decided_by = %s::uuid, updated_at = NOW()
        WHERE download_req_id = %s::uuid
        """,
        (status, decided_by, download_req_id),
    )
    row = connection.execute(
        _SELECT_REQUEST + " WHERE r.download_req_id = %s::uuid", (download_req_id,)
    ).fetchone()
    return _request_to_dict(row)


def get_file_for_download(
    connection: Connection[Any], group_id: str, file_id: str, user_id: str
) -> dict[str, Any] | None:
    row = connection.execute(
        """
        SELECT f.owner_id, f.file_name, f.mime_type, f.storage_key,
               EXISTS (
                   SELECT 1 FROM file_download_requests r
                   WHERE r.file_id = f.file_id AND r.requester_id = %s::uuid
                     AND r.status = 'Approved'
                     AND (r.expires_at IS NULL OR r.expires_at > NOW())
               )
        FROM group_files f
        WHERE f.group_id = %s::uuid AND f.file_id = %s::uuid AND f.is_deleted = FALSE
        """,
        (user_id, group_id, file_id),
    ).fetchone()
    if row is None:
        return None
    return {
        "ownerId": str(row[0]),
        "fileName": str(row[1]),
        "mimeType": str(row[2]),
        "storageKey": str(row[3]),
        "isApproved": bool(row[4]),
    }
