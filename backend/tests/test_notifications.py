from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import time
import uuid

from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest

from app.config.db import check_database_connection, create_pool
from app.config.env import settings
from app.main import fastapi_app
from app.middlewares.error_handler import register_error_handlers
from app.modules.notifications.controller import router as notifications_router
from app.modules.notifications.repository import create_notification
from app.modules.notifications.schemas import NotificationCreateInput
from tests.conftest import make_hs256_jwt


@dataclass(frozen=True)
class NotificationSeedSpec:
    user_id: str
    title: str
    is_read: bool = False
    created_at: datetime | None = None
    link_url: str | None = None


def _auth_header(user_id: str) -> dict[str, str]:
    now = int(time.time())
    secret = (settings.jwt_secret or settings.jwt_secret_key).strip()
    token = make_hs256_jwt({"sub": user_id, "iat": now, "exp": now + 3600}, secret)
    return {"Authorization": f"Bearer {token}"}


def _build_notifications_app() -> FastAPI:
    @asynccontextmanager
    async def _lifespan(app: FastAPI) -> AsyncIterator[None]:
        pool = create_pool()
        try:
            check_database_connection(pool)
            app.state.db_pool = pool
            yield
        finally:
            pool.close()

    app = FastAPI(title="StudyConnect Notifications Test", lifespan=_lifespan)
    register_error_handlers(app)
    app.include_router(notifications_router, prefix="/api/notifications")
    return app


class _NotificationSandbox:
    def __init__(self, pool) -> None:
        self.pool = pool
        self.user_ids: list[str] = []

    def create_user(self, prefix: str, status: str = "Active") -> str:
        user_id = str(uuid.uuid4())
        tag = uuid.uuid4().hex[:8]
        with self.pool.connection() as conn:
            with conn.transaction():
                conn.execute(
                    """
                    INSERT INTO users (user_id, email, password_hash, full_name, status)
                    VALUES (%s::uuid, %s, 'hash', %s, %s::account_status)
                    """,
                    (user_id, f"{prefix}_{tag}@student.hcmus.edu.vn", f"{prefix}-{tag}", status),
                )
        self.user_ids.append(user_id)
        return user_id

    def seed_notification(self, spec: NotificationSeedSpec) -> str:
        nid = str(uuid.uuid4())
        with self.pool.connection() as conn:
            with conn.transaction():
                conn.execute(
                    """
                    INSERT INTO notifications (
                        notification_id, user_id, title, body, link_url, is_read, created_at
                    )
                    VALUES (%s::uuid, %s::uuid, %s, 'Noi dung thong bao', %s, %s, COALESCE(%s, NOW()))
                    """,
                    (nid, spec.user_id, spec.title, spec.link_url, spec.is_read, spec.created_at),
                )
        return nid

    def cleanup(self) -> None:
        if not self.user_ids:
            return
        with self.pool.connection() as conn:
            with conn.transaction():
                conn.execute("DELETE FROM notifications WHERE user_id = ANY(%s::uuid[])", (self.user_ids,))
                conn.execute("DELETE FROM users WHERE user_id = ANY(%s::uuid[])", (self.user_ids,))


@pytest.fixture
def noti_env() -> Iterator[tuple[TestClient, _NotificationSandbox]]:
    with TestClient(_build_notifications_app()) as client:
        sandbox = _NotificationSandbox(client.app.state.db_pool)
        try:
            yield client, sandbox
        finally:
            sandbox.cleanup()


def test_notifications_require_active_auth(noti_env: tuple[TestClient, _NotificationSandbox]) -> None:
    client, sandbox = noti_env
    pending_id = sandbox.create_user("pending", status="Pending Verification")
    suspended_id = sandbox.create_user("susp", status="Temporarily Suspended")

    assert client.get("/api/notifications").status_code == 401
    assert client.get("/api/notifications/unread-count").status_code == 401
    assert client.patch(f"/api/notifications/{uuid.uuid4()}/read").status_code == 401
    assert client.patch("/api/notifications/read-all").status_code == 401
    assert client.get("/api/notifications", headers=_auth_header(pending_id)).status_code == 403
    assert client.get("/api/notifications", headers=_auth_header(suspended_id)).status_code == 403


