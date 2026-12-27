"""[T-25] Test API Tài liệu: upload private, xem trước bảo mật, xóa 24h, thu hồi khi rời nhóm."""
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager
import time

from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg_pool import ConnectionPool
import pytest

from app.config.db import check_database_connection, create_pool
from app.config.env import settings
from app.middlewares.error_handler import register_error_handlers
from app.modules.documents import storage
from app.modules.documents.routes import router as documents_router
from tests.conftest import SeedData, _cleanup_seed_data, _insert_seed_data, make_hs256_jwt

PNG_BYTES = b"\x89PNG\r\n\x1a\n" + b"fake-image-data" * 10
DELETED_KEYS: list[str] = []


@asynccontextmanager
async def _lifespan(app: FastAPI) -> AsyncIterator[None]:
    pool: ConnectionPool = create_pool()
    try:
        check_database_connection(pool)
        app.state.db_pool = pool
        yield
    finally:
        pool.close()


def _build_app() -> FastAPI:
    app = FastAPI(title="Documents Test", lifespan=_lifespan)
    register_error_handlers(app)
    app.include_router(documents_router, prefix="/api/study-groups")
    return app


def _auth(user_id: str) -> dict[str, str]:
    secret = settings.jwt_secret or settings.jwt_secret_key
    token = make_hs256_jwt({"sub": user_id, "exp": int(time.time()) + 3600}, secret)
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def docs_env(monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[TestClient, SeedData]]:
    # Không gọi Cloudinary thật trong test
    monkeypatch.setattr(
        storage, "upload_private_file", lambda v: f"image:test/{v.random_id}"
    )
    monkeypatch.setattr(storage, "fetch_private_file", lambda key, ext: PNG_BYTES)
    monkeypatch.setattr(storage, "delete_private_file", lambda key: DELETED_KEYS.append(key))
    DELETED_KEYS.clear()
    with TestClient(_build_app()) as client:
        seed = _insert_seed_data(client)
        pool: ConnectionPool = client.app.state.db_pool
        try:
            yield client, seed
        finally:
            with pool.connection() as conn:
                with conn.transaction():
                    conn.execute(
                        "DELETE FROM contribution_metrics WHERE group_id = ANY(%s::uuid[])",
                        (seed.all_group_ids,),
                    )
                    conn.execute(
                        "DELETE FROM group_files WHERE group_id = ANY(%s::uuid[])",
                        (seed.all_group_ids,),
                    )
            _cleanup_seed_data(client, seed)


def _upload(client: TestClient, group_id: str, user_id: str, name: str = "a.png"):
    return client.post(
        f"/api/study-groups/{group_id}/files",
        headers=_auth(user_id),
        files={"file": (name, PNG_BYTES, "image/png")},
    )


