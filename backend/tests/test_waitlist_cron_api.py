from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from fastapi.testclient import TestClient
import pytest

from app.config.db import get_db_pool
from app.main import fastapi_app
from app.middlewares.rbac import CurrentUser, RoleAssignment, get_current_user
from app.modules.waitlist import controller as waitlist_controller
from app.modules.waitlist import cron as waitlist_cron


def _make_user(role: str) -> CurrentUser:
    return CurrentUser(
        user_id="00000000-0000-0000-0000-000000000001",
        email="qa@hcmus.edu.vn",
        full_name="QA Tester",
        status="Active",
        assignments=(RoleAssignment(role=role),),
    )


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    fastapi_app.dependency_overrides.clear()
    monkeypatch.setattr("app.main._init_db_pool", lambda: None)
    with TestClient(fastapi_app) as test_client:
        yield test_client
    fastapi_app.dependency_overrides.clear()


def test_expire_waitlist_requires_authentication(client: TestClient) -> None:
    fastapi_app.dependency_overrides[get_db_pool] = lambda: object()
    response = client.post("/api/internal/cron/expire-waitlist-invites")
    assert response.status_code == 401


@pytest.mark.parametrize("role", ["Student", "DepartmentAdmin", "Moderator"])
def test_expire_waitlist_forbids_non_school_admin(client: TestClient, role: str) -> None:
    fastapi_app.dependency_overrides[get_current_user] = lambda: _make_user(role)
    fastapi_app.dependency_overrides[get_db_pool] = lambda: object()

    response = client.post("/api/internal/cron/expire-waitlist-invites")
    assert response.status_code == 403
    assert response.json()["errorCode"] == "FORBIDDEN"


def test_expire_waitlist_maps_contract_fields_for_school_admin(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_pool = object()
    called_with: list[Any] = []

    def fake_run(pool: Any) -> dict[str, int]:
        called_with.append(pool)
        return {
            "expiredCount": 3,
            "promotedCount": 2,
            "reopenedGroupCount": 1,
            "failedGroupCount": 0,
        }

    fastapi_app.dependency_overrides[get_current_user] = lambda: _make_user("SchoolAdmin")
    fastapi_app.dependency_overrides[get_db_pool] = lambda: fake_pool
    monkeypatch.setattr(waitlist_controller, "run_waitlist_cron_once", fake_run)

    response = client.post("/api/internal/cron/expire-waitlist-invites")
    assert response.status_code == 200
    assert called_with == [fake_pool]
    body = response.json()
    assert body["success"] is True
    assert body["data"] == {
        "expiredCount": 3,
        "newlyInvitedCount": 2,
        "reopenedGroupsCount": 1,
        "failedGroupCount": 0,
    }


def test_expire_waitlist_reports_skipped_lock(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fastapi_app.dependency_overrides[get_current_user] = lambda: _make_user("SchoolAdmin")
    fastapi_app.dependency_overrides[get_db_pool] = lambda: object()
    monkeypatch.setattr(
        waitlist_controller,
        "run_waitlist_cron_once",
        lambda _pool: {
            "expiredCount": 0,
            "promotedCount": 0,
            "reopenedGroupCount": 0,
            "failedGroupCount": 0,
            "skippedLock": 1,
        },
    )

    response = client.post("/api/internal/cron/expire-waitlist-invites")
    assert response.status_code == 200
    body = response.json()
    assert body["success"] is True
    assert "worker khác" in body["message"]
    assert body["data"] == {
        "expiredCount": 0,
        "newlyInvitedCount": 0,
        "reopenedGroupsCount": 0,
        "failedGroupCount": 0,
        "skippedLock": 1,
    }


def test_run_waitlist_cron_closes_connection_when_unlock_fails(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class FakeLockConn:
        def __init__(self) -> None:
            self.committed = 0
            self.closed = False

        def commit(self) -> None:
            self.committed += 1

        def close(self) -> None:
            self.closed = True

    class FakePool:
        def __init__(self, conn: FakeLockConn) -> None:
            self._conn = conn

        @contextmanager
        def connection(self) -> Iterator[FakeLockConn]:
            yield self._conn

    fake_conn = FakeLockConn()
    monkeypatch.setattr(
        waitlist_cron.repository,
        "try_acquire_waitlist_cron_lock",
        lambda _conn: True,
    )
    monkeypatch.setattr(
        waitlist_cron,
        "process_expired_waitlist_offers",
        lambda _pool, should_stop=None: {
            "expiredCount": 1,
            "promotedCount": 1,
            "reopenedGroupCount": 0,
            "failedGroupCount": 0,
        },
    )

    def fail_release(_conn: FakeLockConn) -> None:
        raise RuntimeError("transient connection error")

    monkeypatch.setattr(waitlist_cron.repository, "release_waitlist_cron_lock", fail_release)

    result = waitlist_cron.run_waitlist_cron_once(FakePool(fake_conn))  # type: ignore[arg-type]
    assert result["expiredCount"] == 1
    assert fake_conn.closed is True
