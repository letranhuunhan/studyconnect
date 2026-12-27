"""[T-25 / FR-FILE-04..07] Test luồng yêu cầu & duyệt tải tệp gốc."""
from fastapi.testclient import TestClient
from psycopg_pool import ConnectionPool

from tests.test_documents import SeedData, _auth, _upload, docs_env  # noqa: F401


def _request(client: TestClient, g: str, file_id: str, user_id: str, body: dict | None = None):
    return client.post(
        f"/api/study-groups/{g}/files/{file_id}/download-requests",
        headers=_auth(user_id),
        json=body if body is not None else {},
    )


def test_create_download_request_notifies_owner(docs_env: tuple[TestClient, SeedData]) -> None:  # noqa: F811
    client, seed = docs_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_active_id
    file_id = _upload(client, g, seed.member_id).json()["data"]["fileId"]

    res = _request(client, g, file_id, seed.leader_id, {"reason": "Can de on thi"})
    assert res.status_code == 201, res.text
    data = res.json()["data"]
    assert data["status"] == "Pending" and data["requesterId"] == seed.leader_id
    assert data["ownerId"] == seed.member_id and data["fileId"] == file_id
    assert "storage" not in res.text.lower()

    with pool.connection() as conn:
        n = conn.execute(
            "SELECT title, body FROM notifications WHERE user_id=%s::uuid", (seed.member_id,)
        ).fetchall()
        assert len(n) == 1 and "Can de on thi" in n[0][1]
        a = conn.execute(
            "SELECT COUNT(*) FROM audit_logs WHERE action='FILE_DOWNLOAD_REQUESTED' AND entity_id=%s::uuid",
            (file_id,),
        ).fetchone()
        assert a[0] == 1


def test_create_download_request_rules(docs_env: tuple[TestClient, SeedData]) -> None:  # noqa: F811
    client, seed = docs_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_active_id
    file_id = _upload(client, g, seed.member_id).json()["data"]["fileId"]

    # Chủ file không được tự xin
    r = _request(client, g, file_id, seed.member_id)
    assert r.status_code == 409 and r.json()["errorCode"] == "ALREADY_FILE_OWNER"

    # Không body vẫn được (reason không bắt buộc)
    ok = client.post(
        f"/api/study-groups/{g}/files/{file_id}/download-requests", headers=_auth(seed.leader_id)
    )
    assert ok.status_code == 201

    # Xin trùng khi còn Pending -> 409
    dup = _request(client, g, file_id, seed.leader_id)
    assert dup.status_code == 409 and dup.json()["errorCode"] == "DOWNLOAD_REQUEST_ALREADY_EXISTS"

    # Bị từ chối thì được xin lại
    with pool.connection() as conn:
        conn.execute("UPDATE file_download_requests SET status='Rejected' WHERE file_id=%s::uuid", (file_id,))
    assert _request(client, g, file_id, seed.leader_id).status_code == 201

    # Người ngoài nhóm / đã rời nhóm -> 403; file không tồn tại -> 404; reason quá dài -> 400
    for outsider in (seed.student_id, seed.inactive_member_id):
        r = _request(client, g, file_id, outsider)
        assert r.status_code == 403 and r.json()["errorCode"] == "NOT_GROUP_MEMBER"
    missing = _request(client, g, "00000000-0000-4000-8000-000000000000", seed.leader_id)
    assert missing.status_code == 404 and missing.json()["errorCode"] == "FILE_NOT_FOUND"
    long = _request(client, g, file_id, seed.vice_leader_id, {"reason": "x" * 501})
    assert long.status_code == 400


