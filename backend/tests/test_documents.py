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
    monkeypatch.setattr(storage, "fetch_private_file", lambda key: PNG_BYTES)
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
    assert r.status_code == 403 and r.json()["errorCode"] == "FILE_FORBIDDEN"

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
