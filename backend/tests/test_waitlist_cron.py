from collections.abc import Iterator
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import uuid

from psycopg_pool import ConnectionPool
import pytest

from app.config.db import check_database_connection, create_pool
from app.modules.waitlist import repository as waitlist_repository
from app.modules.waitlist import service as waitlist_service
from app.modules.waitlist.cron import run_waitlist_cron_once
from app.modules.waitlist.service import offer_next_waitlist_slot, process_expired_waitlist_offers


@dataclass(frozen=True)
class GroupSeedSpec:
    creator_id: str
    status: str = "Full"
    max_members: int = 5
    member_ids: tuple[str, ...] = ()


@dataclass(frozen=True)
class WaitlistSeedSpec:
    group_id: str
    user_id: str
    position: int
    status: str = "Waitlisted"
    hours_since_offered: int | None = None
    hours_until_expiry: int | None = None


class _WaitlistSandbox:
    def __init__(self, pool: ConnectionPool) -> None:
        self.pool = pool
        self.user_ids: list[str] = []
        self.group_ids: list[str] = []
        self._original_configs: dict[str, str] = {}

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

    def create_group(self, spec: GroupSeedSpec) -> str:
        group_id = str(uuid.uuid4())
        tag = uuid.uuid4().hex[:8]
        with self.pool.connection() as conn:
            with conn.transaction():
                conn.execute(
                    """
                    INSERT INTO study_groups (
                        group_id, name, subject_name, group_type,
                        purpose, purpose_committed, privacy, max_members, status, created_by
                    )
                    VALUES (%s::uuid, %s, 'CNPM', 'Do an', 'On tap hoc tap nhom', TRUE, 'Public', %s, %s::group_status, %s::uuid)
                    """,
                    (group_id, f"WL Group {tag}", spec.max_members, spec.status, spec.creator_id),
                )
                for idx, uid in enumerate(spec.member_ids):
                    role = "Leader" if idx == 0 else "Member"
                    conn.execute(
                        "INSERT INTO group_memberships (group_id, user_id, group_role, is_active) VALUES (%s::uuid, %s::uuid, %s::member_group_role, TRUE)",
                        (group_id, uid, role),
                    )
        self.group_ids.append(group_id)
        return group_id

    def seed_waitlist(self, spec: WaitlistSeedSpec) -> str:
        request_id = str(uuid.uuid4())
        now = datetime.now(timezone.utc)
        offered_at = now - timedelta(hours=spec.hours_since_offered) if spec.hours_since_offered is not None else None
        expires_at = now + timedelta(hours=spec.hours_until_expiry) if spec.hours_until_expiry is not None else None
        with self.pool.connection() as conn:
            with conn.transaction():
                conn.execute(
                    """
                    INSERT INTO join_requests (
                        request_id, group_id, user_id, status, waitlist_position, slot_offered_at, offer_expires_at
                    )
                    VALUES (%s::uuid, %s::uuid, %s::uuid, %s::join_request_status, %s, %s, %s)
                    """,
                    (request_id, spec.group_id, spec.user_id, spec.status, spec.position, offered_at, expires_at),
                )
        return request_id

    def set_config(self, key: str, value: str) -> None:
        with self.pool.connection() as conn:
            with conn.transaction():
                if key not in self._original_configs:
                    row = conn.execute("SELECT config_value FROM system_configs WHERE config_key = %s", (key,)).fetchone()
                    if row is not None:
                        self._original_configs[key] = row[0]
                conn.execute(
                    "INSERT INTO system_configs (config_key, config_value) VALUES (%s, %s) ON CONFLICT (config_key) DO UPDATE SET config_value = EXCLUDED.config_value",
                    (key, value),
                )

    def cleanup(self) -> None:
        with self.pool.connection() as conn:
            with conn.transaction():
                for key, value in self._original_configs.items():
                    conn.execute("UPDATE system_configs SET config_value = %s WHERE config_key = %s", (value, key))
                if self.user_ids:
                    conn.execute("DELETE FROM notifications WHERE user_id = ANY(%s::uuid[])", (self.user_ids,))
                if self.group_ids:
                    conn.execute("DELETE FROM join_requests WHERE group_id = ANY(%s::uuid[])", (self.group_ids,))
                    conn.execute("DELETE FROM group_memberships WHERE group_id = ANY(%s::uuid[])", (self.group_ids,))
                    conn.execute("DELETE FROM study_groups WHERE group_id = ANY(%s::uuid[])", (self.group_ids,))
                if self.user_ids:
                    conn.execute("DELETE FROM users WHERE user_id = ANY(%s::uuid[])", (self.user_ids,))


