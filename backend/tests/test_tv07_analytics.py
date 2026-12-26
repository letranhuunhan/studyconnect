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
    "test-jwt-secret-key-at-least-32-chars-for-tv07-analytics",
)

from fastapi.testclient import TestClient

from app.config.db import get_db_pool
from app.main import fastapi_app
from app.middlewares.rbac import CurrentUser, RoleAssignment, get_current_user


class _FakeResult:
    def __init__(self, rows: list[tuple[object, ...]] | None = None) -> None:
        self._rows = list(rows or [])

    def fetchone(self) -> tuple[object, ...] | None:
        return self._rows[0] if self._rows else None

    def fetchall(self) -> list[tuple[object, ...]]:
        return list(self._rows)


class _AnalyticsMemoryState:
    def __init__(self) -> None:
        self.departments: dict[UUID, dict[str, str]] = {}
        self.users: dict[UUID, dict[str, object]] = {}
        self.student_profiles: dict[UUID, UUID | None] = {}
        self.role_assignments: list[dict[str, object]] = []
        self.study_groups: dict[UUID, dict[str, object]] = {}
        self.memberships: list[dict[str, object]] = []
        self.group_messages: list[dict[str, object]] = []
        self.group_files: list[dict[str, object]] = []
        self.reports: list[dict[str, object]] = []
        self.audit_logs: list[dict[str, object]] = []
        self.executed_sql: list[str] = []


class _FakeTransaction:
    def __enter__(self) -> "_FakeTransaction":
        return self

    def __exit__(self, exc_type: object, exc: object, tb: object) -> None:
        return None