def test_list_download_requests_by_scope(docs_env: tuple[TestClient, SeedData]) -> None:  # noqa: F811
    client, seed = docs_env
    g = seed.group_active_id
    f_member = _upload(client, g, seed.member_id).json()["data"]["fileId"]
    f_leader = _upload(client, g, seed.leader_id).json()["data"]["fileId"]
    r1 = _request(client, g, f_member, seed.leader_id).json()["data"]["downloadReqId"]
    r2 = _request(client, g, f_leader, seed.member_id).json()["data"]["downloadReqId"]

    def get(user: str, scope: str):
        return client.get(
            f"/api/study-groups/{g}/download-requests?scope={scope}", headers=_auth(user)
        )

    # member là chủ f_member -> thấy yêu cầu của leader; đã gửi r2
    owned = get(seed.member_id, "owned").json()["data"]
    assert [x["downloadReqId"] for x in owned] == [r1]
    assert owned[0]["requesterName"] and owned[0]["fileName"] == "a.png"
    requested = get(seed.member_id, "requested").json()["data"]
    assert [x["downloadReqId"] for x in requested] == [r2]
    # người khác không thấy yêu cầu không liên quan
    assert get(seed.vice_leader_id, "owned").json()["data"] == []
    assert get(seed.vice_leader_id, "requested").json()["data"] == []

    # scope sai/thiếu -> 400; người ngoài nhóm -> 403
    assert get(seed.member_id, "all").status_code == 400
    assert client.get(f"/api/study-groups/{g}/download-requests", headers=_auth(seed.member_id)).status_code == 400
    r = get(seed.student_id, "owned")
    assert r.status_code == 403 and r.json()["errorCode"] == "NOT_GROUP_MEMBER"

    # file bị xóa mềm thì yêu cầu không còn hiện
    assert client.delete(f"/api/study-groups/{g}/files/{f_member}", headers=_auth(seed.member_id)).status_code == 200
    assert get(seed.member_id, "owned").json()["data"] == []


def _decide(client: TestClient, g: str, req_id: str, user_id: str, status: str):
    return client.patch(
        f"/api/study-groups/{g}/download-requests/{req_id}",
        headers=_auth(user_id),
        json={"status": status},
    )


def test_decide_download_request_flow(docs_env: tuple[TestClient, SeedData]) -> None:  # noqa: F811
    client, seed = docs_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_active_id
    file_id = _upload(client, g, seed.member_id).json()["data"]["fileId"]
    req_id = _request(client, g, file_id, seed.leader_id).json()["data"]["downloadReqId"]

    # Không phải chủ file (kể cả Trưởng nhóm) -> 403; người ngoài nhóm -> 403
    r = _decide(client, g, req_id, seed.leader_id, "Approved")
    assert r.status_code == 403 and r.json()["errorCode"] == "FORBIDDEN_DECIDE_DOWNLOAD"
    assert _decide(client, g, req_id, seed.student_id, "Approved").json()["errorCode"] == "NOT_GROUP_MEMBER"

    # Trạng thái sai -> 400; Revoke khi còn Pending -> 409
    assert _decide(client, g, req_id, seed.member_id, "Pending").json()["errorCode"] == "INVALID_DOWNLOAD_STATUS"
    r = _decide(client, g, req_id, seed.member_id, "Revoked")
    assert r.status_code == 409 and r.json()["errorCode"] == "INVALID_STATUS_TRANSITION"

    # Duyệt thành công -> ghi người duyệt, báo người xin, và chặn xóa file (OPEN-01)
    ok = _decide(client, g, req_id, seed.member_id, "Approved")
    assert ok.status_code == 200, ok.text
    d = ok.json()["data"]
    assert d["status"] == "Approved" and d["decidedBy"] == seed.member_id and d["decidedByName"]
    with pool.connection() as conn:
        n = conn.execute("SELECT COUNT(*) FROM notifications WHERE user_id=%s::uuid", (seed.leader_id,)).fetchone()
        assert n[0] == 1
    blocked = client.delete(f"/api/study-groups/{g}/files/{file_id}", headers=_auth(seed.member_id))
    assert blocked.status_code == 409

    # Approved không thể Approved/Rejected lại; thu hồi được
    assert _decide(client, g, req_id, seed.member_id, "Rejected").status_code == 409
    assert _decide(client, g, req_id, seed.member_id, "Revoked").json()["data"]["status"] == "Revoked"

    # Yêu cầu không tồn tại -> 404
    missing = _decide(client, g, "00000000-0000-4000-8000-000000000000", seed.member_id, "Approved")
    assert missing.status_code == 404 and missing.json()["errorCode"] == "DOWNLOAD_REQUEST_NOT_FOUND"