def test_list_notifications_pagination_and_isolation(
    noti_env: tuple[TestClient, _NotificationSandbox],
) -> None:
    client, sandbox = noti_env
    user_a = sandbox.create_user("user_a")
    user_b = sandbox.create_user("user_b")
    base = datetime.now(timezone.utc) - timedelta(minutes=10)
    for idx in range(5):
        sandbox.seed_notification(
            NotificationSeedSpec(
                user_id=user_a,
                title=f"Noti A {idx}",
                is_read=(idx < 2),
                created_at=base + timedelta(minutes=idx),
                link_url=f"/groups/{idx}",
            )
        )
    sandbox.seed_notification(NotificationSeedSpec(user_id=user_b, title="Noti B"))

    res = client.get("/api/notifications?page=1&limit=2", headers=_auth_header(user_a))
    assert res.status_code == 200
    assert res.json()["success"] is True
    data = res.json()["data"]
    assert data["unreadCount"] == 3
    assert data["pagination"] == {"page": 1, "limit": 2, "total": 5}
    assert [item["title"] for item in data["items"]] == ["Noti A 4", "Noti A 3"]
    assert set(data["items"][0].keys()) == {
        "notificationId", "userId", "title", "body", "linkUrl", "isRead", "createdAt",
    }


def test_filter_aliases_page_bounds_and_title_truncation(
    noti_env: tuple[TestClient, _NotificationSandbox],
) -> None:
    client, sandbox = noti_env
    user_id = sandbox.create_user("noti_alias")
    sandbox.seed_notification(NotificationSeedSpec(user_id=user_id, title="Read", is_read=True))
    sandbox.seed_notification(NotificationSeedSpec(user_id=user_id, title="Unread", is_read=False))

    for query in ("is_read=false", "isRead=false"):
        res = client.get(f"/api/notifications?{query}", headers=_auth_header(user_id))
        assert res.status_code == 200
        assert res.json()["data"]["pagination"]["total"] == 1
        assert res.json()["data"]["items"][0]["title"] == "Unread"

    assert client.get("/api/notifications?is_read=true&isRead=false", headers=_auth_header(user_id)).status_code == 400
    assert client.get("/api/notifications?page=1000000000000000000", headers=_auth_header(user_id)).status_code == 400

    with sandbox.pool.connection() as conn:
        with conn.transaction():
            nid = create_notification(conn, NotificationCreateInput(user_id=user_id, title="X" * 260, body="Body"))
            saved = conn.execute("SELECT title FROM notifications WHERE notification_id = %s::uuid", (nid,)).fetchone()[0]
            assert len(saved) == 200


def test_mark_read_and_read_all_isolation(noti_env: tuple[TestClient, _NotificationSandbox]) -> None:
    client, sandbox = noti_env
    user_a = sandbox.create_user("noti_a")
    user_b = sandbox.create_user("noti_b")
    a_unread = sandbox.seed_notification(NotificationSeedSpec(user_id=user_a, title="A1"))
    sandbox.seed_notification(NotificationSeedSpec(user_id=user_a, title="A2"))
    b_unread = sandbox.seed_notification(NotificationSeedSpec(user_id=user_b, title="B1"))

    assert client.get("/api/notifications/unread-count", headers=_auth_header(user_a)).json()["data"] == {"unreadCount": 2}
    assert client.patch("/api/notifications/not-a-uuid/read", headers=_auth_header(user_a)).status_code == 400
    assert client.patch(f"/api/notifications/{b_unread}/read", headers=_auth_header(user_a)).status_code == 404
    assert client.patch(f"/api/notifications/{uuid.uuid4()}/read", headers=_auth_header(user_a)).status_code == 404

    read_one = client.patch(f"/api/notifications/{a_unread}/read", headers=_auth_header(user_a))
    assert read_one.status_code == 200 and read_one.json()["data"]["isRead"] is True
    assert read_one.json()["data"]["unreadCount"] == 1
    assert client.patch(f"/api/notifications/{a_unread}/read", headers=_auth_header(user_a)).json()["data"]["unreadCount"] == 1

    assert client.patch("/api/notifications/read-all", headers=_auth_header(user_a)).json()["data"] == {"updatedCount": 1, "unreadCount": 0}
    assert client.patch("/api/notifications/read-all", headers=_auth_header(user_a)).json()["data"] == {"updatedCount": 0, "unreadCount": 0}
    assert client.get("/api/notifications/unread-count", headers=_auth_header(user_b)).json()["data"] == {"unreadCount": 1}


def test_main_app_mounts_notifications_router() -> None:
    with TestClient(fastapi_app) as client:
        assert client.get("/api/notifications/unread-count").status_code == 401