def test_upload_list_preview_hide_storage_and_count_once(
    docs_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = docs_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_active_id

    res = _upload(client, g, seed.member_id)
    assert res.status_code == 201, res.text
    data = res.json()["data"]
    assert data["fileName"] == "a.png" and data["canDelete"] is True
    # Không lộ URL/khóa lưu trữ
    assert "storage" not in res.text.lower() and "cloudinary" not in res.text.lower()
    file_id = data["fileId"]

    listed = client.get(f"/api/study-groups/{g}/files", headers=_auth(seed.leader_id))
    assert listed.status_code == 200
    assert [f["fileId"] for f in listed.json()["data"]] == [file_id]
    assert "storage" not in listed.text.lower()

    prev = client.get(f"/api/study-groups/{g}/files/{file_id}/preview", headers=_auth(seed.leader_id))
    assert prev.status_code == 200
    assert prev.content == PNG_BYTES
    assert prev.headers["content-type"] == "image/png"
    assert prev.headers["content-disposition"].startswith("inline")
    assert prev.headers["cache-control"] == "private, no-store"

    # Đếm đóng góp đúng 1 (không cộng đôi) và reset hoạt động nhóm
    with pool.connection() as conn:
        cnt = conn.execute(
            "SELECT files_uploaded_cnt FROM contribution_metrics WHERE group_id=%s::uuid AND user_id=%s::uuid",
            (g, seed.member_id),
        ).fetchone()
        assert cnt is not None and cnt[0] == 1
        audit = conn.execute(
            "SELECT COUNT(*) FROM audit_logs WHERE action='FILE_UPLOADED' AND entity_id=%s::uuid",
            (file_id,),
        ).fetchone()
        assert audit[0] == 1


def test_non_member_and_left_member_have_no_access(
    docs_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = docs_env
    g = seed.group_active_id
    file_id = _upload(client, g, seed.member_id).json()["data"]["fileId"]

    for outsider in (seed.student_id, seed.inactive_member_id):
        assert client.get(f"/api/study-groups/{g}/files", headers=_auth(outsider)).status_code == 403
        r = client.get(f"/api/study-groups/{g}/files/{file_id}/preview", headers=_auth(outsider))
        assert r.status_code == 403 and r.json()["errorCode"] == "NOT_GROUP_MEMBER"
        assert _upload(client, g, outsider).status_code == 403
        assert client.delete(f"/api/study-groups/{g}/files/{file_id}", headers=_auth(outsider)).status_code == 403

    # Không token -> 401
    assert client.get(f"/api/study-groups/{g}/files/{file_id}/preview").status_code in (401, 403)

    # Rời nhóm ngay -> mất quyền xem ngay (OPEN-05)
    pool: ConnectionPool = client.app.state.db_pool
    ok = client.get(f"/api/study-groups/{g}/files/{file_id}/preview", headers=_auth(seed.leader_id))
    assert ok.status_code == 200
    with pool.connection() as conn:
        conn.execute(
            "UPDATE group_memberships SET is_active=FALSE, left_at=NOW() WHERE group_id=%s::uuid AND user_id=%s::uuid",
            (g, seed.leader_id),
        )
    gone = client.get(f"/api/study-groups/{g}/files/{file_id}/preview", headers=_auth(seed.leader_id))
    assert gone.status_code == 403


def test_delete_rules_owner_24h_and_approved_download(
    docs_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = docs_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_active_id

    # Người khác không được xóa
    f1 = _upload(client, g, seed.member_id).json()["data"]["fileId"]
    r = client.delete(f"/api/study-groups/{g}/files/{f1}", headers=_auth(seed.leader_id))
    assert r.status_code == 403 and r.json()["errorCode"] == "NOT_FILE_OWNER"

    # Chủ file xóa trong 24h -> xóa mềm, biến mất khỏi danh sách và preview 404
    r = client.delete(f"/api/study-groups/{g}/files/{f1}", headers=_auth(seed.member_id))
    assert r.status_code == 200
    assert client.get(f"/api/study-groups/{g}/files", headers=_auth(seed.member_id)).json()["data"] == []
    assert client.get(f"/api/study-groups/{g}/files/{f1}/preview", headers=_auth(seed.member_id)).status_code == 404
    with pool.connection() as conn:
        row = conn.execute("SELECT is_deleted, deleted_at FROM group_files WHERE file_id=%s::uuid", (f1,)).fetchone()
        assert row[0] is True and row[1] is not None  # metadata còn giữ
        cnt = conn.execute(
            "SELECT files_uploaded_cnt FROM contribution_metrics WHERE group_id=%s::uuid AND user_id=%s::uuid",
            (g, seed.member_id),
        ).fetchone()
        assert cnt[0] == 0

    # Quá 24h -> 403 FILE_DELETE_WINDOW_EXPIRED
    f2 = _upload(client, g, seed.member_id).json()["data"]["fileId"]
    with pool.connection() as conn:
        conn.execute("UPDATE group_files SET created_at = NOW() - INTERVAL '25 hours' WHERE file_id=%s::uuid", (f2,))
    r = client.delete(f"/api/study-groups/{g}/files/{f2}", headers=_auth(seed.member_id))
    assert r.status_code == 403 and r.json()["errorCode"] == "FILE_DELETE_WINDOW_EXPIRED"

    # Đã có người được duyệt tải -> 409
    f3 = _upload(client, g, seed.member_id).json()["data"]["fileId"]
    with pool.connection() as conn:
        conn.execute(
            "INSERT INTO file_download_requests (file_id, requester_id, status) VALUES (%s::uuid, %s::uuid, 'Approved')",
            (f3, seed.leader_id),
        )
    r = client.delete(f"/api/study-groups/{g}/files/{f3}", headers=_auth(seed.member_id))
    assert r.status_code == 409 and r.json()["errorCode"] == "FILE_ALREADY_APPROVED_FOR_DOWNLOAD"


def test_upload_rejects_bad_files(docs_env: tuple[TestClient, SeedData]) -> None:
    client, seed = docs_env
    g = seed.group_active_id
    fake = client.post(
        f"/api/study-groups/{g}/files",
        headers=_auth(seed.member_id),
        files={"file": ("evil.png", b"not a png", "image/png")},
    )
    assert fake.status_code == 400
    exe = client.post(
        f"/api/study-groups/{g}/files",
        headers=_auth(seed.member_id),
        files={"file": ("x.exe", b"MZ", "application/octet-stream")},
    )
    assert exe.status_code == 400
    big = client.post(
        f"/api/study-groups/{g}/files",
        headers=_auth(seed.member_id),
        files={"file": ("big.png", PNG_BYTES + b"0" * (5 * 1024 * 1024), "image/png")},
    )
    assert big.status_code == 413


def test_locked_archived_and_missing_group_are_blocked(
    docs_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = docs_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_active_id
    file_id = _upload(client, g, seed.member_id).json()["data"]["fileId"]
    for status_name in ("Locked", "Archived"):
        with pool.connection() as conn:
            conn.execute(
                "UPDATE study_groups SET status=%s::group_status WHERE group_id=%s::uuid",
                (status_name, g),
            )
        for call in (
            lambda: client.get(f"/api/study-groups/{g}/files", headers=_auth(seed.member_id)),
            lambda: client.get(f"/api/study-groups/{g}/files/{file_id}/preview", headers=_auth(seed.member_id)),
            lambda: client.delete(f"/api/study-groups/{g}/files/{file_id}", headers=_auth(seed.member_id)),
            lambda: client.get(f"/api/study-groups/{g}/files/{file_id}/download", headers=_auth(seed.member_id)),
            lambda: client.get(f"/api/study-groups/{g}/download-requests?scope=owned", headers=_auth(seed.member_id)),
            lambda: _upload(client, g, seed.member_id),
        ):
            r = call()
            assert r.status_code == 403 and r.json()["errorCode"] == "GROUP_NOT_ACCESSIBLE"
    missing = client.get(
        "/api/study-groups/00000000-0000-4000-8000-000000000000/files",
        headers=_auth(seed.member_id),
    )
    assert missing.status_code == 404 and missing.json()["errorCode"] == "GROUP_NOT_FOUND"


def test_can_delete_only_true_for_owner(docs_env: tuple[TestClient, SeedData]) -> None:
    client, seed = docs_env
    g = seed.group_active_id
    file_id = _upload(client, g, seed.member_id).json()["data"]["fileId"]
    mine = client.get(f"/api/study-groups/{g}/files", headers=_auth(seed.member_id)).json()["data"]
    other = client.get(f"/api/study-groups/{g}/files", headers=_auth(seed.leader_id)).json()["data"]
    assert [f["fileId"] for f in mine] == [file_id] and mine[0]["canDelete"] is True
    assert other[0]["canDelete"] is False


def test_delete_window_is_read_from_config(
    docs_env: tuple[TestClient, SeedData], monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.modules.documents import repository

    client, seed = docs_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_active_id
    file_id = _upload(client, g, seed.member_id).json()["data"]["fileId"]
    with pool.connection() as conn:
        conn.execute(
            "UPDATE group_files SET created_at = NOW() - INTERVAL '3 hours' WHERE file_id=%s::uuid",
            (file_id,),
        )
    # Giả lập cấu hình 2 giờ (không sửa bảng system_configs dùng chung)
    monkeypatch.setattr(repository, "get_delete_window_hours", lambda conn: 2)
    listed = client.get(f"/api/study-groups/{g}/files", headers=_auth(seed.member_id)).json()["data"]
    assert listed[0]["canDelete"] is False
    r = client.delete(f"/api/study-groups/{g}/files/{file_id}", headers=_auth(seed.member_id))
    assert r.status_code == 403 and r.json()["errorCode"] == "FILE_DELETE_WINDOW_EXPIRED"
    monkeypatch.setattr(repository, "get_delete_window_hours", lambda conn: 5)
    ok = client.delete(f"/api/study-groups/{g}/files/{file_id}", headers=_auth(seed.member_id))
    assert ok.status_code == 200


def test_default_window_reads_seeded_config(docs_env: tuple[TestClient, SeedData]) -> None:
    from app.modules.documents import repository

    client, _ = docs_env
    pool: ConnectionPool = client.app.state.db_pool
    with pool.connection() as conn:
        assert repository.get_delete_window_hours(conn) > 0


def test_delete_twice_writes_single_audit_log(docs_env: tuple[TestClient, SeedData]) -> None:
    client, seed = docs_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_active_id
    file_id = _upload(client, g, seed.member_id).json()["data"]["fileId"]
    first = client.delete(f"/api/study-groups/{g}/files/{file_id}", headers=_auth(seed.member_id))
    second = client.delete(f"/api/study-groups/{g}/files/{file_id}", headers=_auth(seed.member_id))
    assert first.status_code == 200
    assert second.status_code == 404 and second.json()["errorCode"] == "FILE_NOT_FOUND"
    with pool.connection() as conn:
        n = conn.execute(
            "SELECT COUNT(*) FROM audit_logs WHERE action='FILE_SOFT_DELETED' AND entity_id=%s::uuid",
            (file_id,),
        ).fetchone()
        assert n[0] == 1


def test_db_failure_after_upload_cleans_cloudinary(
    docs_env: tuple[TestClient, SeedData], monkeypatch: pytest.MonkeyPatch
) -> None:
    client, seed = docs_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_active_id

    from app.modules.contributions import service as contrib_service

    def _boom(*args: object, **kwargs: object) -> None:
        raise RuntimeError("db failure")

    monkeypatch.setattr(contrib_service, "sync_member_contribution_in_tx", _boom)
    with pytest.raises(RuntimeError):
        _upload(client, g, seed.member_id)
    assert len(DELETED_KEYS) == 1 and DELETED_KEYS[0].startswith("image:test/")
    with pool.connection() as conn:
        n = conn.execute("SELECT COUNT(*) FROM group_files WHERE group_id=%s::uuid", (g,)).fetchone()
        assert n[0] == 0  # rollback, không còn dòng DB mồ côi


def test_signed_download_url_has_expiry(monkeypatch: pytest.MonkeyPatch) -> None:
    import cloudinary

    from app.modules.documents import storage as real_storage

    captured: dict[str, str] = {}

    class _Resp:
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def read(self) -> bytes:
            return b"data"

    def _fake_urlopen(url, timeout=None):
        captured["url"] = url
        return _Resp()

    monkeypatch.undo()
    monkeypatch.setattr(real_storage, "_require_configured", lambda: None)
    cloudinary.config(cloud_name="demo", api_key="k", api_secret="s", secure=True)
    monkeypatch.setattr(real_storage.urllib.request, "urlopen", _fake_urlopen)
    assert real_storage.fetch_private_file("image:folder/abc", ".png") == b"data"
    assert "expires_at=" in captured["url"] and "signature=" in captured["url"]


def test_outsider_is_rejected_before_file_is_read(docs_env: tuple[TestClient, SeedData]) -> None:
    client, seed = docs_env
    big = PNG_BYTES + b"0" * (5 * 1024 * 1024)
    r = client.post(
        f"/api/study-groups/{seed.group_active_id}/files",
        headers=_auth(seed.student_id),
        files={"file": ("big.png", big, "image/png")},
    )
    # Người ngoài nhóm nhận 403 (không phải 413) -> server chưa đọc/validate file
    assert r.status_code == 403 and r.json()["errorCode"] == "NOT_GROUP_MEMBER"
    no_token = client.post(
        f"/api/study-groups/{seed.group_active_id}/files",
        files={"file": ("a.png", PNG_BYTES, "image/png")},
    )
    assert no_token.status_code in (401, 403)


def test_delete_expires_pending_download_requests(docs_env: tuple[TestClient, SeedData]) -> None:
    client, seed = docs_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_active_id
    file_id = _upload(client, g, seed.member_id).json()["data"]["fileId"]
    with pool.connection() as conn:
        conn.execute(
            "INSERT INTO file_download_requests (file_id, requester_id, status) VALUES (%s::uuid, %s::uuid, 'Pending')",
            (file_id, seed.leader_id),
        )
    assert client.delete(f"/api/study-groups/{g}/files/{file_id}", headers=_auth(seed.member_id)).status_code == 200
    with pool.connection() as conn:
        st = conn.execute(
            "SELECT status::text FROM file_download_requests WHERE file_id=%s::uuid", (file_id,)
        ).fetchone()
        assert st[0] == "Expired"


def test_preview_headers_have_ascii_fallback_and_sandbox(docs_env: tuple[TestClient, SeedData]) -> None:
    client, seed = docs_env
    g = seed.group_active_id
    file_id = _upload(client, g, seed.member_id, name="Tài liệu ôn tập.png").json()["data"]["fileId"]
    r = client.get(f"/api/study-groups/{g}/files/{file_id}/preview", headers=_auth(seed.member_id))
    assert r.status_code == 200
    disposition = r.headers["content-disposition"]
    assert disposition.startswith("inline") and 'filename="' in disposition and "filename*=UTF-8''" in disposition
    assert r.headers["content-security-policy"] == "sandbox"
    assert r.headers["x-content-type-options"] == "nosniff"