@pytest.fixture
def wl_sandbox() -> Iterator[_WaitlistSandbox]:
    pool = create_pool()
    check_database_connection(pool)
    sandbox = _WaitlistSandbox(pool)
    try:
        yield sandbox
    finally:
        sandbox.cleanup()
        pool.close()


def test_cron_expires_24h_offer_and_promotes_next_candidate(wl_sandbox: _WaitlistSandbox) -> None:
    members = tuple(wl_sandbox.create_user(f"m{i}") for i in range(4))
    cand_1, cand_2, cand_3 = (wl_sandbox.create_user(f"c{i}") for i in range(3))
    group_id = wl_sandbox.create_group(GroupSeedSpec(creator_id=members[0], member_ids=members))

    r1 = wl_sandbox.seed_waitlist(WaitlistSeedSpec(group_id, cand_1, 1, hours_since_offered=25, hours_until_expiry=-1))
    r2 = wl_sandbox.seed_waitlist(WaitlistSeedSpec(group_id, cand_2, 2))
    r3 = wl_sandbox.seed_waitlist(WaitlistSeedSpec(group_id, cand_3, 3))

    summary = process_expired_waitlist_offers(wl_sandbox.pool)
    assert summary["expiredCount"] >= 1 and summary["promotedCount"] >= 1

    with wl_sandbox.pool.connection() as conn:
        rows = {
            r[0]: r[1:]
            for r in conn.execute(
                "SELECT request_id::text, status::text, slot_offered_at, offer_expires_at FROM join_requests WHERE request_id = ANY(%s::uuid[])",
                ([r1, r2, r3],),
            ).fetchall()
        }
        assert rows[r1][0] == "Expired"
        assert rows[r2][0] == "Waitlisted" and rows[r2][1] is not None
        assert timedelta(hours=23, minutes=59) <= (rows[r2][2] - rows[r2][1]) <= timedelta(hours=24, minutes=1)
        assert rows[r3][0] == "Waitlisted" and rows[r3][1] is None
        assert conn.execute("SELECT status::text FROM study_groups WHERE group_id = %s::uuid", (group_id,)).fetchone()[0] == "Full"
        assert conn.execute("SELECT link_url FROM notifications WHERE user_id = %s::uuid", (cand_2,)).fetchone()[0] == f"/groups/{group_id}"


def test_cron_skips_ineligible_and_reopens_empty_full_group(wl_sandbox: _WaitlistSandbox) -> None:
    wl_sandbox.set_config("max_active_groups_per_student", "2")
    wl_sandbox.set_config("waitlist_hold_hours", "12")
    members = tuple(wl_sandbox.create_user(f"gm{i}") for i in range(4))
    c_exp = wl_sandbox.create_user("cexp")
    c_max = wl_sandbox.create_user("cmax")
    c_susp = wl_sandbox.create_user("csusp", status="Temporarily Suspended")
    c_val = wl_sandbox.create_user("cval")

    for _ in range(2):
        wl_sandbox.create_group(GroupSeedSpec(creator_id=c_max, status="Active", member_ids=(c_max,)))

    g_prom = wl_sandbox.create_group(GroupSeedSpec(creator_id=members[0], member_ids=members))
    reqs = [
        wl_sandbox.seed_waitlist(WaitlistSeedSpec(g_prom, c_exp, 1, hours_since_offered=26, hours_until_expiry=-1)),
        wl_sandbox.seed_waitlist(WaitlistSeedSpec(g_prom, c_max, 2)),
        wl_sandbox.seed_waitlist(WaitlistSeedSpec(g_prom, c_susp, 3)),
        wl_sandbox.seed_waitlist(WaitlistSeedSpec(g_prom, c_val, 4)),
    ]

    g_reopen = wl_sandbox.create_group(GroupSeedSpec(creator_id=members[0], member_ids=members))
    wl_sandbox.seed_waitlist(WaitlistSeedSpec(g_reopen, wl_sandbox.create_user("csolo"), 1, hours_since_offered=26, hours_until_expiry=-1))

    summary = run_waitlist_cron_once(wl_sandbox.pool)
    assert summary["expiredCount"] >= 2 and summary["promotedCount"] >= 1 and summary["reopenedGroupCount"] >= 1

    with wl_sandbox.pool.connection() as conn:
        statuses = dict(conn.execute("SELECT request_id::text, status::text FROM join_requests WHERE request_id = ANY(%s::uuid[])", (reqs,)).fetchall())
        assert [statuses[r] for r in reqs] == ["Expired", "Cancelled", "Cancelled", "Waitlisted"]
        offered, expires = conn.execute("SELECT slot_offered_at, offer_expires_at FROM join_requests WHERE request_id = %s::uuid", (reqs[3],)).fetchone()
        assert timedelta(hours=11, minutes=59) <= (expires - offered) <= timedelta(hours=12, minutes=1)
        assert conn.execute("SELECT status::text FROM study_groups WHERE group_id = %s::uuid", (g_reopen,)).fetchone()[0] == "Active"


