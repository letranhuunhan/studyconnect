"""[T-35 / BR-12 / OPEN-11] Test cron vòng đời phòng: cảnh báo 14 ngày, Archived sau +7 ngày."""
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
from app.modules.room_lifecycle import controller, repository, service
from app.modules.room_lifecycle.cron import run_lifecycle_cron_once
from app.modules.room_lifecycle.admin_controller import router as admin_lifecycle_router
from app.modules.room_lifecycle.controller import router as lifecycle_router
from tests.conftest import SeedData, _cleanup_seed_data, _insert_seed_data, make_hs256_jwt

WARN_DAYS = 14
GRACE_DAYS = 7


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
    app = FastAPI(title="Room Lifecycle Test", lifespan=_lifespan)
    register_error_handlers(app)
    app.include_router(lifecycle_router, prefix="/api/internal/cron")
    app.include_router(admin_lifecycle_router, prefix="/api/admin/study-groups")
    return app


def _auth(user_id: str) -> dict[str, str]:
    secret = settings.jwt_secret or settings.jwt_secret_key
    token = make_hs256_jwt({"sub": user_id, "exp": int(time.time()) + 3600}, secret)
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def life_env(monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[TestClient, SeedData]]:
    with TestClient(_build_app()) as client:
        seed = _insert_seed_data(client)
        # DB dùng chung: chỉ thông báo cho Admin của dữ liệu test, không đụng Admin thật
        real_admins = repository.list_responsible_admin_ids
        monkeypatch.setattr(
            repository,
            "list_responsible_admin_ids",
            lambda conn, dept: [a for a in real_admins(conn, dept) if a in seed.all_user_ids],
        )
        try:
            yield client, seed
        finally:
            _cleanup_seed_data(client, seed)


def _set_times(pool: ConnectionPool, group_id: str, inactive_days: int, warned_days_ago: int | None):
    with pool.connection() as conn:
        conn.execute(
            """
            UPDATE study_groups
            SET last_activity_at = NOW() - make_interval(days => %s),
                inactivity_warned_at = CASE WHEN %s::int IS NULL THEN NULL
                                       ELSE NOW() - make_interval(days => %s::int) END
            WHERE group_id = %s::uuid
            """,
            (inactive_days, warned_days_ago, warned_days_ago or 0, group_id),
        )


def _group(pool: ConnectionPool, group_id: str) -> tuple:
    with pool.connection() as conn:
        return conn.execute(
            "SELECT status::text, inactivity_warned_at, archived_at FROM study_groups "
            "WHERE group_id = %s::uuid",
            (group_id,),
        ).fetchone()


def _notified(pool: ConnectionPool, user_id: str) -> int:
    with pool.connection() as conn:
        return conn.execute(
            "SELECT COUNT(*) FROM notifications WHERE user_id = %s::uuid", (user_id,)
        ).fetchone()[0]


