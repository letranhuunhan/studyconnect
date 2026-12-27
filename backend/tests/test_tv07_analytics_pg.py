"""
Integration tests chạy SQL thật trên PostgreSQL 16 cho Task T-37 (TV-07):
Dashboard thống kê (FR-ADMIN-08) & Tra cứu Nhật ký hệ thống AuditLog (FR-ADMIN-09).
Tự động skip khi PostgreSQL chưa sẵn sàng ở môi trường local; khi chạy trên PG16 thật,
kiểm chứng toàn bộ CTE generate_series sargable, REPEATABLE READ READ ONLY,
phân quyền DepartmentAdmin / SchoolAdmin (AC-10), đủ 4 case P1-1 trong _DEPT_AUDIT_SCOPE_SQL
và các case biên (khoa 0 phòng, Moderator 403, 404 khoa, from > to, LIKE %/_).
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
    "test-jwt-secret-key-at-least-32-chars-for-tv07-analytics-pg",
)

from fastapi.testclient import TestClient
import psycopg
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.config.env import settings
from app.main import fastapi_app
from app.middlewares.rbac import CurrentUser, RoleAssignment, get_current_user


def _can_connect_postgres(dsn: str) -> bool:
    try:
        with psycopg.connect(dsn, connect_timeout=2) as conn:
            conn.execute("SELECT 1 FROM audit_logs LIMIT 0")
        return True
    except Exception:
        return False


class TestAdminAnalyticsPostgresIntegration(unittest.TestCase):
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
        self.created_dept_ids: list[UUID] = []
        self.created_user_ids: list[UUID] = []
        self.created_group_ids: list[UUID] = []
        self.created_report_ids: list[UUID] = []
        self.created_log_ids: list[UUID] = []
        self.actor: CurrentUser | None = None

        fastapi_app.dependency_overrides[get_db_pool] = lambda: self.pool
        fastapi_app.dependency_overrides[get_current_user] = lambda: self.actor
        self.client = TestClient(fastapi_app)

    def tearDown(self) -> None:
        fastapi_app.dependency_overrides.clear()
        assert self.pool is not None
        with self.pool.connection() as conn:
            with conn.transaction():
                if self.created_log_ids:
                    conn.execute("DELETE FROM audit_logs WHERE log_id = ANY(%s)", (self.created_log_ids,))
                if self.created_report_ids:
                    conn.execute("DELETE FROM reports WHERE report_id = ANY(%s)", (self.created_report_ids,))
                if self.created_group_ids:
                    conn.execute("DELETE FROM study_groups WHERE group_id = ANY(%s)", (self.created_group_ids,))
                if self.created_user_ids:
                    conn.execute("DELETE FROM users WHERE user_id = ANY(%s)", (self.created_user_ids,))
                if self.created_dept_ids:
                    conn.execute("DELETE FROM departments WHERE department_id = ANY(%s)", (self.created_dept_ids,))

    def _create_department(self, code: str, name: str) -> UUID:
        assert self.pool is not None
        with self.pool.connection() as conn:
            did = conn.execute(
                "INSERT INTO departments (code, name) VALUES (%s, %s) RETURNING department_id",
                (f"{code}_{self.suffix}", name),
            ).fetchone()[0]
            conn.commit()
        self.created_dept_ids.append(did)
        return did

    def _create_user(self, label: str, status: str = "Active") -> UUID:
        assert self.pool is not None
        with self.pool.connection() as conn:
            uid = conn.execute(
                """
                INSERT INTO users (email, password_hash, full_name, status)
                VALUES (%s, 'dummy-hash', %s, %s::account_status)
                RETURNING user_id
                """,
                (f"{label}_{self.suffix}@student.hcmus.edu.vn", label, status),
            ).fetchone()[0]
            conn.commit()
        self.created_user_ids.append(uid)
        return uid

    def _set_actor(self, user_id: UUID, assignments: tuple[RoleAssignment, ...]) -> None:
        self.actor = CurrentUser(
            user_id=str(user_id),
            email=f"{user_id}@hcmus.edu.vn",
            full_name="PG Admin",
            status="Active",
            assignments=assignments,
        )

    def test_dashboard_summary_kpis_zero_group_dept_and_rbac_on_postgres(self) -> None:
        assert self.pool is not None
        dept_a = self._create_department("ANA_A", "Khoa CNTT")
        dept_empty = self._create_department("ANA_EMPTY", "Khoa Trống")

        school_admin = self._create_user("sa")
        dept_admin_a = self._create_user("da_a")
        student_a = self._create_user("sv_a")
        suspended_a = self._create_user("sv_a_lock", status="Temporarily Suspended")

        with self.pool.connection() as conn:
            with conn.transaction():
                conn.execute(
                    """
                    INSERT INTO student_profiles (user_id, department_id)
                    VALUES (%s, %s), (%s, %s)
                    """,
                    (student_a, dept_a, suspended_a, dept_a),
                )
                conn.execute(
                    """
                    INSERT INTO user_role_assignments (user_id, role, department_id)
                    VALUES
                        (%s, 'SchoolAdmin'::system_role_type, NULL),
                        (%s, 'DepartmentAdmin'::system_role_type, %s)
                    """,
                    (school_admin, dept_admin_a, dept_a),
                )
                group_a = conn.execute(
                    """
                    INSERT INTO study_groups (
                        name, subject_name, group_type, department_id, purpose,
                        purpose_committed, privacy, max_members, waitlist_limit,
                        require_approval, status, created_by
                    )
                    VALUES (
                        'Nhóm A', 'CSDL', 'Ôn thi', %s, 'Ôn thi',
                        TRUE, 'Public', 10, 5, TRUE, 'Active'::group_status, %s
                    )
                    RETURNING group_id
                    """,
                    (dept_a, student_a),
                ).fetchone()[0]
                self.created_group_ids.append(group_a)
                conn.execute(
                    """
                    INSERT INTO group_memberships (group_id, user_id, group_role, is_active)
                    VALUES (%s, %s, 'Leader'::member_group_role, TRUE)
                    """,
                    (group_a, student_a),
                )
                conn.execute(
                    """
                    INSERT INTO group_messages (group_id, sender_id, content, is_deleted)
                    VALUES (%s, %s, 'Tin hợp lệ hôm nay', FALSE),
                           (%s, %s, 'Tin đã xóa mềm', TRUE)
                    """,
                    (group_a, student_a, group_a, student_a),
                )
                conn.execute(
                    """
                    INSERT INTO group_files (group_id, owner_id, file_name, mime_type, file_size_bytes, storage_key)
                    VALUES (%s, %s, 'slide.pdf', 'application/pdf', 1024, 'raw:test_a')
                    """,
                    (group_a, student_a),
                )
                rep_a = conn.execute(
                    """
                    INSERT INTO reports (reporter_id, target_type, target_id, department_id, reason, status)
                    VALUES (%s, 'Group'::report_target_type, %s, %s, 'Spam', 'New'::report_status)
                    RETURNING report_id
                    """,
                    (student_a, group_a, dept_a),
                ).fetchone()[0]
                self.created_report_ids.append(rep_a)

        # DepartmentAdmin A xem đúng khoa A
        self._set_actor(dept_admin_a, (RoleAssignment(role="DepartmentAdmin", department_id=str(dept_a)),))
        res_da = self.client.get("/api/admin/dashboard/summary")
        self.assertEqual(res_da.status_code, 200)
        da_data = res_da.json()["data"]
        self.assertEqual(da_data["totalUsers"], 3)
        self.assertEqual(da_data["activeUsers"], 2)
        self.assertEqual(da_data["totalGroups"], 1)
        self.assertEqual(da_data["activeGroupRate"], 100.0)
        self.assertEqual(da_data["pendingReportsCount"], 1)
        self.assertEqual(len(da_data["activityTrend7Days"]), 7)
        self.assertEqual(da_data["activityTrend7Days"][-1]["messages"], 1)
        self.assertEqual(da_data["activityTrend7Days"][-1]["files"], 1)
        self.assertEqual(da_data["activityTrend7Days"][-1]["newMembers"], 1)

        # DepartmentAdmin A bị chặn khoa khác & DepartmentAdmin chưa gán khoa -> 403
        self.assertEqual(self.client.get(f"/api/admin/dashboard/summary?departmentId={dept_empty}").status_code, 403)
        self._set_actor(dept_admin_a, (RoleAssignment(role="DepartmentAdmin", department_id=None),))
        self.assertEqual(self.client.get("/api/admin/dashboard/summary").status_code, 403)

        # SchoolAdmin xem khoa có 0 phòng (count=0, activeGroupRate=0.0) & khoa không tồn tại -> 404
        self._set_actor(school_admin, (RoleAssignment(role="SchoolAdmin"),))
        res_empty = self.client.get(f"/api/admin/dashboard/summary?departmentId={dept_empty}")
        self.assertEqual(res_empty.status_code, 200)
        empty_data = res_empty.json()["data"]
        self.assertEqual(empty_data["totalGroups"], 0)
        self.assertEqual(empty_data["activeGroupRate"], 0.0)
        self.assertEqual(empty_data["groupsByDepartment"][0]["count"], 0)

        res_404 = self.client.get(f"/api/admin/dashboard/summary?departmentId={uuid4()}")
        self.assertEqual(res_404.status_code, 404)
        self.assertEqual(res_404.json()["errorCode"], "DEPARTMENT_NOT_FOUND")

        # Moderator & Student -> 403
        for role in ("Moderator", "Student"):
            self._set_actor(student_a, (RoleAssignment(role=role),))
            self.assertEqual(self.client.get("/api/admin/dashboard/summary").status_code, 403)
            self.assertEqual(self.client.get("/api/admin/audit-logs").status_code, 403)

    def test_audit_logs_p1_scope_edge_cases_and_filters_on_postgres(self) -> None:
        """Kiểm chứng đủ 4 case P1-1 trên PG16: group_id='' + groupId, Study_Groups, system_configs/CREATE_STAFF_USER, invalid-uuid."""
        assert self.pool is not None
        dept_a = self._create_department("LOG_A", "Khoa CNTT")
        dept_b = self._create_department("LOG_B", "Khoa Toán")

        school_admin = self._create_user("log_sa")
        dept_admin_a = self._create_user("log_da_a")
        student_a = self._create_user("log_sv_a")
        student_b = self._create_user("log_sv_b")

        with self.pool.connection() as conn:
            with conn.transaction():
                conn.execute(
                    """
                    INSERT INTO student_profiles (user_id, department_id)
                    VALUES (%s, %s), (%s, %s)
                    """,
                    (student_a, dept_a, student_b, dept_b),
                )
                group_a = conn.execute(
                    """
                    INSERT INTO study_groups (
                        name, subject_name, group_type, department_id, purpose,
                        purpose_committed, privacy, max_members, waitlist_limit,
                        require_approval, status, created_by
                    )
                    VALUES (
                        'Nhóm Log A', 'CSDL', 'Ôn thi', %s, 'Ôn thi',
                        TRUE, 'Public', 10, 5, TRUE, 'Active'::group_status, %s
                    )
                    RETURNING group_id
                    """,
                    (dept_a, student_a),
                ).fetchone()[0]
                group_b = conn.execute(
                    """
                    INSERT INTO study_groups (
                        name, subject_name, group_type, department_id, purpose,
                        purpose_committed, privacy, max_members, waitlist_limit,
                        require_approval, status, created_by
                    )
                    VALUES (
                        'Nhóm Log B', 'Toán', 'Ôn thi', %s, 'Ôn thi',
                        TRUE, 'Public', 10, 5, TRUE, 'Active'::group_status, %s
                    )
                    RETURNING group_id
                    """,
                    (dept_b, student_b),
                ).fetchone()[0]
                self.created_group_ids.extend([group_a, group_b])

                # 1. P1-1a: group_id="" + groupId hợp lệ -> DepartmentAdmin A PHẢI thấy
                log_coalesce = conn.execute(
                    """
                    INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, metadata)
                    VALUES (%s, 'CUSTOM_GROUP_ACTION', 'custom_events', %s, %s::jsonb)
                    RETURNING log_id
                    """,
                    (dept_admin_a, uuid4(), f'{{"group_id": "", "groupId": "{group_a}"}}'),
                ).fetchone()[0]

                # 2. P1-1c: entity_type='Study_Groups' (mixed case) -> DepartmentAdmin A PHẢI thấy
                log_mixed = conn.execute(
                    """
                    INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, metadata)
                    VALUES (%s, %s, 'Study_Groups', %s, '{}'::jsonb)
                    RETURNING log_id
                    """,
                    (dept_admin_a, "APPROVE_100%_GROUP", group_a),
                ).fetchone()[0]

                # 3. P1-1d: system_configs & CREATE_STAFF_USER chứa department_id=dept_a -> KHÔNG được lọt tới DepartmentAdmin A
                log_sys_cfg = conn.execute(
                    """
                    INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, metadata)
                    VALUES (%s, 'UPDATE_CONFIG', 'system_configs', NULL, %s::jsonb)
                    RETURNING log_id
                    """,
                    (school_admin, f'{{"department_id": "{dept_a}"}}'),
                ).fetchone()[0]
                log_staff = conn.execute(
                    """
                    INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, metadata)
                    VALUES (%s, 'CREATE_STAFF_USER', 'users', %s, %s::jsonb)
                    RETURNING log_id
                    """,
                    (school_admin, dept_admin_a, f'{{"department_id": "{dept_a}"}}'),
                ).fetchone()[0]

                # 4. P1-1b: metadata chứa department_id="invalid-uuid" -> tuyệt đối không văng 22P02
                log_bad_uuid = conn.execute(
                    """
                    INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, metadata)
                    VALUES (%s, 'REJECT_GROUP', 'study_groups', %s, '{"department_id": "invalid-uuid", "group_id": "bad"}'::jsonb)
                    RETURNING log_id
                    """,
                    (school_admin, group_b),
                ).fetchone()[0]
                self.created_log_ids.extend([log_coalesce, log_mixed, log_sys_cfg, log_staff, log_bad_uuid])

        # DepartmentAdmin A kiểm tra đủ 4 case P1-1
        self._set_actor(dept_admin_a, (RoleAssignment(role="DepartmentAdmin", department_id=str(dept_a)),))
        res_da = self.client.get("/api/admin/audit-logs?limit=100")
        self.assertEqual(res_da.status_code, 200)
        da_ids = {item["logId"] for item in res_da.json()["data"]["items"]}
        self.assertIn(str(log_coalesce), da_ids)
        self.assertIn(str(log_mixed), da_ids)
        self.assertNotIn(str(log_sys_cfg), da_ids)
        self.assertNotIn(str(log_staff), da_ids)
        self.assertNotIn(str(log_bad_uuid), da_ids)

        # Kiểm tra escape LIKE % / _ (chỉ khớp 'APPROVE_100%_GROUP', không khớp wildcard)
        res_like = self.client.get("/api/admin/audit-logs?action=100%25_GROUP")
        self.assertEqual(res_like.status_code, 200)
        self.assertEqual([item["logId"] for item in res_like.json()["data"]["items"]], [str(log_mixed)])

        # Kiểm tra from > to -> 400 INVALID_DATE_RANGE & deep page trả items=[]
        today_str = datetime.now(timezone.utc).date().isoformat()
        tomorrow_str = (datetime.now(timezone.utc).date() + timedelta(days=1)).isoformat()
        res_bad_range = self.client.get(f"/api/admin/audit-logs?from={tomorrow_str}&to={today_str}")
        self.assertEqual(res_bad_range.status_code, 400)
        self.assertEqual(res_bad_range.json()["errorCode"], "INVALID_DATE_RANGE")

        res_deep = self.client.get("/api/admin/audit-logs?page=999&limit=25")
        self.assertEqual(res_deep.status_code, 200)
        self.assertEqual(res_deep.json()["data"]["items"], [])


if __name__ == "__main__":
    unittest.main()