class _FakeConnection:
    def __init__(self, state: _AnalyticsMemoryState) -> None:
        self.state = state

    def __enter__(self) -> "_FakeConnection":
        return self

    def __exit__(self, exc_type: object, exc: object, tb: object) -> None:
        return None

    def transaction(self) -> _FakeTransaction:
        return _FakeTransaction()

    def _audit_log_matches_depts(self, log: dict[str, object], dept_set: set[str]) -> bool:
        etype = str(log["entity_type"]).lower()
        action = str(log["action"])
        eid = log.get("entity_id")
        meta = log.get("metadata") if isinstance(log.get("metadata"), dict) else {}

        if etype in ("study_groups", "study_group") and eid in self.state.study_groups:
            if str(self.state.study_groups[eid].get("department_id")).lower() in dept_set:
                return True
        if etype in ("reports", "report"):
            if any(
                r["report_id"] == eid and str(r.get("department_id")).lower() in dept_set
                for r in self.state.reports
            ):
                return True
        if etype in ("group_messages", "group_message"):
            msg = next((m for m in self.state.group_messages if m["message_id"] == eid), None)
            if msg and str(self.state.study_groups[msg["group_id"]].get("department_id")).lower() in dept_set:
                return True
        if etype in ("group_files", "group_file"):
            gf = next((f for f in self.state.group_files if f["file_id"] == eid), None)
            if gf and str(self.state.study_groups[gf["group_id"]].get("department_id")).lower() in dept_set:
                return True
        if etype in ("users", "user") and eid in self.state.student_profiles:
            if str(self.state.student_profiles[eid]).lower() in dept_set:
                return True

        system_only_entities = {
            "system_configs",
            "system_config",
            "user_role_assignments",
            "user_role_assignment",
        }
        school_only_actions = {
            "CREATE_STAFF_USER",
            "UPDATE_USER_ROLE_SCOPE",
            "REVOKE_USER_ROLE",
        }
        if etype in system_only_entities or action in school_only_actions:
            return False

        for key in ("group_id", "groupId"):
            raw_gid = meta.get(key)
            if isinstance(raw_gid, str) and raw_gid.strip():
                try:
                    parsed_gid = UUID(raw_gid.strip())
                    if (
                        parsed_gid in self.state.study_groups
                        and str(self.state.study_groups[parsed_gid].get("department_id")).lower() in dept_set
                    ):
                        return True
                except ValueError:
                    pass

        for key in ("department_id", "departmentId"):
            raw_did = meta.get(key)
            if isinstance(raw_did, str) and raw_did.strip().lower() in dept_set:
                return True
        return False

    def _filter_audit_logs(self, sql: str, args: tuple[object, ...]) -> list[dict[str, object]]:
        idx = 0
        logs = list(self.state.audit_logs)

        if "LOWER(al.entity_type) IN ('study_groups', 'study_group')" in sql:
            dept_set = {str(d).lower() for d in args[idx]}  # type: ignore[union-attr]
            idx += 8
            logs = [item for item in logs if self._audit_log_matches_depts(item, dept_set)]

        if "al.actor_id = %s::uuid" in sql:
            actor_id = str(args[idx])
            idx += 1
            logs = [item for item in logs if str(item.get("actor_id")) == actor_id]

        if "al.action ILIKE %s" in sql:
            pattern = str(args[idx]).strip("%").replace("\\%", "%").replace("\\_", "_").replace("\\\\", "\\").lower()
            idx += 1
            logs = [item for item in logs if pattern in str(item["action"]).lower()]

        if "LOWER(al.entity_type) = ANY(%s)" in sql:
            variants = {str(v).lower() for v in args[idx]}  # type: ignore[union-attr]
            idx += 1
            logs = [item for item in logs if str(item["entity_type"]).lower() in variants]

        if "al.entity_id = %s::uuid" in sql:
            entity_id = str(args[idx])
            idx += 1
            logs = [item for item in logs if str(item.get("entity_id")) == entity_id]

        if "al.created_at >= %s" in sql:
            from_dt = args[idx]
            idx += 1
            logs = [item for item in logs if item["created_at"] >= from_dt]  # type: ignore[operator]

        if "al.created_at < %s" in sql:
            to_dt = args[idx]
            idx += 1
            logs = [item for item in logs if item["created_at"] < to_dt]  # type: ignore[operator]
        elif "al.created_at <= %s" in sql:
            to_dt = args[idx]
            idx += 1
            logs = [item for item in logs if item["created_at"] <= to_dt]  # type: ignore[operator]

        logs.sort(key=lambda item: (item["created_at"], str(item["log_id"])), reverse=True)
        return logs

    def execute(self, query: str, params: object = None) -> _FakeResult:
        sql = " ".join(query.split())
        self.state.executed_sql.append(sql)
        args = tuple(params) if isinstance(params, (tuple, list)) else ()

        if sql.startswith("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ"):
            return _FakeResult()

        if "SELECT 1 FROM departments WHERE department_id = %s::uuid" in sql:
            exists = UUID(str(args[0])) in self.state.departments
            return _FakeResult([(1,)] if exists else [])

        if "FROM users" in sql and "COUNT(" in sql:
            if "ANY(%s::uuid[])" in sql:
                dept_set = {str(d) for d in args[0]}  # type: ignore[union-attr]
                matched_ids = {
                    uid
                    for uid in self.state.users
                    if str(self.state.student_profiles.get(uid)) in dept_set
                    or any(
                        ra["user_id"] == uid and str(ra.get("department_id")) in dept_set
                        for ra in self.state.role_assignments
                    )
                }
            else:
                matched_ids = set(self.state.users.keys())
            active_cnt = sum(1 for uid in matched_ids if self.state.users[uid]["status"] == "Active")
            return _FakeResult([(len(matched_ids), active_cnt)])

        if "SELECT status::text, COUNT(*) FROM study_groups" in sql:
            dept_set = {str(d) for d in args[0]} if args else None  # type: ignore[union-attr]
            counts: dict[str, int] = {}
            for grp in self.state.study_groups.values():
                if dept_set is not None and str(grp.get("department_id")) not in dept_set:
                    continue
                st = str(grp["status"])
                counts[st] = counts.get(st, 0) + 1
            return _FakeResult(list(counts.items()))

        if "FROM departments d LEFT JOIN study_groups sg" in sql:
            dept_set = {str(d) for d in args[0]} if args else None  # type: ignore[union-attr]
            rows = []
            for did, info in self.state.departments.items():
                if dept_set is not None and str(did) not in dept_set:
                    continue
                cnt = sum(1 for grp in self.state.study_groups.values() if grp.get("department_id") == did)
                rows.append((did, info["code"], info["name"], cnt))
            rows.sort(key=lambda item: (-item[3], item[1]))
            return _FakeResult(rows)

        if "SELECT COUNT(*) FROM reports WHERE status = ANY" in sql:
            open_statuses = set(args[0])  # type: ignore[arg-type]
            dept_set = {str(d) for d in args[1]} if len(args) > 1 else None  # type: ignore[union-attr]
            cnt = sum(
                1
                for rep in self.state.reports
                if rep["status"] in open_statuses
                and (dept_set is None or str(rep.get("department_id")) in dept_set)
            )
            return _FakeResult([(cnt,)])

        if "WITH days AS (" in sql and "msg_counts AS (" in sql:
            day_span = int(args[0])
            dept_set = {str(d) for d in args[1]} if len(args) > 1 else None  # type: ignore[union-attr]
            today_utc = datetime.now(timezone.utc).date()
            days = [today_utc - timedelta(days=offset) for offset in range(day_span, -1, -1)]
            rows = []
            for day in days:
                msg_c = sum(
                    1
                    for m in self.state.group_messages
                    if not m["is_deleted"]
                    and m["created_at"].astimezone(timezone.utc).date() == day  # type: ignore[union-attr]
                    and (dept_set is None or str(self.state.study_groups[m["group_id"]].get("department_id")) in dept_set)
                )
                file_c = sum(
                    1
                    for f in self.state.group_files
                    if not f["is_deleted"]
                    and f["created_at"].astimezone(timezone.utc).date() == day  # type: ignore[union-attr]
                    and (dept_set is None or str(self.state.study_groups[f["group_id"]].get("department_id")) in dept_set)
                )
                mem_c = sum(
                    1
                    for gm in self.state.memberships
                    if gm["joined_at"].astimezone(timezone.utc).date() == day  # type: ignore[union-attr]
                    and (dept_set is None or str(self.state.study_groups[gm["group_id"]].get("department_id")) in dept_set)
                )
                rows.append((day.isoformat(), msg_c, file_c, mem_c))
            return _FakeResult(rows)

        if "SELECT COUNT(*) FROM audit_logs al" in sql:
            return _FakeResult([(len(self._filter_audit_logs(sql, args)),)])

        if "FROM audit_logs al LEFT JOIN users u" in sql:
            limit = int(args[-2])
            offset = int(args[-1])
            filtered = self._filter_audit_logs(sql, args[:-2])
            page_items = filtered[offset : offset + limit]
            rows = []
            for item in page_items:
                actor = self.state.users.get(item["actor_id"]) if item.get("actor_id") else None
                rows.append(
                    (
                        item["log_id"],
                        item.get("actor_id"),
                        actor["full_name"] if actor else None,
                        actor["email"] if actor else None,
                        item["action"],
                        item["entity_type"],
                        item.get("entity_id"),
                        item.get("reason"),
                        item.get("metadata"),
                        item["created_at"],
                    )
                )
            return _FakeResult(rows)

        raise AssertionError(f"Unexpected SQL in analytics test fake: {sql}")


