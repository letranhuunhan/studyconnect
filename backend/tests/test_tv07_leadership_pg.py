"""
Integration tests chạy SQL thật trên PostgreSQL 16 cho Task T-17 (TV-07).
Tự động bỏ qua (skip) nếu PostgreSQL không chạy ở môi trường hiện tại;
khi có DATABASE_URL thật (local PostgreSQL / CI / Reviewer), kiểm chứng đầy đủ
schema 001_init_schema.sql, cast ENUM, transaction khóa bi quan, BR-10, OPEN-05, AD-05.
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
    "test-jwt-secret-key-at-least-32-chars-for-tv07-pg",
)

from fastapi.testclient import TestClient
import psycopg
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.config.env import settings
from app.main import fastapi_app
from app.modules.auth.dependencies import get_current_user
from app.modules.chat import socket_service


def _can_connect_postgres(dsn: str) -> bool:
    try:
        with psycopg.connect(dsn, connect_timeout=2) as conn:
            conn.execute("SELECT 1 FROM study_groups LIMIT 0")
        return True
    except Exception:
        return False


class TestGroupLeadershipPostgresIntegration(unittest.TestCase):
    pool: ConnectionPool | None = None

    @classmethod
    def setUpClass(cls) -> None:
        dsn = os.environ.get("TEST_DATABASE_URL") or settings.database_url
        if not _can_connect_postgres(dsn):
            raise unittest.SkipTest(
                "PostgreSQL 16 chưa sẵn sàng hoặc chưa áp dụng schema 001_init_schema.sql."
            )
        cls.pool = ConnectionPool(conninfo=dsn, min_size=1, max_size=4, open=False)
        cls.pool.open(wait=True)

    @classmethod
    def tearDownClass(cls) -> None:
        if cls.pool is not None:
            cls.pool.close()

    def setUp(self) -> None:
        assert self.pool is not None
        self.suffix = uuid4().hex[:8]
        self.created_user_ids: list[UUID] = []
        self.created_dept_ids: list[UUID] = []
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
                        "DELETE FROM users WHERE user_id = ANY(%s)",
                        (self.created_user_ids,),
                    )
                if self.created_dept_ids:
                    conn.execute(
                        "DELETE FROM departments WHERE department_id = ANY(%s)",
                        (self.created_dept_ids,),
                    )

    def _create_department(self, code: str, name: str) -> UUID:
        assert self.pool is not None
        with self.pool.connection() as conn:
            row = conn.execute(
                "INSERT INTO departments (code, name) VALUES (%s, %s) RETURNING department_id",
                (f"{code}_{self.suffix}", name),
            ).fetchone()
            conn.commit()
        dept_id = row[0]
        self.created_dept_ids.append(dept_id)
        return dept_id

    def _create_user(self, label: str, status: str = "Active") -> UUID:
        assert self.pool is not None
        with self.pool.connection() as conn:
            row = conn.execute(
                """
                INSERT INTO users (email, password_hash, full_name, status)
                VALUES (%s, 'dummy-hash', %s, %s::account_status)
                RETURNING user_id
                """,
                (f"{label}_{self.suffix}@student.hcmus.edu.vn", label, status),
            ).fetchone()
            conn.commit()
        user_id = row[0]
        self.created_user_ids.append(user_id)
        return user_id

    def _set_actor(self, user_id: UUID, role: str = "Student") -> None:
        self.current_user = {
            "id": str(user_id),
            "email": f"{user_id}@student.hcmus.edu.vn",
            "full_name": "Test User",
            "role": role,
            "faculty_id": None,
            "status": "Active",
        }

    def test_end_to_end_leadership_succession_open05_and_archive_on_postgres(self) -> None:
        assert self.pool is not None
        dept_a = self._create_department("CNTT", "Khoa CNTT")
        dept_b = self._create_department("TOAN", "Khoa Toán")

        leader_id = self._create_user("leader")
        vice_id = self._create_user("vice")
        member_id = self._create_user("member")
        moderator_id = self._create_user("moderator")
        school_admin_id = self._create_user("school_admin")
        dept_admin_a_id = self._create_user("dept_admin_a")
        dept_admin_b_id = self._create_user("dept_admin_b")
        waitlist_user_id = self._create_user("waitlist_user")

        base_time = datetime.now(timezone.utc) - timedelta(days=2)
        with self.pool.connection() as conn:
            with conn.transaction():
                conn.execute(
                    """
                    INSERT INTO user_role_assignments (user_id, role, department_id)
                    VALUES
                        (%s, 'SchoolAdmin'::system_role_type, NULL),
                        (%s, 'DepartmentAdmin'::system_role_type, %s),
                        (%s, 'DepartmentAdmin'::system_role_type, %s),
                        (%s, 'Moderator'::system_role_type, %s)
                    """,
                    (
                        school_admin_id,
                        dept_admin_a_id,
                        dept_a,
                        dept_admin_b_id,
                        dept_b,
                        moderator_id,
                        dept_b,
                    ),
                )
                group_id = conn.execute(
                    """
                    INSERT INTO study_groups (
                        name, subject_name, group_type, department_id, purpose,
                        purpose_committed, privacy, max_members, waitlist_limit,
                        require_approval, status, created_by
                    )
                    VALUES (
                        'Nhóm PG T-17', 'CSDL', 'Ôn thi', %s, 'Ôn thi cuối kỳ CSDL',
                        TRUE, 'Public', 5, 5, TRUE, 'Active'::group_status, %s
                    )
                    RETURNING group_id
                    """,
                    (dept_a, leader_id),
                ).fetchone()[0]
                self.created_group_ids.append(group_id)

                conn.execute(
                    """
                    INSERT INTO group_memberships (group_id, user_id, group_role, is_active, joined_at)
                    VALUES
                        (%s, %s, 'Leader'::member_group_role, TRUE, %s),
                        (%s, %s, 'Member'::member_group_role, TRUE, %s),
                        (%s, %s, 'Member'::member_group_role, TRUE, %s)
                    """,
                    (
                        group_id,
                        leader_id,
                        base_time,
                        group_id,
                        member_id,
                        base_time + timedelta(hours=1),
                        group_id,
                        vice_id,
                        base_time + timedelta(hours=2),
                    ),
                )
                file_id = conn.execute(
                    """
                    INSERT INTO group_files (group_id, owner_id, file_name, mime_type, file_size_bytes, storage_key)
                    VALUES (%s, %s, 'de_cuong.pdf', 'application/pdf', 1024, 'k1')
                    RETURNING file_id
                    """,
                    (group_id, leader_id),
                ).fetchone()[0]
                conn.execute(
                    """
                    INSERT INTO file_download_requests (file_id, requester_id, status)
                    VALUES (%s, %s, 'Approved'::download_request_status)
                    """,
                    (file_id, leader_id),
                )

        # P1-1: Moderator không thuộc nhóm bị chặn 403 NOT_GROUP_MEMBER
        self._set_actor(moderator_id, "Moderator")
        self.assertEqual(
            self.client.get(f"/api/study-groups/{group_id}/members").status_code,
            403,
        )

        # Bổ nhiệm vice_id lên ViceLeader
        self._set_actor(leader_id, "Student")
        res_appoint = self.client.patch(
            f"/api/study-groups/{group_id}/members/{vice_id}/role",
            json={"groupRole": "ViceLeader"},
        )
        self.assertEqual(res_appoint.status_code, 200)

        # Socket.IO DB check trước khi rời nhóm phải trả True
        self.assertTrue(
            socket_service._check_active_group_access(str(group_id), str(leader_id))
        )

        # BR-10 Priority 2: Leader rời nhóm không chỉ định -> ViceLeader kế nhiệm + OPEN-05 revoke
        res_leave_leader = self.client.post(f"/api/study-groups/{group_id}/leave", json={})
        self.assertEqual(res_leave_leader.status_code, 200)
        self.assertEqual(res_leave_leader.json()["data"]["newLeaderId"], str(vice_id))
        self.assertEqual(res_leave_leader.json()["data"]["successionReason"], "vice_leader")
        self.assertFalse(
            socket_service._check_active_group_access(str(group_id), str(leader_id))
        )

        # Chuyển Trưởng nhóm sang member_id rồi member_id rời (không còn ai) -> Archived + P1-3
        self._set_actor(vice_id, "Student")
        self.assertEqual(
            self.client.post(
                f"/api/study-groups/{group_id}/transfer-leadership",
                json={"newLeaderId": str(member_id)},
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(f"/api/study-groups/{group_id}/leave").status_code,
            200,
        )

        with self.pool.connection() as conn:
            conn.execute(
                """
                INSERT INTO join_requests (group_id, user_id, status, waitlist_position)
                VALUES (%s, %s, 'Pending'::join_request_status, NULL)
                """,
                (group_id, waitlist_user_id),
            )
            conn.commit()

        self._set_actor(member_id, "Student")
        res_last = self.client.post(f"/api/study-groups/{group_id}/leave")
        self.assertEqual(res_last.status_code, 200)
        self.assertEqual(res_last.json()["data"]["groupStatus"], "Archived")

        with self.pool.connection() as conn:
            req_status = conn.execute(
                "SELECT status::text FROM join_requests WHERE group_id = %s AND user_id = %s",
                (group_id, waitlist_user_id),
            ).fetchone()[0]
            self.assertEqual(req_status, "Cancelled")

            notified_admins = {
                row[0]
                for row in conn.execute(
                    """
                    SELECT user_id FROM notifications
                    WHERE link_url = %s AND title LIKE '%%tự động lưu trữ%%'
                    """,
                    (f"/groups/{group_id}",),
                ).fetchall()
            }
            self.assertIn(school_admin_id, notified_admins)
            self.assertIn(dept_admin_a_id, notified_admins)
            self.assertNotIn(dept_admin_b_id, notified_admins)


if __name__ == "__main__":
    unittest.main()
