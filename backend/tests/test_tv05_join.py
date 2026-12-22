import uuid
from collections.abc import Iterator
from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient

from app.config.env import settings
from app.main import fastapi_app


def _auth(user_id: str) -> dict[str, str]:
    token = jwt.encode(
        {"sub": user_id, "exp": int((datetime.now(timezone.utc) + timedelta(minutes=10)).timestamp())},
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def join_env() -> Iterator[dict[str, object]]:
    with TestClient(fastapi_app) as client:
        pool = fastapi_app.state.db_pool
        assert pool is not None
        dept_id = client.get("/api/study-groups/departments").json()["data"][0]["departmentId"]
        created_users: list[str] = []
        created_groups: list[str] = []

        def make_user(label: str, status: str = "Active") -> str:
            email = f"tv05j_{label}_{uuid.uuid4().hex[:6]}@student.hcmus.edu.vn"
            with pool.connection() as conn:
                with conn.transaction():
                    uid = conn.execute(
                        "INSERT INTO users (email, password_hash, full_name, status) VALUES (%s, 'h', %s, %s) RETURNING user_id",
                        (email, f"User {label}", status),
                    ).fetchone()[0]
            created_users.append(str(uid))
            return str(uid)

        def make_group(leader_id: str, **overrides) -> str:
            payload = {
                "name": f"T15 {uuid.uuid4().hex[:6]}",
                "subject_name": "CNPM",
                "group_type": "Đồ án",
                "department_id": dept_id,
                "purpose": "Xay dung do an mon hoc StudyConnect",
                "purpose_committed": True,
                "privacy": "Public",
                "max_members": 5,
                "waitlist_limit": 2,
                "require_approval": True,
                **overrides,
            }
            res = client.post("/api/study-groups", headers=_auth(leader_id), json=payload)
            assert res.status_code == 201, res.text
            gid = res.json()["data"]["groupId"]
            created_groups.append(gid)
            return gid

        try:
            yield {"client": client, "pool": pool, "make_user": make_user, "make_group": make_group}
        finally:
            with pool.connection() as conn:
                with conn.transaction():
                    for gid in created_groups:
                        conn.execute("DELETE FROM audit_logs WHERE entity_id = %s", (gid,))
                        conn.execute("DELETE FROM notifications WHERE link_url = %s", (f"/rooms/{gid}",))
                        conn.execute("DELETE FROM join_requests WHERE group_id = %s", (gid,))
                        conn.execute("DELETE FROM group_memberships WHERE group_id = %s", (gid,))
                        conn.execute("DELETE FROM study_groups WHERE group_id = %s", (gid,))
                    for uid in created_users:
                        conn.execute("DELETE FROM notifications WHERE user_id = %s", (uid,))
                        conn.execute("DELETE FROM users WHERE user_id = %s", (uid,))


def test_join_requires_jwt_and_checks_quota_br03_ac03(join_env: dict) -> None:
    client, pool = join_env["client"], join_env["pool"]
    leader, busy = join_env["make_user"]("l0"), join_env["make_user"]("busy")
    gid = join_env["make_group"](leader)

    assert client.post(f"/api/study-groups/{gid}/join-requests").status_code == 401
    assert client.post(f"/api/study-groups/{gid}/join-requests", headers=_auth(busy)).status_code == 404

    with pool.connection() as conn:
        with conn.transaction():
            conn.execute("UPDATE study_groups SET status = 'Active' WHERE group_id = %s", (gid,))

    for _ in range(10):
        join_env["make_group"](busy)
    res_11 = client.post(f"/api/study-groups/{gid}/join-requests", headers=_auth(busy))
    assert res_11.status_code == 409
    assert res_11.json()["errorCode"] == "MAX_GROUPS_REACHED"
    assert client.get("/api/study-groups/me", headers=_auth(busy)).json()["data"]["activeGroupCount"] == 10


def test_toggle_approval_and_leader_vice_approve_reject_ac06(join_env: dict) -> None:
    client, pool = join_env["client"], join_env["pool"]
    leader, vice, member, u1, u2 = (join_env["make_user"](k) for k in ("l", "v", "m", "u1", "u2"))
    gid = join_env["make_group"](leader)
    with pool.connection() as conn:
        with conn.transaction():
            conn.execute("UPDATE study_groups SET status = 'Active' WHERE group_id = %s", (gid,))
            conn.execute("INSERT INTO group_memberships (group_id, user_id, group_role) VALUES (%s, %s, 'ViceLeader')", (gid, vice))
            conn.execute("INSERT INTO group_memberships (group_id, user_id, group_role) VALUES (%s, %s, 'Member')", (gid, member))

    assert client.patch(f"/api/study-groups/{gid}", headers=_auth(member), json={"requireApproval": False}).status_code == 403
    assert client.get(f"/api/study-groups/{gid}/join-requests", headers=_auth(member)).status_code == 403

    r_req = client.post(f"/api/study-groups/{gid}/join-requests", headers=_auth(u1), json={})
    assert r_req.status_code == 201 and r_req.json()["data"]["joinOutcome"] == "PENDING_APPROVAL"
    req1_id = r_req.json()["data"]["requestId"]
    with pool.connection() as conn:
        notif_cnt = conn.execute(
            "SELECT COUNT(*) FROM notifications WHERE link_url = %s AND user_id IN (%s, %s)",
            (f"/rooms/{gid}", leader, vice),
        ).fetchone()[0]
    assert notif_cnt == 2

    with pool.connection() as conn:
        with conn.transaction():
            conn.execute("UPDATE study_groups SET inactivity_warned_at = NOW() WHERE group_id = %s", (gid,))
    assert client.post(f"/api/study-groups/{gid}/join-requests/{req1_id}/approve", headers=_auth(vice)).status_code == 200
    with pool.connection() as conn:
        assert conn.execute("SELECT inactivity_warned_at FROM study_groups WHERE group_id = %s", (gid,)).fetchone()[0] is None

    r_req2 = client.post(f"/api/study-groups/{gid}/join-requests", headers=_auth(u2))
    req2_id = r_req2.json()["data"]["requestId"]
    assert client.post(
        f"/api/study-groups/{gid}/join-requests/{req2_id}/reject",
        headers=_auth(leader),
        json={"reason": "Chua phu hop"},
    ).status_code == 200

    assert client.patch(f"/api/study-groups/{gid}", headers=_auth(leader), json={"requireApproval": False}).status_code == 200
    r_direct = client.post(f"/api/study-groups/{gid}/join-requests", headers=_auth(u2))
    assert r_direct.status_code == 200 and r_direct.json()["data"]["joinOutcome"] == "JOINED_IMMEDIATELY"
    with pool.connection() as conn:
        approved_cnt = conn.execute(
            "SELECT COUNT(*) FROM join_requests WHERE group_id = %s AND user_id = %s AND status = 'Approved'",
            (gid, u2),
        ).fetchone()[0]
    assert approved_cnt == 1


def test_waitlist_24h_hold_expired_cleanup_and_accept_decline(join_env: dict) -> None:
    client, pool = join_env["client"], join_env["pool"]
    leader, w1, w2, w3, outsider = (join_env["make_user"](k) for k in ("l2", "w1", "w2", "w3", "out"))
    gid = join_env["make_group"](leader, max_members=5, waitlist_limit=2, require_approval=False)
    with pool.connection() as conn:
        with conn.transaction():
            conn.execute("UPDATE study_groups SET status = 'Active' WHERE group_id = %s", (gid,))
            for idx in range(3):
                m_uid = join_env["make_user"](f"m{idx}")
                conn.execute("INSERT INTO group_memberships (group_id, user_id, group_role) VALUES (%s, %s, 'Member')", (gid, m_uid))
            conn.execute(
                """
                INSERT INTO join_requests (group_id, user_id, status, waitlist_position, slot_offered_at, offer_expires_at)
                VALUES (%s, %s, 'Waitlisted', 1, NOW(), NOW() + INTERVAL '12 hours')
                """,
                (gid, w1),
            )
            conn.execute(
                """
                INSERT INTO join_requests (group_id, user_id, status, waitlist_position, slot_offered_at, offer_expires_at)
                VALUES (%s, %s, 'Waitlisted', 2, NOW() - INTERVAL '2 days', NOW() - INTERVAL '1 day')
                """,
                (gid, w3),
            )

    # [P1-2] Người ngoài không thể cướp suất giữ chỗ 24h của w1
    r_steal = client.post(f"/api/study-groups/{gid}/join-requests", headers=_auth(outsider))
    assert r_steal.status_code == 409 and r_steal.json()["errorCode"] == "GROUP_FULL_USE_WAITLIST"

    # [P1-3] Bản ghi quá hạn không đếm vào waitlistCount & không chặn w3 đăng ký lại
    assert client.post(f"/api/study-groups/{gid}/waitlist", headers=_auth(w3)).status_code == 201
    assert client.post(f"/api/study-groups/{gid}/waitlist", headers=_auth(w2)).status_code == 409

    # [P2-1] Chi tiết phòng trả đúng waitlistCount=2 và viewerContext cho w1
    detail = client.get(f"/api/study-groups/{gid}", headers=_auth(w1)).json()["data"]
    assert detail["waitlistCount"] == 2
    assert detail["viewerContext"]["isInvited"] is True

    # w1 từ chối -> chuyển lời mời ngay cho w3; w3 chấp nhận -> vào nhóm
    assert client.post(f"/api/study-groups/{gid}/waitlist/decline", headers=_auth(w1)).status_code == 200
    assert client.post(f"/api/study-groups/{gid}/waitlist/accept", headers=_auth(w3)).status_code == 200

    # Hủy yêu cầu Pending
    r_pend = client.post(f"/api/study-groups/{gid}/waitlist", headers=_auth(w2))
    assert r_pend.status_code == 201
    assert client.delete(f"/api/study-groups/{gid}/join-requests/me", headers=_auth(w2)).status_code == 200


def test_blocks_suspended_locked_archived_expired_and_supports_rejoin_camelcase(join_env: dict) -> None:
    client, pool = join_env["client"], join_env["pool"]
    leader = join_env["make_user"]("l3")
    suspended = join_env["make_user"]("susp", status="Temporarily Suspended")
    rejoiner = join_env["make_user"]("rej")
    gid = join_env["make_group"](leader, privacy="Private", invite_code="HCMUS2026", require_approval=False)

    with pool.connection() as conn:
        with conn.transaction():
            conn.execute("UPDATE study_groups SET status = 'Active' WHERE group_id = %s", (gid,))
            conn.execute("INSERT INTO group_memberships (group_id, user_id, is_active, left_at) VALUES (%s, %s, FALSE, NOW())", (gid, rejoiner))

    assert client.post(f"/api/study-groups/{gid}/join-requests", headers=_auth(suspended), json={"inviteCode": "HCMUS2026"}).status_code == 403
    r_ok = client.post(f"/api/study-groups/{gid}/join-requests", headers=_auth(rejoiner), json={"inviteCode": "HCMUS2026"})
    assert r_ok.status_code == 200 and r_ok.json()["data"]["joinOutcome"] == "JOINED_IMMEDIATELY"

    for sql in (
        "UPDATE study_groups SET expires_at = NOW() - INTERVAL '1 hour' WHERE group_id = %s",
        "UPDATE study_groups SET expires_at = NULL, status = 'Locked' WHERE group_id = %s",
        "UPDATE study_groups SET status = 'Archived' WHERE group_id = %s",
    ):
        with pool.connection() as conn:
            with conn.transaction():
                conn.execute(sql, (gid,))
        assert client.post(f"/api/study-groups/{gid}/join-requests", headers=_auth(leader), json={"inviteCode": "HCMUS2026"}).status_code == 409