class _FakePool:
    def __init__(self, state: _AnalyticsMemoryState) -> None:
        self.state = state

    def connection(self) -> _FakeConnection:
        return _FakeConnection(self.state)


class TestAdminAnalyticsT37(unittest.TestCase):
    def setUp(self) -> None:
        self.state = _AnalyticsMemoryState()
        self.pool = _FakePool(self.state)

        self.dept_cntt = uuid4()
        self.dept_toan = uuid4()
        self.state.departments[self.dept_cntt] = {"code": "CNTT", "name": "Công nghệ thông tin"}
        self.state.departments[self.dept_toan] = {"code": "TOAN", "name": "Toán - Tin học"}

        self.school_admin_id = uuid4()
        self.dept_admin_cntt_id = uuid4()
        self.student_cntt_id = uuid4()
        self.student_toan_id = uuid4()
        self.suspended_cntt_id = uuid4()

        for uid, name, email, status_val in [
            (self.school_admin_id, "Admin Trường", "admin@hcmus.edu.vn", "Active"),
            (self.dept_admin_cntt_id, "Admin CNTT", "cntt@hcmus.edu.vn", "Active"),
            (self.student_cntt_id, "SV CNTT", "sv1@student.hcmus.edu.vn", "Active"),
            (self.student_toan_id, "SV Toán", "sv2@student.hcmus.edu.vn", "Active"),
            (self.suspended_cntt_id, "SV Bị Khóa", "sv3@student.hcmus.edu.vn", "Temporarily Suspended"),
        ]:
            self.state.users[uid] = {"full_name": name, "email": email, "status": status_val}

        self.state.student_profiles[self.student_cntt_id] = self.dept_cntt
        self.state.student_profiles[self.suspended_cntt_id] = self.dept_cntt
        self.state.student_profiles[self.student_toan_id] = self.dept_toan
        self.state.role_assignments.append(
            {"user_id": self.dept_admin_cntt_id, "role": "DepartmentAdmin", "department_id": self.dept_cntt}
        )

        self.group_cntt_active = uuid4()
        self.group_cntt_full = uuid4()
        self.group_toan_pending = uuid4()
        self.state.study_groups[self.group_cntt_active] = {"status": "Active", "department_id": self.dept_cntt}
        self.state.study_groups[self.group_cntt_full] = {"status": "Full", "department_id": self.dept_cntt}
        self.state.study_groups[self.group_toan_pending] = {"status": "Pending Approval", "department_id": self.dept_toan}

        now = datetime.now(timezone.utc)
        self.msg_cntt_id = uuid4()
        self.state.group_messages.extend(
            [
                {"message_id": self.msg_cntt_id, "group_id": self.group_cntt_active, "is_deleted": False, "created_at": now},
                {"message_id": uuid4(), "group_id": self.group_cntt_active, "is_deleted": True, "created_at": now},
                {"message_id": uuid4(), "group_id": self.group_toan_pending, "is_deleted": False, "created_at": now - timedelta(days=1)},
            ]
        )
        self.file_cntt_id = uuid4()
        self.state.group_files.extend(
            [
                {"file_id": self.file_cntt_id, "group_id": self.group_cntt_active, "is_deleted": False, "created_at": now},
                {"file_id": uuid4(), "group_id": self.group_cntt_active, "is_deleted": True, "created_at": now},
            ]
        )
        self.state.memberships.extend(
            [
                {"group_id": self.group_cntt_active, "user_id": self.student_cntt_id, "joined_at": now},
                {"group_id": self.group_toan_pending, "user_id": self.student_toan_id, "joined_at": now - timedelta(days=2)},
            ]
        )

        self.rep_cntt_open = uuid4()
        self.rep_toan_open = uuid4()
        self.state.reports.extend(
            [
                {"report_id": self.rep_cntt_open, "department_id": self.dept_cntt, "status": "New"},
                {"report_id": uuid4(), "department_id": self.dept_cntt, "status": "Resolved"},
                {"report_id": self.rep_toan_open, "department_id": self.dept_toan, "status": "Escalated"},
            ]
        )

        self.log_cntt_group = uuid4()
        self.log_cntt_msg = uuid4()
        self.log_toan_group = uuid4()
        self.log_system_user = uuid4()
        self.state.audit_logs.extend(
            [
                {
                    "log_id": self.log_cntt_group,
                    "actor_id": self.dept_admin_cntt_id,
                    "action": "APPROVE_GROUP",
                    "entity_type": "study_group",
                    "entity_id": self.group_cntt_active,
                    "reason": "Đạt yêu cầu",
                    "metadata": {"groupId": str(self.group_cntt_active)},
                    "created_at": now - timedelta(hours=3),
                },
                {
                    "log_id": self.log_cntt_msg,
                    "actor_id": self.student_cntt_id,
                    "action": "SOFT_DELETE_MESSAGE",
                    "entity_type": "group_messages",
                    "entity_id": self.msg_cntt_id,
                    "reason": None,
                    "metadata": {"group_id": str(self.group_cntt_active)},
                    "created_at": now - timedelta(hours=2),
                },
                {
                    "log_id": self.log_toan_group,
                    "actor_id": self.school_admin_id,
                    "action": "REJECT_GROUP",
                    "entity_type": "study_groups",
                    "entity_id": self.group_toan_pending,
                    "reason": "Thiếu mô tả",
                    "metadata": {"department_id": str(self.dept_toan)},
                    "created_at": now - timedelta(hours=1),
                },
                {
                    "log_id": self.log_system_user,
                    "actor_id": None,
                    "action": "SYSTEM_SYNC",
                    "entity_type": "users",
                    "entity_id": self.school_admin_id,
                    "reason": None,
                    "metadata": {"note": "not-a-uuid"},
                    "created_at": now - timedelta(minutes=10),
                },
            ]
        )

        self.actor: CurrentUser | None = None
        fastapi_app.dependency_overrides[get_db_pool] = lambda: self.pool
        fastapi_app.dependency_overrides[get_current_user] = lambda: self.actor
        self.client = TestClient(fastapi_app)

    def tearDown(self) -> None:
        fastapi_app.dependency_overrides.clear()

    def _set_actor(self, user_id: UUID, assignments: tuple[RoleAssignment, ...]) -> None:
        info = self.state.users.get(user_id, {"email": "x@hcmus.edu.vn", "full_name": "Test"})
        self.actor = CurrentUser(
            user_id=str(user_id),
            email=str(info["email"]),
            full_name=str(info["full_name"]),
            status="Active",
            assignments=assignments,
        )

    def test_dashboard_summary_school_admin_and_department_filter(self) -> None:
        self._set_actor(self.school_admin_id, (RoleAssignment(role="SchoolAdmin"),))
        res = self.client.get("/api/admin/dashboard/summary")
        self.assertEqual(res.status_code, 200)
        data = res.json()["data"]
        self.assertEqual(data["scope"], "school")
        self.assertIsNone(data["departmentIds"])
        self.assertEqual(data["totalUsers"], 5)
        self.assertEqual(data["activeUsers"], 4)
        self.assertEqual(data["totalGroups"], 3)
        self.assertEqual(data["activeGroupRate"], 66.67)
        self.assertEqual(data["groupsByStatus"]["Active"], 1)
        self.assertEqual(data["groupsByStatus"]["Full"], 1)
        self.assertEqual(data["groupsByStatus"]["Pending Approval"], 1)
        self.assertEqual(data["groupsByStatus"]["Archived"], 0)
        self.assertEqual(data["pendingReportsCount"], 2)
        self.assertEqual(len(data["groupsByDepartment"]), 2)
        self.assertEqual(len(data["activityTrend7Days"]), 7)
        self.assertEqual(data["activityTrend7Days"][-1]["messages"], 1)
        self.assertEqual(data["activityTrend7Days"][-1]["files"], 1)
        self.assertEqual(data["activityTrend7Days"][-1]["newMembers"], 1)

        # SchoolAdmin lọc theo khoa CNTT (hỗ trợ cả camelCase & snake_case)
        res_dept = self.client.get(f"/api/admin/dashboard/summary?departmentId={self.dept_cntt}")
        self.assertEqual(res_dept.status_code, 200)
        ddata = res_dept.json()["data"]
        self.assertEqual(ddata["scope"], "department")
        self.assertEqual(ddata["totalUsers"], 3)
        self.assertEqual(ddata["activeUsers"], 2)
        self.assertEqual(ddata["totalGroups"], 2)
        self.assertEqual(ddata["activeGroupRate"], 100.0)
        self.assertEqual(ddata["pendingReportsCount"], 1)

        # Khoa không tồn tại -> 404 DEPARTMENT_NOT_FOUND
        res_404 = self.client.get(f"/api/admin/dashboard/summary?department_id={uuid4()}")
        self.assertEqual(res_404.status_code, 404)
        self.assertEqual(res_404.json()["errorCode"], "DEPARTMENT_NOT_FOUND")

        # Lệch departmentId vs department_id -> 400 INVALID_REQUEST
        res_mismatch = self.client.get(
            f"/api/admin/dashboard/summary?departmentId={self.dept_cntt}&department_id={self.dept_toan}"
        )
        self.assertEqual(res_mismatch.status_code, 400)

    def test_dashboard_summary_rbac_for_dept_admin_student_and_moderator(self) -> None:
        # DepartmentAdmin tự động giới hạn trong khoa CNTT
        self._set_actor(
            self.dept_admin_cntt_id,
            (RoleAssignment(role="DepartmentAdmin", department_id=str(self.dept_cntt)),),
        )
        res_ok = self.client.get("/api/admin/dashboard/summary")
        self.assertEqual(res_ok.status_code, 200)
        self.assertEqual(res_ok.json()["data"]["departmentIds"], [str(self.dept_cntt)])
        self.assertEqual(res_ok.json()["data"]["totalGroups"], 2)

        # DepartmentAdmin cố xem khoa Toán -> 403 DEPARTMENT_SCOPE_FORBIDDEN
        res_cross = self.client.get(f"/api/admin/dashboard/summary?departmentId={self.dept_toan}")
        self.assertEqual(res_cross.status_code, 403)
        self.assertEqual(res_cross.json()["errorCode"], "DEPARTMENT_SCOPE_FORBIDDEN")

        # DepartmentAdmin chưa được gán khoa -> 403 DEPARTMENT_SCOPE_FORBIDDEN
        self._set_actor(self.dept_admin_cntt_id, (RoleAssignment(role="DepartmentAdmin", department_id=None),))
        self.assertEqual(self.client.get("/api/admin/dashboard/summary").status_code, 403)

        # Student & Moderator -> 403 FORBIDDEN
        for role in ("Student", "Moderator"):
            self._set_actor(self.student_cntt_id, (RoleAssignment(role=role),))
            self.assertEqual(self.client.get("/api/admin/dashboard/summary").status_code, 403)
            self.assertEqual(self.client.get("/api/admin/audit-logs").status_code, 403)

    def test_audit_logs_filters_pagination_date_range_and_department_isolation(self) -> None:
        # 1. SchoolAdmin thấy tất cả 4 bản ghi theo thứ tự created_at DESC
        self._set_actor(self.school_admin_id, (RoleAssignment(role="SchoolAdmin"),))
        res_all = self.client.get("/api/admin/audit-logs?page=1&limit=2")
        self.assertEqual(res_all.status_code, 200)
        body_all = res_all.json()["data"]
        self.assertEqual(body_all["pagination"], {"page": 1, "limit": 2, "total": 4, "totalPages": 2})
        self.assertEqual(
            [item["logId"] for item in body_all["items"]],
            [str(self.log_system_user), str(self.log_toan_group)],
        )
        self.assertIsNone(body_all["items"][0]["actorId"])

        # Lọc entityType số nhiều 'study_groups' khớp cả bản ghi cũ 'study_group' và mới 'study_groups'
        res_entity = self.client.get("/api/admin/audit-logs?entityType=study_groups")
        self.assertEqual(
            {item["logId"] for item in res_entity.json()["data"]["items"]},
            {str(self.log_cntt_group), str(self.log_toan_group)},
        )

        # Lọc theo actorId & action substring
        res_actor = self.client.get(
            f"/api/admin/audit-logs?actorId={self.dept_admin_cntt_id}&action=approve"
        )
        self.assertEqual(
            [item["logId"] for item in res_actor.json()["data"]["items"]],
            [str(self.log_cntt_group)],
        )

        # Lọc ngày hợp lệ (YYYY-MM-DD) & lỗi from > to -> 400 INVALID_DATE_RANGE
        today_str = datetime.now(timezone.utc).date().isoformat()
        tomorrow_str = (datetime.now(timezone.utc).date() + timedelta(days=1)).isoformat()
        res_today = self.client.get(f"/api/admin/audit-logs?from={today_str}&to={today_str}")
        self.assertEqual(res_today.status_code, 200)

        res_bad_range = self.client.get(f"/api/admin/audit-logs?from={tomorrow_str}&to={today_str}")
        self.assertEqual(res_bad_range.status_code, 400)
        self.assertEqual(res_bad_range.json()["errorCode"], "INVALID_DATE_RANGE")

        res_bad_date = self.client.get("/api/admin/audit-logs?from=not-a-date")
        self.assertEqual(res_bad_date.status_code, 400)
        self.assertEqual(res_bad_date.json()["errorCode"], "INVALID_DATE_RANGE")

        # 2. DepartmentAdmin khoa CNTT CHỈ thấy log thuộc khoa CNTT (không rò rỉ log Toán / hệ thống)
        self._set_actor(
            self.dept_admin_cntt_id,
            (RoleAssignment(role="DepartmentAdmin", department_id=str(self.dept_cntt)),),
        )
        res_dept_logs = self.client.get("/api/admin/audit-logs")
        self.assertEqual(res_dept_logs.status_code, 200)
        self.assertEqual(
            {item["logId"] for item in res_dept_logs.json()["data"]["items"]},
            {str(self.log_cntt_group), str(self.log_cntt_msg)},
        )

        # DepartmentAdmin CNTT cố lọc departmentId=TOAN -> 403 DEPARTMENT_SCOPE_FORBIDDEN
        res_cross = self.client.get(f"/api/admin/audit-logs?departmentId={self.dept_toan}")
        self.assertEqual(res_cross.status_code, 403)
        self.assertEqual(res_cross.json()["errorCode"], "DEPARTMENT_SCOPE_FORBIDDEN")

    def test_p1_scope_edge_cases_and_p2_bounds_deep_offset_repeatable_read(self) -> None:
        now = datetime.now(timezone.utc)
        log_empty_gid_fallback = uuid4()
        log_mixed_case = uuid4()
        log_sys_config_leak = uuid4()
        log_create_staff_leak = uuid4()
        self.state.audit_logs.extend(
            [
                {
                    "log_id": log_empty_gid_fallback,
                    "actor_id": self.dept_admin_cntt_id,
                    "action": "FILE_SOFT_DELETED",
                    "entity_type": "other_entity",
                    "entity_id": uuid4(),
                    "reason": None,
                    "metadata": {"group_id": "", "groupId": str(self.group_cntt_active)},
                    "created_at": now,
                },
                {
                    "log_id": log_mixed_case,
                    "actor_id": self.dept_admin_cntt_id,
                    "action": "UPDATE_GROUP",
                    "entity_type": "Study_Groups",
                    "entity_id": self.group_cntt_active,
                    "reason": None,
                    "metadata": {},
                    "created_at": now,
                },
                {
                    "log_id": log_sys_config_leak,
                    "actor_id": self.school_admin_id,
                    "action": "UPDATE_SYSTEM_CONFIG",
                    "entity_type": "system_configs",
                    "entity_id": None,
                    "reason": None,
                    "metadata": {"department_id": str(self.dept_cntt)},
                    "created_at": now,
                },
                {
                    "log_id": log_create_staff_leak,
                    "actor_id": self.school_admin_id,
                    "action": "CREATE_STAFF_USER",
                    "entity_type": "users",
                    "entity_id": self.dept_admin_cntt_id,
                    "reason": None,
                    "metadata": {"department_id": str(self.dept_cntt)},
                    "created_at": now,
                },
            ]
        )

        # P1-1a..d: DepartmentAdmin thấy empty-group_id fallback & Study_Groups, KHÔNG thấy system_configs / CREATE_STAFF_USER
        self.state.executed_sql.clear()
        self._set_actor(
            self.dept_admin_cntt_id,
            (RoleAssignment(role="DepartmentAdmin", department_id=str(self.dept_cntt)),),
        )
        res = self.client.get("/api/admin/audit-logs?limit=50")
        self.assertEqual(res.status_code, 200)
        ids = {item["logId"] for item in res.json()["data"]["items"]}
        self.assertIn(str(log_empty_gid_fallback), ids)
        self.assertIn(str(log_mixed_case), ids)
        self.assertNotIn(str(log_sys_config_leak), ids)
        self.assertNotIn(str(log_create_staff_leak), ids)
        # P2-3: dùng REPEATABLE READ, READ ONLY
        self.assertTrue(
            any("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY" in q for q in self.state.executed_sql)
        )

        # P2-2: offset >= total bỏ qua câu SELECT thứ 2
        self.state.executed_sql.clear()
        res_deep = self.client.get("/api/admin/audit-logs?page=99&limit=25")
        self.assertEqual(res_deep.status_code, 200)
        self.assertEqual(res_deep.json()["data"]["items"], [])
        self.assertFalse(any("FROM audit_logs al LEFT JOIN users u" in q for q in self.state.executed_sql))

        # P2-2 & P2-4c: trần page > 5000, action > 100 ký tự, ngày compact 8 ký tự YYYYMMDD -> 400
        self.assertEqual(self.client.get("/api/admin/audit-logs?page=5001").status_code, 400)
        self.assertEqual(self.client.get(f"/api/admin/audit-logs?action={'A' * 101}").status_code, 400)
        self.assertEqual(self.client.get("/api/admin/audit-logs?from=20261226").status_code, 400)


if __name__ == "__main__":
    unittest.main()
