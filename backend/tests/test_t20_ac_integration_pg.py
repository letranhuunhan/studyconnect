"""
T-20 — Test tích hợp luồng Sprint 1-2 trên PostgreSQL 16 thật (DoD: AC-03, AC-05, AC-06, AC-07).

Gọi API thật qua TestClient (router + service + SQL), chỉ override get_current_user để đóng vai
từng người dùng. Tự động skip nếu không kết nối được PostgreSQL đã áp dụng migrations.

Chạy:  cd backend && TEST_DATABASE_URL=postgresql://... pytest -q tests/test_t20_ac_integration_pg.py
"""

from datetime import datetime, timedelta, timezone
import os
import unittest
from uuid import UUID, uuid4

os.environ.setdefault(
    "DATABASE_URL",
    "postgresql://postgres:postgres@localhost:5432/studyconnect",
)
os.environ.setdefault("DB_OPTIONAL_ON_STARTUP", "true")
os.environ.setdefault(
    "JWT_SECRET_KEY",
    "test-jwt-secret-key-at-least-32-chars-for-t20-ac",
)

from fastapi.testclient import TestClient
import psycopg
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.config.env import settings
from app.main import fastapi_app
from app.modules.auth.dependencies import get_current_user


def _can_connect_postgres(dsn: str) -> bool:
    try:
        with psycopg.connect(dsn, connect_timeout=2) as conn:
            conn.execute("SELECT 1 FROM study_groups LIMIT 0")
        return True
    except Exception:
        return False