def test_cron_guards_full_capacity_locked_and_unexpired(wl_sandbox: _WaitlistSandbox) -> None:
    full_members = tuple(wl_sandbox.create_user(f"fm{i}") for i in range(5))
    g_full = wl_sandbox.create_group(GroupSeedSpec(creator_id=full_members[0], member_ids=full_members))
    r_full_exp = wl_sandbox.seed_waitlist(WaitlistSeedSpec(g_full, wl_sandbox.create_user("ufe"), 1, hours_since_offered=25, hours_until_expiry=-1))
    r_full_wait = wl_sandbox.seed_waitlist(WaitlistSeedSpec(g_full, wl_sandbox.create_user("ufw"), 2))

    locked_members = tuple(wl_sandbox.create_user(f"lm{i}") for i in range(3))
    g_locked = wl_sandbox.create_group(GroupSeedSpec(creator_id=locked_members[0], status="Locked", member_ids=locked_members))
    r_locked_exp = wl_sandbox.seed_waitlist(WaitlistSeedSpec(g_locked, wl_sandbox.create_user("ule"), 1, hours_since_offered=25, hours_until_expiry=-1))

    g_valid = wl_sandbox.create_group(GroupSeedSpec(creator_id=full_members[0], member_ids=full_members[:4]))
    r_valid = wl_sandbox.seed_waitlist(WaitlistSeedSpec(g_valid, wl_sandbox.create_user("uv"), 1, hours_since_offered=22, hours_until_expiry=2))

    process_expired_waitlist_offers(wl_sandbox.pool)
    with wl_sandbox.pool.connection() as conn:
        rows = {
            r[0]: (r[1], r[2])
            for r in conn.execute(
                "SELECT request_id::text, status::text, slot_offered_at IS NOT NULL FROM join_requests WHERE request_id = ANY(%s::uuid[])",
                ([r_full_exp, r_full_wait, r_locked_exp, r_valid],),
            ).fetchall()
        }
        assert rows == {
            r_full_exp: ("Expired", True),
            r_full_wait: ("Waitlisted", False),
            r_locked_exp: ("Expired", True),
            r_valid: ("Waitlisted", True),
        }
        assert conn.execute("SELECT status::text FROM study_groups WHERE group_id = %s::uuid", (g_locked,)).fetchone()[0] == "Locked"


def test_offer_next_helper_and_active_to_full_sync(wl_sandbox: _WaitlistSandbox) -> None:
    members = tuple(wl_sandbox.create_user(f"hm{i}") for i in range(4))
    g_wait = wl_sandbox.create_group(GroupSeedSpec(creator_id=members[0], member_ids=members))
    r_cand = wl_sandbox.seed_waitlist(WaitlistSeedSpec(g_wait, wl_sandbox.create_user("hc"), 1))
    g_empty = wl_sandbox.create_group(GroupSeedSpec(creator_id=members[0], member_ids=members))
    g_active = wl_sandbox.create_group(GroupSeedSpec(creator_id=members[0], status="Active", member_ids=members))
    r_active = wl_sandbox.seed_waitlist(WaitlistSeedSpec(g_active, wl_sandbox.create_user("ha"), 1))

    with wl_sandbox.pool.connection() as conn:
        with conn.transaction():
            res_wait = offer_next_waitlist_slot(conn, g_wait)
            res_empty = offer_next_waitlist_slot(conn, g_empty)
            offer_next_waitlist_slot(conn, g_active)
        assert res_wait["promotedRequestId"] == r_cand and res_wait["reopened"] is False
        assert res_empty["promotedRequestId"] is None and res_empty["reopened"] is True
        assert conn.execute("SELECT status::text FROM study_groups WHERE group_id = %s::uuid", (g_active,)).fetchone()[0] == "Full"
        assert conn.execute("SELECT slot_offered_at IS NOT NULL FROM join_requests WHERE request_id = %s::uuid", (r_active,)).fetchone()[0] is True