def test_candidate_selection_follows_14_and_7_day_rules(
    life_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = life_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_active_id

    def candidates() -> tuple[list[str], list[str]]:
        with pool.connection() as conn:
            return (
                repository.list_warning_candidate_ids(conn, WARN_DAYS),
                repository.list_archive_candidate_ids(conn, WARN_DAYS, GRACE_DAYS),
            )

    _set_times(pool, g, inactive_days=13, warned_days_ago=None)
    warn, arch = candidates()
    assert g not in warn and g not in arch

    _set_times(pool, g, inactive_days=15, warned_days_ago=None)
    warn, arch = candidates()
    assert g in warn and g not in arch

    # Đã cảnh báo nhưng chưa hết ân hạn 7 ngày -> chưa archive dù không hoạt động 30 ngày
    _set_times(pool, g, inactive_days=30, warned_days_ago=1)
    warn, arch = candidates()
    assert g not in warn and g not in arch

    _set_times(pool, g, inactive_days=22, warned_days_ago=8)
    warn, arch = candidates()
    assert g not in warn and g in arch

    # Phòng Archived/Locked không bao giờ bị quét
    for other in (seed.group_archived_id, seed.group_locked_id):
        _set_times(pool, other, inactive_days=60, warned_days_ago=None)
    warn, arch = candidates()
    assert seed.group_archived_id not in warn + arch and seed.group_locked_id not in warn + arch


def test_warn_notifies_active_members_once(life_env: tuple[TestClient, SeedData]) -> None:
    client, seed = life_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_active_id
    _set_times(pool, g, inactive_days=15, warned_days_ago=None)

    assert service._warn_one_group(pool, g, WARN_DAYS, GRACE_DAYS) is True
    status, warned_at, archived_at = _group(pool, g)
    assert status == "Active" and warned_at is not None and archived_at is None
    for uid in (seed.leader_id, seed.vice_leader_id, seed.member_id):
        assert _notified(pool, uid) == 1
    assert _notified(pool, seed.inactive_member_id) == 0  # đã rời nhóm
    with pool.connection() as conn:
        n = conn.execute(
            "SELECT COUNT(*) FROM audit_logs WHERE action='INACTIVITY_WARNING_SENT' "
            "AND entity_id=%s::uuid AND actor_id IS NULL",
            (g,),
        ).fetchone()[0]
    assert n == 1

    # Chạy lại không cảnh báo trùng
    assert service._warn_one_group(pool, g, WARN_DAYS, GRACE_DAYS) is False
    assert _notified(pool, seed.member_id) == 1


def test_archive_sets_status_and_notifies_admins_and_members(
    life_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = life_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_active_id
    _set_times(pool, g, inactive_days=22, warned_days_ago=8)

    assert service._archive_one_group(pool, g, WARN_DAYS, GRACE_DAYS) is True
    status, _warned, archived_at = _group(pool, g)
    assert status == "Archived" and archived_at is not None

    # Admin phụ trách: SchoolAdmin + DepartmentAdmin đúng khoa A; không báo Admin khoa trống / Moderator
    for uid in (seed.school_admin_id, seed.dept_admin_a_id, seed.dept_admin_ab_id):
        assert _notified(pool, uid) == 1
    for uid in (seed.dept_admin_null_id, seed.moderator_id):
        assert _notified(pool, uid) == 0
    assert _notified(pool, seed.member_id) == 1
    with pool.connection() as conn:
        n = conn.execute(
            "SELECT COUNT(*) FROM audit_logs WHERE action='AUTO_ARCHIVE_INACTIVE_GROUP' "
            "AND entity_id=%s::uuid AND actor_id IS NULL",
            (g,),
        ).fetchone()[0]
    assert n == 1

    # Đã Archived thì không xử lý lại
    assert service._archive_one_group(pool, g, WARN_DAYS, GRACE_DAYS) is False


def test_recent_interaction_prevents_archive(life_env: tuple[TestClient, SeedData]) -> None:
    client, seed = life_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_active_id
    # Phòng đã cảnh báo nhưng có tương tác mới (last_activity_at gần đây) giữa lúc quét
    _set_times(pool, g, inactive_days=1, warned_days_ago=8)
    assert service._archive_one_group(pool, g, WARN_DAYS, GRACE_DAYS) is False
    assert _group(pool, g)[0] == "Active"


def test_process_counts_stop_and_isolate_failures(
    life_env: tuple[TestClient, SeedData], monkeypatch: pytest.MonkeyPatch
) -> None:
    client, seed = life_env
    pool: ConnectionPool = client.app.state.db_pool
    to_archive, to_warn = seed.group_active_id, seed.group_a_pending_id
    _set_times(pool, to_archive, inactive_days=22, warned_days_ago=8)

    # Giới hạn phạm vi quét vào dữ liệu test (DB dùng chung có phòng thật)
    monkeypatch.setattr(repository, "list_archive_candidate_ids", lambda c, w, g: [to_archive])
    monkeypatch.setattr(repository, "list_warning_candidate_ids", lambda c, w: [to_warn, "bad"])
    real_warn = repository.mark_group_warned

    def fake_warn(conn, group_id, warning_days):
        if group_id == "bad":
            raise RuntimeError("boom")
        return {"groupId": group_id, "name": "x", "departmentId": None}

    monkeypatch.setattr(repository, "mark_group_warned", fake_warn)
    summary = service.process_inactive_groups(pool)
    assert summary == {"warnedGroupsCount": 1, "archivedGroupsCount": 1, "failedGroupCount": 1}
    assert _group(pool, to_archive)[0] == "Archived"

    monkeypatch.setattr(repository, "mark_group_warned", real_warn)
    stopped = service.process_inactive_groups(pool, should_stop=lambda: True)
    assert stopped == {"warnedGroupsCount": 0, "archivedGroupsCount": 0, "failedGroupCount": 0}


def test_internal_endpoint_requires_school_admin(
    life_env: tuple[TestClient, SeedData], monkeypatch: pytest.MonkeyPatch
) -> None:
    client, seed = life_env
    url = "/api/internal/cron/check-inactive-groups"
    monkeypatch.setattr(
        controller,
        "run_lifecycle_cron_once",
        lambda pool: {"warnedGroupsCount": 2, "archivedGroupsCount": 1, "failedGroupCount": 0},
    )
    assert client.post(url).status_code == 401
    for uid in (seed.dept_admin_a_id, seed.student_id, seed.moderator_id):
        assert client.post(url, headers=_auth(uid)).status_code == 403

    ok = client.post(url, headers=_auth(seed.school_admin_id))
    assert ok.status_code == 200
    assert ok.json()["data"] == {
        "warnedGroupsCount": 2,
        "archivedGroupsCount": 1,
        "failedGroupCount": 0,
    }

    monkeypatch.setattr(
        controller,
        "run_lifecycle_cron_once",
        lambda pool: {"warnedGroupsCount": 0, "archivedGroupsCount": 0,
                      "failedGroupCount": 0, "skippedLock": 1},
    )
    skipped = client.post(url, headers=_auth(seed.school_admin_id)).json()
    assert skipped["data"]["skippedLock"] == 1


def test_archive_cancels_open_requests_ends_meetings_and_links_admin_page(
    life_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = life_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_active_id
    _set_times(pool, g, inactive_days=22, warned_days_ago=8)
    with pool.connection() as conn:
        conn.execute(
            """
            INSERT INTO join_requests (group_id, user_id, status, waitlist_position)
            VALUES (%s::uuid, %s::uuid, 'Pending', NULL),
                   (%s::uuid, %s::uuid, 'Waitlisted', 1),
                   (%s::uuid, %s::uuid, 'Approved', NULL)
            """,
            (g, seed.student_id, g, seed.pending_user_id, g, seed.suspended_user_id),
        )
        conn.execute(
            "INSERT INTO simulated_meetings (group_id, title, created_by, status) "
            "VALUES (%s::uuid, 'Hop on thi', %s::uuid, 'In Progress')",
            (g, seed.leader_id),
        )

    assert service._archive_one_group(pool, g, WARN_DAYS, GRACE_DAYS) is True

    with pool.connection() as conn:
        statuses = dict(
            conn.execute(
                "SELECT user_id::text, status::text FROM join_requests WHERE group_id=%s::uuid",
                (g,),
            ).fetchall()
        )
        waitlist_pos = conn.execute(
            "SELECT waitlist_position FROM join_requests "
            "WHERE group_id=%s::uuid AND user_id=%s::uuid",
            (g, seed.pending_user_id),
        ).fetchone()[0]
        meeting = conn.execute(
            "SELECT status::text, ended_at FROM simulated_meetings WHERE group_id=%s::uuid", (g,)
        ).fetchone()
        link = conn.execute(
            "SELECT link_url FROM notifications WHERE user_id=%s::uuid", (seed.school_admin_id,)
        ).fetchone()[0]
    assert statuses[seed.student_id] == "Cancelled"
    assert statuses[seed.pending_user_id] == "Cancelled" and waitlist_pos is None
    assert statuses[seed.suspended_user_id] == "Approved"  # yêu cầu đã duyệt giữ nguyên
    assert meeting[0] == "Ended" and meeting[1] is not None
    assert link == "/admin/rooms/lifecycle"


def _restore(client: TestClient, group_id: str, user_id: str, body: dict | None = None):
    return client.post(
        f"/api/admin/study-groups/{group_id}/restore",
        headers=_auth(user_id),
        json={"reason": "Chap thuan khieu nai"} if body is None else body,
    )


def _set_archived_ago(pool: ConnectionPool, group_id: str, days: int) -> None:
    with pool.connection() as conn:
        conn.execute(
            "UPDATE study_groups SET archived_at = NOW() - make_interval(days => %s), "
            "inactivity_warned_at = NOW() - make_interval(days => %s), "
            "last_activity_at = NOW() - make_interval(days => 40) WHERE group_id = %s::uuid",
            (days, days + 7, group_id),
        )


def test_restore_archived_group_resets_lifecycle_fields(
    life_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = life_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_archived_id
    _set_archived_ago(pool, g, 10)

    res = _restore(client, g, seed.school_admin_id)
    assert res.status_code == 200, res.text
    data = res.json()["data"]
    assert data["groupId"] == g and data["status"] == "Active" and data["restoredAt"]

    status_, warned_at, archived_at = _group(pool, g)
    assert status_ == "Active" and warned_at is None and archived_at is None
    with pool.connection() as conn:
        fresh = conn.execute(
            "SELECT last_activity_at > NOW() - interval '1 minute' FROM study_groups "
            "WHERE group_id=%s::uuid",
            (g,),
        ).fetchone()[0]
        audit = conn.execute(
            "SELECT actor_id::text, reason FROM audit_logs "
            "WHERE action='RESTORE_GROUP' AND entity_id=%s::uuid",
            (g,),
        ).fetchall()
    assert fresh is True
    assert audit == [(seed.school_admin_id, "Chap thuan khieu nai")]
    assert _notified(pool, seed.leader_id) == 1

    # Khôi phục lần hai: phòng không còn Archived
    again = _restore(client, g, seed.school_admin_id)
    assert again.status_code == 409 and again.json()["errorCode"] == "GROUP_NOT_ARCHIVED"


def test_restore_returns_full_when_group_is_at_capacity(
    life_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = life_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_archived_id
    _set_archived_ago(pool, g, 5)
    with pool.connection() as conn:
        conn.execute("UPDATE study_groups SET max_members = 5 WHERE group_id = %s::uuid", (g,))
        for uid in (seed.vice_leader_id, seed.member_id, seed.student_id, seed.suspended_user_id):
            conn.execute(
                "INSERT INTO group_memberships (group_id, user_id, group_role, is_active) "
                "VALUES (%s::uuid, %s::uuid, 'Member', TRUE)",
                (g, uid),
            )
    res = _restore(client, g, seed.school_admin_id)
    assert res.status_code == 200 and res.json()["data"]["status"] == "Full"
    assert _group(pool, g)[0] == "Full"


def test_restore_rejects_expired_retention_and_non_archived(
    life_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = life_env
    pool: ConnectionPool = client.app.state.db_pool

    _set_archived_ago(pool, seed.group_archived_id, 91)
    expired = _restore(client, seed.group_archived_id, seed.school_admin_id)
    assert expired.status_code == 409 and expired.json()["errorCode"] == "RESTORE_WINDOW_EXPIRED"
    assert _group(pool, seed.group_archived_id)[0] == "Archived"

    active = _restore(client, seed.group_active_id, seed.school_admin_id)
    assert active.status_code == 409 and active.json()["errorCode"] == "GROUP_NOT_ARCHIVED"
    locked = _restore(client, seed.group_locked_id, seed.school_admin_id)
    assert locked.status_code == 409 and locked.json()["errorCode"] == "GROUP_NOT_ARCHIVED"

    missing = _restore(client, "00000000-0000-4000-8000-000000000000", seed.school_admin_id)
    assert missing.status_code == 404 and missing.json()["errorCode"] == "GROUP_NOT_FOUND"


def test_restore_is_school_admin_only_and_requires_reason(
    life_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = life_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_archived_id
    _set_archived_ago(pool, g, 5)

    url = f"/api/admin/study-groups/{g}/restore"
    assert client.post(url, json={"reason": "x"}).status_code == 401
    for uid in (seed.dept_admin_a_id, seed.moderator_id, seed.student_id, seed.leader_id):
        denied = _restore(client, g, uid)
        assert denied.status_code == 403 and denied.json()["errorCode"] == "FORBIDDEN"
    for bad in ({}, {"reason": "   "}, {"reason": "x" * 501}):
        assert _restore(client, g, seed.school_admin_id, bad).status_code == 400
    assert _group(pool, g)[0] == "Archived"


def test_full_room_is_warned_and_archived(life_env: tuple[TestClient, SeedData]) -> None:
    client, seed = life_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_active_id
    with pool.connection() as conn:
        conn.execute("UPDATE study_groups SET status = 'Full' WHERE group_id = %s::uuid", (g,))
    _set_times(pool, g, inactive_days=15, warned_days_ago=None)
    with pool.connection() as conn:
        assert g in repository.list_warning_candidate_ids(conn, WARN_DAYS)
    assert service._warn_one_group(pool, g, WARN_DAYS, GRACE_DAYS) is True
    assert _group(pool, g)[0] == "Full"

    _set_times(pool, g, inactive_days=22, warned_days_ago=8)
    assert service._archive_one_group(pool, g, WARN_DAYS, GRACE_DAYS) is True
    assert _group(pool, g)[0] == "Archived"


def test_inter_department_room_only_notifies_school_admin(
    life_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = life_env
    pool: ConnectionPool = client.app.state.db_pool
    g = seed.group_null_pending_id  # phòng liên khoa: department_id IS NULL
    with pool.connection() as conn:
        conn.execute("UPDATE study_groups SET status = 'Active' WHERE group_id = %s::uuid", (g,))
    _set_times(pool, g, inactive_days=22, warned_days_ago=8)

    assert service._archive_one_group(pool, g, WARN_DAYS, GRACE_DAYS) is True
    assert _notified(pool, seed.school_admin_id) == 1
    for uid in (seed.dept_admin_a_id, seed.dept_admin_ab_id, seed.dept_admin_null_id):
        assert _notified(pool, uid) == 0


def test_advisory_lock_makes_second_worker_skip(life_env: tuple[TestClient, SeedData]) -> None:
    client, _seed = life_env
    pool: ConnectionPool = client.app.state.db_pool
    # Worker khác đang giữ khóa -> lượt này bỏ qua, không quét DB
    with pool.connection() as holder:
        assert repository.try_acquire_lifecycle_cron_lock(holder) is True
        holder.commit()
        try:
            summary = run_lifecycle_cron_once(pool)
        finally:
            repository.release_lifecycle_cron_lock(holder)
            holder.commit()
    assert summary == {
        "warnedGroupsCount": 0,
        "archivedGroupsCount": 0,
        "failedGroupCount": 0,
        "skippedLock": 1,
    }


def test_get_int_config_falls_back_on_invalid_value(
    life_env: tuple[TestClient, SeedData], monkeypatch: pytest.MonkeyPatch
) -> None:
    client, _seed = life_env
    pool: ConnectionPool = client.app.state.db_pool

    class _Row:
        def __init__(self, value: str) -> None:
            self.value = value

        def fetchone(self) -> tuple[str]:
            return (self.value,)

    class _Conn:
        def __init__(self, value: str) -> None:
            self.value = value

        def execute(self, *_a: object) -> _Row:
            return _Row(self.value)

    for raw, expected in (("21", 21), (" 7 ", 7), ("abc", 9), ("0", 9), ("-3", 9), ("²", 9), ("", 9)):
        assert repository.get_int_config(_Conn(raw), "k", 9) == expected, raw
    assert pool is not None