class TestSprint12AcceptanceCriteria(unittest.TestCase):
    pool: ConnectionPool | None = None

    @classmethod
    def setUpClass(cls) -> None:
        dsn = os.environ.get("TEST_DATABASE_URL") or settings.database_url
        if not _can_connect_postgres(dsn):
            raise unittest.SkipTest(
                "PostgreSQL 16 chưa sẵn sàng hoặc chưa áp dụng migrations."
            )
        cls.pool = ConnectionPool(conninfo=dsn, min_size=1, max_size=4, open=False)
        cls.pool.open(wait=True)

    @classmethod
    def tearDownClass(cls) -> None:
        if cls.pool is not None:
            cls.pool.close()

    def setUp(self) -> None:
        self.suffix = uuid4().hex[:8]
        self.created_user_ids: list[UUID] = []
        self.created_group_ids: list[UUID] = []
        self.current_user: dict[str, object] = {}
        fastapi_app.dependency_overrides[get_db_pool] = lambda: self.pool
        fastapi_app.dependency_overrides[get_current_user] = lambda: self.current_user
        self.client = TestClient(fastapi_app)

    def tearDown(self) -> None:
        fastapi_app.dependency_overrides.clear()
        assert self.pool is not None
        with self.pool.connection() as conn:
            with conn.transaction():
                # Gom cả phòng do API tạo ra (AC-03 tạo phòng mới)
                if self.created_user_ids:
                    rows = conn.execute(
                        "SELECT group_id FROM study_groups WHERE created_by = ANY(%s)",
                        (self.created_user_ids,),
                    ).fetchall()
                    self.created_group_ids.extend(r[0] for r in rows)
                if self.created_group_ids:
                    conn.execute(
                        "DELETE FROM audit_logs WHERE entity_id = ANY(%s)",
                        (self.created_group_ids,),
                    )
                    conn.execute(
                        "DELETE FROM study_groups WHERE group_id = ANY(%s)",
                        (self.created_group_ids,),
                    )
                if self.created_user_ids:
                    conn.execute(
                        "DELETE FROM audit_logs WHERE actor_id = ANY(%s)",
                        (self.created_user_ids,),
                    )
                    conn.execute(
                        "DELETE FROM users WHERE user_id = ANY(%s)",
                        (self.created_user_ids,),
                    )

    # ------------------------------------------------------------------ helpers
    def _user(self, label: str) -> UUID:
        assert self.pool is not None
        with self.pool.connection() as conn:
            user_id = conn.execute(
                """
                INSERT INTO users (email, password_hash, full_name, status)
                VALUES (%s, 'dummy-hash', %s, 'Active'::account_status)
                RETURNING user_id
                """,
                (f"{label}_{self.suffix}@student.hcmus.edu.vn", label),
            ).fetchone()[0]
            conn.commit()
        self.created_user_ids.append(user_id)
        return user_id

    def _group(
        self,
        name: str,
        members: list[tuple[UUID, str]],
        *,
        status: str = "Active",
        max_members: int = 10,
        require_approval: bool = True,
    ) -> UUID:
        """Tạo phòng Public; members = [(user_id, role)], joined_at tăng dần 1h theo thứ tự."""
        assert self.pool is not None
        creator = members[0][0]
        base = datetime.now(timezone.utc) - timedelta(days=3)
        with self.pool.connection() as conn:
            with conn.transaction():
                group_id = conn.execute(
                    """
                    INSERT INTO study_groups (
                        name, subject_name, group_type, purpose, purpose_committed,
                        privacy, max_members, waitlist_limit, require_approval, status, created_by
                    )
                    VALUES (%s, 'CTDL', 'Ôn thi', 'Ôn thi cuối kỳ môn CTDL', TRUE,
                            'Public', %s, 5, %s, %s::group_status, %s)
                    RETURNING group_id
                    """,
                    (f"{name} {self.suffix}", max_members, require_approval, status, creator),
                ).fetchone()[0]
                for i, (uid, role) in enumerate(members):
                    conn.execute(
                        """
                        INSERT INTO group_memberships (group_id, user_id, group_role, is_active, joined_at)
                        VALUES (%s, %s, %s::member_group_role, TRUE, %s)
                        """,
                        (group_id, uid, role, base + timedelta(hours=i)),
                    )
        self.created_group_ids.append(group_id)
        return group_id

    def _as(self, user_id: UUID, role: str = "Student") -> None:
        self.current_user = {
            "id": str(user_id),
            "email": f"{user_id}@student.hcmus.edu.vn",
            "full_name": "Test User",
            "role": role,
            "faculty_id": None,
            "status": "Active",
        }

    def _scalar(self, sql: str, params: tuple) -> object:
        assert self.pool is not None
        with self.pool.connection() as conn:
            row = conn.execute(sql, params).fetchone()
        return None if row is None else row[0]

    def _is_active_member(self, group_id: UUID, user_id: UUID) -> bool:
        return bool(
            self._scalar(
                "SELECT is_active FROM group_memberships WHERE group_id = %s AND user_id = %s",
                (group_id, user_id),
            )
        )

    def _error_code(self, res) -> str:
        return res.json().get("errorCode")

    # ------------------------------------------------------------------ AC-03
    def test_ac03_max_10_active_groups_blocks_create_join_and_waitlist(self) -> None:
        student = self._user("ac03_student")
        owner = self._user("ac03_owner")
        filler = [self._user(f"ac03_f{i}") for i in range(4)]

        joined = [
            self._group(f"AC03 nhom {i}", [(owner, "Leader"), (student, "Member")])
            for i in range(10)
        ]
        open_group = self._group(
            "AC03 phong mo", [(owner, "Leader")], require_approval=False
        )
        full_group = self._group(
            "AC03 phong day",
            [(owner, "Leader")] + [(u, "Member") for u in filler],
            status="Full",
            max_members=5,
        )

        self._as(student)
        create_payload = {
            "name": f"AC03 phong moi {self.suffix}",
            "subject_name": "CTDL",
            "group_type": "Ôn thi",
            "purpose": "Ôn tập cuối kỳ môn CTDL",
            "purpose_committed": True,
        }

        # Đang ở 10 nhóm -> chặn cả 3 đường: tạo phòng, xin vào, đăng ký Waitlist
        res = self.client.post("/api/study-groups", json=create_payload)
        self.assertEqual(res.status_code, 409)
        self.assertEqual(self._error_code(res), "MAX_GROUPS_REACHED")

        res = self.client.post(f"/api/study-groups/{open_group}/join-requests", json={})
        self.assertEqual(res.status_code, 409)
        self.assertEqual(self._error_code(res), "MAX_GROUPS_REACHED")
        self.assertFalse(self._is_active_member(open_group, student))

        res = self.client.post(f"/api/study-groups/{full_group}/waitlist", json={})
        self.assertEqual(res.status_code, 409)
        self.assertEqual(self._error_code(res), "MAX_GROUPS_REACHED")

        res = self.client.get("/api/study-groups/me")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["data"]["activeGroupCount"], 10)

        # Rời 1 nhóm -> còn 9 -> tạo phòng được; phòng Pending Approval cũng tính vào trần
        res = self.client.post(f"/api/study-groups/{joined[0]}/leave", json={})
        self.assertEqual(res.status_code, 200)
        res = self.client.post("/api/study-groups", json=create_payload)
        self.assertEqual(res.status_code, 201, res.text)
        self.assertEqual(res.json()["data"]["status"], "Pending Approval")

        res = self.client.post(f"/api/study-groups/{open_group}/join-requests", json={})
        self.assertEqual(res.status_code, 409)
        self.assertEqual(self._error_code(res), "MAX_GROUPS_REACHED")

    # ------------------------------------------------------------------ AC-05
    def test_ac05_full_room_hidden_waitlist_max5_and_24h_hold(self) -> None:
        leader = self._user("ac05_leader")
        members = [self._user(f"ac05_m{i}") for i in range(4)]
        waiters = [self._user(f"ac05_w{i}") for i in range(6)]
        group_id = self._group(
            "AC05 phong day",
            [(leader, "Leader")] + [(m, "Member") for m in members],
            status="Full",
            max_members=5,
        )

        # Phòng Full bị ẩn khỏi tìm kiếm nhưng vẫn mở được qua link trực tiếp
        self._as(waiters[0])
        res = self.client.get("/api/study-groups", params={"q": self.suffix})
        self.assertEqual(res.status_code, 200)
        found_ids = [g["groupId"] for g in res.json()["data"]["items"]]
        self.assertNotIn(str(group_id), found_ids)

        res = self.client.get(f"/api/study-groups/{group_id}")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["data"]["status"], "Full")

        # Xin vào trực tiếp bị hướng sang Waitlist
        res = self.client.post(f"/api/study-groups/{group_id}/join-requests", json={})
        self.assertEqual(res.status_code, 409)
        self.assertEqual(self._error_code(res), "GROUP_FULL_USE_WAITLIST")

        # Waitlist tối đa 5 người, người thứ 6 bị chặn
        for pos, waiter in enumerate(waiters[:5], start=1):
            self._as(waiter)
            res = self.client.post(f"/api/study-groups/{group_id}/waitlist", json={})
            self.assertEqual(res.status_code, 201, res.text)
            self.assertEqual(res.json()["data"]["waitlistPosition"], pos)
        self._as(waiters[5])
        res = self.client.post(f"/api/study-groups/{group_id}/waitlist", json={})
        self.assertEqual(res.status_code, 409)
        self.assertEqual(self._error_code(res), "WAITLIST_FULL")

        # Một thành viên rời -> người đầu hàng đợi được giữ chỗ 24h, phòng vẫn Full
        self._as(members[0])
        self.assertEqual(
            self.client.post(f"/api/study-groups/{group_id}/leave", json={}).status_code, 200
        )
        hold_hours = self._scalar(
            """
            SELECT EXTRACT(EPOCH FROM (offer_expires_at - slot_offered_at)) / 3600
            FROM join_requests
            WHERE group_id = %s AND user_id = %s AND status = 'Waitlisted'
            """,
            (group_id, waiters[0]),
        )
        self.assertAlmostEqual(float(hold_hours), 24.0, places=2)
        self.assertEqual(
            self._scalar("SELECT status FROM study_groups WHERE group_id = %s", (group_id,)),
            "Full",
        )

        # Người chưa được mời không nhận chỗ được; người được mời nhận chỗ thành công
        self._as(waiters[1])
        res = self.client.post(f"/api/study-groups/{group_id}/waitlist/accept")
        self.assertEqual(res.status_code, 403)
        self.assertEqual(self._error_code(res), "NO_ACTIVE_WAITLIST_OFFER")

        self._as(waiters[0])
        res = self.client.post(f"/api/study-groups/{group_id}/waitlist/accept")
        self.assertEqual(res.status_code, 200, res.text)
        self.assertTrue(self._is_active_member(group_id, waiters[0]))

        # Thành viên khác rời -> waiters[1] được mời; cho quá hạn 24h thì không nhận được nữa
        self._as(members[1])
        self.assertEqual(
            self.client.post(f"/api/study-groups/{group_id}/leave", json={}).status_code, 200
        )
        assert self.pool is not None
        with self.pool.connection() as conn:
            updated = conn.execute(
                """
                UPDATE join_requests
                SET slot_offered_at = NOW() - INTERVAL '25 hours',
                    offer_expires_at = NOW() - INTERVAL '1 hour'
                WHERE group_id = %s AND user_id = %s AND slot_offered_at IS NOT NULL
                """,
                (group_id, waiters[1]),
            ).rowcount
            conn.commit()
        self.assertEqual(updated, 1)

        self._as(waiters[1])
        res = self.client.post(f"/api/study-groups/{group_id}/waitlist/accept")
        self.assertEqual(res.status_code, 400)
        self.assertEqual(self._error_code(res), "WAITLIST_OFFER_EXPIRED")
        self.assertFalse(self._is_active_member(group_id, waiters[1]))

    # ------------------------------------------------------------------ AC-06
    def test_ac06_only_leader_or_vice_approve_and_auto_approve_when_off(self) -> None:
        leader = self._user("ac06_leader")
        vice = self._user("ac06_vice")
        member = self._user("ac06_member")
        outsider = self._user("ac06_outsider")
        applicants = [self._user(f"ac06_a{i}") for i in range(4)]
        group_id = self._group(
            "AC06 phong duyet",
            [(leader, "Leader"), (vice, "ViceLeader"), (member, "Member")],
            require_approval=True,
        )

        # Bật duyệt: yêu cầu ở trạng thái Pending, chưa thành thành viên
        request_ids = []
        for applicant in applicants[:2]:
            self._as(applicant)
            res = self.client.post(f"/api/study-groups/{group_id}/join-requests", json={})
            self.assertEqual(res.status_code, 201, res.text)
            self.assertEqual(res.json()["data"]["joinOutcome"], "PENDING_APPROVAL")
            request_ids.append(res.json()["data"]["requestId"])
            self.assertFalse(self._is_active_member(group_id, applicant))

        approve_url = f"/api/study-groups/{group_id}/join-requests/{request_ids[0]}/approve"

        # Member thường và người ngoài nhóm không được duyệt
        self._as(member)
        res = self.client.post(approve_url)
        self.assertEqual(res.status_code, 403)
        self.assertEqual(self._error_code(res), "GROUP_ROLE_FORBIDDEN")
        self._as(outsider)
        res = self.client.post(approve_url)
        self.assertEqual(res.status_code, 403)
        self.assertEqual(self._error_code(res), "NOT_GROUP_MEMBER")

        # ViceLeader duyệt được; Leader từ chối được (kèm lý do)
        self._as(vice)
        res = self.client.post(approve_url)
        self.assertEqual(res.status_code, 200, res.text)
        self.assertTrue(self._is_active_member(group_id, applicants[0]))

        self._as(leader)
        res = self.client.post(
            f"/api/study-groups/{group_id}/join-requests/{request_ids[1]}/reject",
            json={"reason": "Phòng chỉ nhận sinh viên đã học CTDL."},
        )
        self.assertEqual(res.status_code, 200, res.text)
        self.assertFalse(self._is_active_member(group_id, applicants[1]))

        # Chỉ Leader được tắt chế độ duyệt
        self._as(vice)
        res = self.client.patch(f"/api/study-groups/{group_id}", json={"requireApproval": False})
        self.assertEqual(res.status_code, 403)
        self._as(leader)
        res = self.client.patch(f"/api/study-groups/{group_id}", json={"requireApproval": False})
        self.assertEqual(res.status_code, 200, res.text)

        # Tắt duyệt + đủ điều kiện -> vào ngay
        self._as(applicants[2])
        res = self.client.post(f"/api/study-groups/{group_id}/join-requests", json={})
        self.assertEqual(res.status_code, 200, res.text)
        self.assertEqual(res.json()["data"]["joinOutcome"], "JOINED_IMMEDIATELY")
        self.assertTrue(self._is_active_member(group_id, applicants[2]))

        # Tắt duyệt nhưng không đủ điều kiện (đã ở 10 nhóm) -> không tự duyệt
        busy = applicants[3]
        for i in range(10):
            self._group(f"AC06 nhom phu {i}", [(leader, "Leader"), (busy, "Member")])
        self._as(busy)
        res = self.client.post(f"/api/study-groups/{group_id}/join-requests", json={})
        self.assertEqual(res.status_code, 409)
        self.assertEqual(self._error_code(res), "MAX_GROUPS_REACHED")
        self.assertFalse(self._is_active_member(group_id, busy))

    # ------------------------------------------------------------------ AC-07
    def test_ac07_leader_succession_order_and_immediate_revoke(self) -> None:
        leader = self._user("ac07_leader")
        oldest = self._user("ac07_oldest")
        vice = self._user("ac07_vice")
        designated = self._user("ac07_designated")
        # joined_at: leader < oldest < vice < designated
        group_id = self._group(
            "AC07 ke nhiem",
            [
                (leader, "Leader"),
                (oldest, "Member"),
                (vice, "ViceLeader"),
                (designated, "Member"),
            ],
        )
        assert self.pool is not None
        with self.pool.connection() as conn:
            with conn.transaction():
                file_id = conn.execute(
                    """
                    INSERT INTO group_files (group_id, owner_id, file_name, mime_type, file_size_bytes, storage_key)
                    VALUES (%s, %s, 'de_cuong.pdf', 'application/pdf', 1024, %s)
                    RETURNING file_id
                    """,
                    (group_id, oldest, f"t20/{self.suffix}"),
                ).fetchone()[0]
                conn.execute(
                    """
                    INSERT INTO file_download_requests (file_id, requester_id, status)
                    VALUES (%s, %s, 'Approved'::download_request_status),
                           (%s, %s, 'Pending'::download_request_status)
                    """,
                    (file_id, leader, file_id, designated),
                )

        def leave(user_id: UUID, body: dict) -> dict:
            self._as(user_id)
            res = self.client.post(f"/api/study-groups/{group_id}/leave", json=body)
            self.assertEqual(res.status_code, 200, res.text)
            return res.json()["data"]

        def role_of(user_id: UUID) -> str:
            return str(
                self._scalar(
                    "SELECT group_role FROM group_memberships WHERE group_id = %s AND user_id = %s",
                    (group_id, user_id),
                )
            )

        def download_status(user_id: UUID) -> str:
            return str(
                self._scalar(
                    "SELECT status FROM file_download_requests WHERE file_id = %s AND requester_id = %s",
                    (file_id, user_id),
                )
            )

        # Ưu tiên 1: người được chỉ định (dù ViceLeader vào trước)
        data = leave(leader, {"successorId": str(designated)})
        self.assertEqual(data["newLeaderId"], str(designated))
        self.assertEqual(data["successionReason"], "designated")
        self.assertEqual(role_of(designated), "Leader")

        # Thu hồi quyền tức thì với người vừa rời: hết quyền tải, hết quyền xem nhóm
        self.assertFalse(self._is_active_member(group_id, leader))
        self.assertEqual(download_status(leader), "Revoked")
        self._as(leader)
        res = self.client.get(f"/api/study-groups/{group_id}/members")
        self.assertEqual(res.status_code, 403)
        self.assertEqual(self._error_code(res), "NOT_GROUP_MEMBER")

        # Ưu tiên 2: không chỉ định -> ViceLeader; quyền tải đang chờ của người rời cũng bị thu hồi
        data = leave(designated, {})
        self.assertEqual(data["newLeaderId"], str(vice))
        self.assertEqual(data["successionReason"], "vice_leader")
        self.assertEqual(download_status(designated), "Revoked")

        # Ưu tiên 3: không còn ViceLeader -> thành viên vào nhóm lâu nhất
        member_late = self._user("ac07_late")
        with self.pool.connection() as conn:
            conn.execute(
                """
                INSERT INTO group_memberships (group_id, user_id, group_role, is_active, joined_at)
                VALUES (%s, %s, 'Member', TRUE, NOW())
                """,
                (group_id, member_late),
            )
            conn.commit()
        data = leave(vice, {"successorId": None})
        self.assertEqual(data["newLeaderId"], str(oldest))
        self.assertEqual(data["successionReason"], "longest_member")

        # Chỉ định người không còn trong nhóm -> bị từ chối, không đổi Trưởng nhóm
        self._as(oldest)
        res = self.client.post(
            f"/api/study-groups/{group_id}/leave", json={"successorId": str(leader)}
        )
        self.assertGreaterEqual(res.status_code, 400)
        self.assertEqual(role_of(oldest), "Leader")