def test_duplicate_offer_guard_and_fifo_recompression(wl_sandbox: _WaitlistSandbox) -> None:
    members = tuple(wl_sandbox.create_user(f"dm{i}") for i in range(4))
    g4 = wl_sandbox.create_group(GroupSeedSpec(creator_id=members[0], max_members=6, member_ids=members))
    u_dup = wl_sandbox.create_user("udup")
    r_over = wl_sandbox.seed_waitlist(WaitlistSeedSpec(g4, wl_sandbox.create_user("uover"), 1, hours_since_offered=25, hours_until_expiry=-1))
    wl_sandbox.seed_waitlist(WaitlistSeedSpec(g4, u_dup, 2, hours_since_offered=1, hours_until_expiry=23))
    r_dup_wait = wl_sandbox.seed_waitlist(WaitlistSeedSpec(g4, u_dup, 3))
    r_tail_1 = wl_sandbox.seed_waitlist(WaitlistSeedSpec(g4, wl_sandbox.create_user("ut1"), 4))
    r_tail_2 = wl_sandbox.seed_waitlist(WaitlistSeedSpec(g4, wl_sandbox.create_user("ut2"), 5))

    with wl_sandbox.pool.connection() as conn:
        with conn.transaction():
            res = offer_next_waitlist_slot(conn, g4)
        assert res["expiredCount"] == 1 and res["promotedRequestId"] == r_tail_1
        rows = {
            r[0]: (r[1], r[2])
            for r in conn.execute(
                "SELECT request_id::text, status::text, waitlist_position FROM join_requests WHERE request_id = ANY(%s::uuid[])",
                ([r_over, r_dup_wait, r_tail_1, r_tail_2],),
            ).fetchall()
        }
        assert rows == {
            r_over: ("Expired", None),
            r_dup_wait: ("Cancelled", None),
            r_tail_1: ("Waitlisted", None),
            r_tail_2: ("Waitlisted", 1),
        }


def test_poison_pill_isolation_and_advisory_lock(
    wl_sandbox: _WaitlistSandbox,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    members = tuple(wl_sandbox.create_user(f"pm{i}") for i in range(4))
    g1 = wl_sandbox.create_group(GroupSeedSpec(creator_id=members[0], member_ids=members))
    g2 = wl_sandbox.create_group(GroupSeedSpec(creator_id=members[0], member_ids=members))
    wl_sandbox.seed_waitlist(WaitlistSeedSpec(g1, wl_sandbox.create_user("pu1"), 1, hours_since_offered=25, hours_until_expiry=-1))
    r2 = wl_sandbox.seed_waitlist(WaitlistSeedSpec(g2, wl_sandbox.create_user("pu2"), 1, hours_since_offered=25, hours_until_expiry=-1))

    real_fn = waitlist_service._process_single_group_expirations

    def _flaky_single(pool: ConnectionPool, gid: str) -> tuple[int, int, bool]:
        if gid == g1:
            raise RuntimeError("boom")
        return real_fn(pool, gid)

    monkeypatch.setattr(waitlist_service, "_process_single_group_expirations", _flaky_single)
    summary = process_expired_waitlist_offers(wl_sandbox.pool)
    monkeypatch.undo()

    assert summary["failedGroupCount"] == 1 and summary["reopenedGroupCount"] >= 1
    with wl_sandbox.pool.connection() as conn:
        assert conn.execute("SELECT status::text FROM join_requests WHERE request_id = %s::uuid", (r2,)).fetchone()[0] == "Expired"

    with wl_sandbox.pool.connection() as lock_holder:
        assert waitlist_repository.try_acquire_waitlist_cron_lock(lock_holder) is True
        lock_holder.commit()
        try:
            assert run_waitlist_cron_once(wl_sandbox.pool).get("skippedLock") == 1
        finally:
            waitlist_repository.release_waitlist_cron_lock(lock_holder)
            lock_holder.commit()


def test_cron_stops_early_when_should_stop_signals(wl_sandbox: _WaitlistSandbox) -> None:
    members = tuple(wl_sandbox.create_user(f"sm{i}") for i in range(4))
    g1 = wl_sandbox.create_group(GroupSeedSpec(creator_id=members[0], member_ids=members))
    g2 = wl_sandbox.create_group(GroupSeedSpec(creator_id=members[0], member_ids=members))
    r1 = wl_sandbox.seed_waitlist(WaitlistSeedSpec(g1, wl_sandbox.create_user("su1"), 1, hours_since_offered=25, hours_until_expiry=-1))
    r2 = wl_sandbox.seed_waitlist(WaitlistSeedSpec(g2, wl_sandbox.create_user("su2"), 1, hours_since_offered=25, hours_until_expiry=-1))

    checks = 0

    def _stop_after_first() -> bool:
        nonlocal checks
        checks += 1
        return checks > 1

    summary = process_expired_waitlist_offers(wl_sandbox.pool, should_stop=_stop_after_first)
    assert summary["expiredCount"] == 1
    with wl_sandbox.pool.connection() as conn:
        statuses = dict(conn.execute("SELECT request_id::text, status::text FROM join_requests WHERE request_id = ANY(%s::uuid[])", ([r1, r2],)).fetchall())
        assert set(statuses.values()) == {"Expired", "Waitlisted"}