def test_download_original_requires_owner_or_approval(docs_env: tuple[TestClient, SeedData]) -> None:  # noqa: F811
    client, seed = docs_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_active_id
    file_id = _upload(client, g, seed.member_id).json()["data"]["fileId"]
    url = f"/api/study-groups/{g}/files/{file_id}/download"

    # Chủ file tải được, trả attachment, không lộ URL lưu trữ
    own = client.get(url, headers=_auth(seed.member_id))
    assert own.status_code == 200 and own.content
    assert own.headers["content-disposition"].startswith("attachment")
    assert own.headers["cache-control"] == "private, no-store"

    # Chưa xin / đang Pending / bị từ chối -> 403 DOWNLOAD_NOT_APPROVED (DoD T-25)
    r = client.get(url, headers=_auth(seed.leader_id))
    assert r.status_code == 403 and r.json()["errorCode"] == "DOWNLOAD_NOT_APPROVED"
    req_id = _request(client, g, file_id, seed.leader_id).json()["data"]["downloadReqId"]
    assert client.get(url, headers=_auth(seed.leader_id)).status_code == 403
    _decide(client, g, req_id, seed.member_id, "Rejected")
    assert client.get(url, headers=_auth(seed.leader_id)).status_code == 403

    # Được duyệt -> tải được; thu hồi -> 403 lại
    req2 = _request(client, g, file_id, seed.leader_id).json()["data"]["downloadReqId"]
    _decide(client, g, req2, seed.member_id, "Approved")
    assert client.get(url, headers=_auth(seed.leader_id)).status_code == 200
    _decide(client, g, req2, seed.member_id, "Revoked")
    assert client.get(url, headers=_auth(seed.leader_id)).status_code == 403

    # Được duyệt nhưng đã rời nhóm -> mất quyền ngay (OPEN-05)
    req3 = _request(client, g, file_id, seed.leader_id).json()["data"]["downloadReqId"]
    _decide(client, g, req3, seed.member_id, "Approved")
    with pool.connection() as conn:
        conn.execute(
            "UPDATE group_memberships SET is_active=FALSE, left_at=NOW() WHERE group_id=%s::uuid AND user_id=%s::uuid",
            (g, seed.leader_id),
        )
    gone = client.get(url, headers=_auth(seed.leader_id))
    assert gone.status_code == 403 and gone.json()["errorCode"] == "NOT_GROUP_MEMBER"

    # Người ngoài nhóm -> 403; file không tồn tại -> 404; ghi audit lượt tải
    assert client.get(url, headers=_auth(seed.student_id)).status_code == 403
    miss = client.get(f"/api/study-groups/{g}/files/00000000-0000-4000-8000-000000000000/download", headers=_auth(seed.member_id))
    assert miss.status_code == 404
    with pool.connection() as conn:
        n = conn.execute("SELECT COUNT(*) FROM audit_logs WHERE action='FILE_DOWNLOADED' AND entity_id=%s::uuid", (file_id,)).fetchone()
        assert n[0] == 2  # 1 lượt chủ file + 1 lượt được duyệt


def test_my_download_status_in_file_list(docs_env: tuple[TestClient, SeedData]) -> None:  # noqa: F811
    client, seed = docs_env
    g = seed.group_active_id
    file_id = _upload(client, g, seed.member_id).json()["data"]["fileId"]

    def status_of(user: str) -> str:
        items = client.get(f"/api/study-groups/{g}/files", headers=_auth(user)).json()["data"]
        return next(i["myDownloadStatus"] for i in items if i["fileId"] == file_id)

    assert status_of(seed.member_id) == "Owner"
    assert status_of(seed.leader_id) == "None"

    req_id = _request(client, g, file_id, seed.leader_id).json()["data"]["downloadReqId"]
    assert status_of(seed.leader_id) == "Pending"
    assert status_of(seed.vice_leader_id) == "None"  # người khác không bị ảnh hưởng

    _decide(client, g, req_id, seed.member_id, "Approved")
    assert status_of(seed.leader_id) == "Approved"
    _decide(client, g, req_id, seed.member_id, "Revoked")
    assert status_of(seed.leader_id) == "Revoked"

    # Xin lại rồi bị từ chối -> lấy yêu cầu mới nhất
    req2 = _request(client, g, file_id, seed.leader_id).json()["data"]["downloadReqId"]
    assert status_of(seed.leader_id) == "Pending"
    _decide(client, g, req2, seed.member_id, "Rejected")
    assert status_of(seed.leader_id) == "Rejected"


