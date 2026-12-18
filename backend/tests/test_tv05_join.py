import uuid
from datetime import datetime, timedelta, timezone

import jwt
from fastapi.testclient import TestClient

from app.config.env import settings
from app.main import fastapi_app


def _auth(user_id: str) -> dict[str, str]:
    """Header Bearer giống token mà /api/auth/login phát hành (sub = user_id)."""
    token = jwt.encode(
        {
            "sub": user_id,
            "exp": int((datetime.now(timezone.utc) + timedelta(minutes=5)).timestamp()),
        },
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    return {"Authorization": f"Bearer {token}"}


def _create_user(pool, label: str) -> str:
    email = f"tv05join_{label}_{uuid.uuid4().hex[:6]}@student.hcmus.edu.vn"
    with pool.connection() as conn:
        with conn.transaction():
            row = conn.execute(
                """
                INSERT INTO users (email, password_hash, full_name, status)
                VALUES (%s, 'test-hash', %s, 'Active')
                RETURNING user_id
                """,
                (email, f"TV05 Join {label}"),
            ).fetchone()
    return str(row[0])


def _run_sql(pool, sql: str, params: tuple = ()) -> None:
    with pool.connection() as conn:
        with conn.transaction():
            conn.execute(sql, params)


def _group_status(pool, group_id: str) -> str:
    with pool.connection() as conn:
        return conn.execute(
            "SELECT status::text FROM study_groups WHERE group_id = %s",
            (group_id,),
        ).fetchone()[0]


def _create_group(client: TestClient, leader_id: str, dept_id: str, **overrides) -> str:
    payload = {
        "name": f"Nhom test join T-15 {uuid.uuid4().hex[:6]}",
        "description": "Phong test nghiem thu T-15",
        "subject_name": "Nhap mon Cong nghe Phan mem",
        "group_type": "Đồ án",
        "department_id": dept_id,
        "major": "Kỹ thuật phần mềm",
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
    return res.json()["data"]["groupId"]


def test_join_study_group_t15() -> None:
    with TestClient(fastapi_app) as client:
        pool = fastapi_app.state.db_pool
        assert pool is not None, "Cần kết nối DB để chạy test T-15"

        dept_id = client.get("/api/study-groups/departments").json()["data"][0]["departmentId"]

        user_ids: list[str] = []
        group_ids: list[str] = []

        def join(group_id: str, user_id: str, **json_body):
            return client.post(
                f"/api/study-groups/{group_id}/join",
                headers=_auth(user_id),
                json=json_body or None,
            )

        try:
            leader = _create_user(pool, "leader")
            joiners = [_create_user(pool, f"j{i}") for i in range(1, 5)]
            waiters = [_create_user(pool, f"w{i}") for i in range(1, 4)]
            busy = _create_user(pool, "busy")
            user_ids.extend([leader, *joiners, *waiters, busy])

            group_id = _create_group(client, leader, dept_id)
            group_ids.append(group_id)

            # 1. Không có token -> 401
            res = client.post(f"/api/study-groups/{group_id}/join")
            assert res.status_code == 401
            print("✓ Join requires JWT (401) passed")

            # 2. Phòng còn Pending Approval -> không lộ ra ngoài (404)
            res = join(group_id, joiners[0])
            assert res.status_code == 404
            assert res.json()["errorCode"] == "GROUP_NOT_FOUND"
            print("✓ Pending Approval group is not joinable (404) passed")

            _run_sql(pool, "UPDATE study_groups SET status = 'Active' WHERE group_id = %s", (group_id,))

            # 3. Phòng bật duyệt -> Pending; gửi lại -> 409; Trưởng nhóm tham gia lại -> 409
            res = join(group_id, joiners[0])
            assert res.status_code == 201
            assert res.json()["data"]["result"] == "Pending"
            res = join(group_id, joiners[0])
            assert res.status_code == 409
            assert res.json()["errorCode"] == "JOIN_REQUEST_EXISTS"
            res = join(group_id, leader)
            assert res.status_code == 409
            assert res.json()["errorCode"] == "ALREADY_MEMBER"
            print("✓ Approval room creates Pending request; duplicates rejected passed")

            # 4. Tắt duyệt -> vào thẳng; đủ 5 người (gồm Trưởng nhóm) thì phòng tự chuyển Full
            _run_sql(pool, "DELETE FROM join_requests WHERE group_id = %s", (group_id,))
            _run_sql(pool, "UPDATE study_groups SET require_approval = FALSE WHERE group_id = %s", (group_id,))
            for index, user_id in enumerate(joiners):
                res = join(group_id, user_id)
                assert res.status_code == 201, res.text
                data = res.json()["data"]
                assert data["result"] == "Joined"
                assert data["groupStatus"] == ("Full" if index == 3 else "Active")
            assert _group_status(pool, group_id) == "Full"
            print("✓ Joins directly and auto-hides room when full passed")

            # 5. Phòng Full -> Waitlist (tối đa 2 người), người thứ 3 bị chặn
            res = join(group_id, waiters[0])
            assert res.status_code == 201
            assert res.json()["data"]["result"] == "Waitlisted"
            assert res.json()["data"]["waitlistPosition"] == 1
            res = join(group_id, waiters[0])
            assert res.status_code == 409
            assert res.json()["errorCode"] == "JOIN_REQUEST_EXISTS"
            res = join(group_id, waiters[1])
            assert res.status_code == 201
            assert res.json()["data"]["waitlistPosition"] == 2
            res = join(group_id, waiters[2])
            assert res.status_code == 409
            assert res.json()["errorCode"] == "WAITLIST_FULL"
            print("✓ Full room opens waitlist (max 2) passed")

            # 6. Phòng Private: sai / thiếu / đúng mã mời
            private_id = _create_group(
                client,
                leader,
                dept_id,
                privacy="Private",
                invite_code="abcd1234",
                require_approval=False,
            )
            group_ids.append(private_id)
            _run_sql(pool, "UPDATE study_groups SET status = 'Active' WHERE group_id = %s", (private_id,))
            res = join(private_id, waiters[2], invite_code="sai-ma-moi")
            assert res.status_code == 403
            assert res.json()["errorCode"] == "INVALID_INVITE_CODE"
            res = join(private_id, waiters[2])
            assert res.status_code == 403
            res = join(private_id, waiters[2], invite_code="abcd1234")
            assert res.status_code == 201
            assert res.json()["data"]["result"] == "Joined"
            print("✓ Private room checks invite code passed")

            # 7. [BR-03] Người đã có 10 nhóm không thể tham gia nhóm thứ 11
            for _ in range(10):
                group_ids.append(_create_group(client, busy, dept_id))
            res = join(group_id, busy)
            assert res.status_code == 409
            assert res.json()["errorCode"] == "MAX_GROUPS_REACHED"
            print("✓ 11th group blocked (409) passed")
        finally:
            with pool.connection() as conn:
                with conn.transaction():
                    for gid in group_ids:
                        conn.execute("DELETE FROM audit_logs WHERE entity_id = %s", (gid,))
                        conn.execute("DELETE FROM join_requests WHERE group_id = %s", (gid,))
                        conn.execute("DELETE FROM group_memberships WHERE group_id = %s", (gid,))
                        conn.execute("DELETE FROM study_groups WHERE group_id = %s", (gid,))
                    for uid in user_ids:
                        conn.execute("DELETE FROM users WHERE user_id = %s", (uid,))


if __name__ == "__main__":
    test_join_study_group_t15()
    print("\nALL TV-05 T-15 TESTS PASSED!")