def test_decide_waits_for_concurrent_delete_and_gets_404(docs_env: tuple[TestClient, SeedData]) -> None:  # noqa: F811
    import threading
    import time

    client, seed = docs_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_active_id
    file_id = _upload(client, g, seed.member_id).json()["data"]["fileId"]
    req_id = _request(client, g, file_id, seed.leader_id).json()["data"]["downloadReqId"]

    result: list = []
    with pool.connection() as conn:
        with conn.transaction():
            # Giả lập "đang xóa file": giữ khóa dòng group_files
            conn.execute("SELECT 1 FROM group_files WHERE file_id=%s::uuid FOR UPDATE", (file_id,))
            worker = threading.Thread(
                target=lambda: result.append(_decide(client, g, req_id, seed.member_id, "Approved"))
            )
            worker.start()
            time.sleep(0.7)
            assert worker.is_alive()  # PATCH phải đang chờ khóa, chưa kết thúc
            conn.execute("UPDATE group_files SET is_deleted=TRUE, deleted_at=NOW() WHERE file_id=%s::uuid", (file_id,))
            conn.execute("UPDATE file_download_requests SET status='Expired' WHERE file_id=%s::uuid", (file_id,))
    worker.join(10)
    assert not worker.is_alive()
    assert result[0].status_code == 404 and result[0].json()["errorCode"] == "DOWNLOAD_REQUEST_NOT_FOUND"
    with pool.connection() as conn:
        st = conn.execute("SELECT status::text FROM file_download_requests WHERE file_id=%s::uuid", (file_id,)).fetchone()
        assert st[0] == "Expired"  # không có Approved trên file đã xóa


def test_download_audit_only_after_success_and_expired_approval_blocked(
    docs_env: tuple[TestClient, SeedData], monkeypatch  # noqa: F811
) -> None:
    from app.exceptions import AppError
    from app.modules.documents import storage

    client, seed = docs_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_active_id
    file_id = _upload(client, g, seed.member_id).json()["data"]["fileId"]
    url = f"/api/study-groups/{g}/files/{file_id}/download"

    def audit_count() -> int:
        with pool.connection() as conn:
            return conn.execute(
                "SELECT COUNT(*) FROM audit_logs WHERE action='FILE_DOWNLOADED' AND entity_id=%s::uuid",
                (file_id,),
            ).fetchone()[0]

    # Lỗi lấy file từ storage -> 502 và KHÔNG ghi log tải
    def _fail(key, ext):
        raise AppError(502, "STORAGE_FETCH_FAILED", "loi")

    good = storage.fetch_private_file
    monkeypatch.setattr(storage, "fetch_private_file", _fail)
    assert client.get(url, headers=_auth(seed.member_id)).status_code == 502
    assert audit_count() == 0
    monkeypatch.setattr(storage, "fetch_private_file", good)
    assert client.get(url, headers=_auth(seed.member_id)).status_code == 200
    assert audit_count() == 1

    # Yêu cầu Approved nhưng đã hết hạn (expires_at) -> 403
    req_id = _request(client, g, file_id, seed.leader_id).json()["data"]["downloadReqId"]
    _decide(client, g, req_id, seed.member_id, "Approved")
    assert client.get(url, headers=_auth(seed.leader_id)).status_code == 200
    with pool.connection() as conn:
        conn.execute(
            "UPDATE file_download_requests SET expires_at = NOW() - INTERVAL '1 minute' WHERE download_req_id=%s::uuid",
            (req_id,),
        )
    r = client.get(url, headers=_auth(seed.leader_id))
    assert r.status_code == 403 and r.json()["errorCode"] == "DOWNLOAD_NOT_APPROVED"
