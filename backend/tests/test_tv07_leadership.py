from datetime import datetime, timedelta, timezone
import json
import os
import unittest
from unittest.mock import AsyncMock, patch
from uuid import UUID, uuid4

os.environ.setdefault(
    "DATABASE_URL",
    "postgresql://postgres:postgres@localhost:5432/studyconnect",
)
os.environ.setdefault("DB_OPTIONAL_ON_STARTUP", "true")
os.environ.setdefault(
    "JWT_SECRET_KEY",
    "test-jwt-secret-key-at-least-32-chars-for-tv07",
)

from fastapi.testclient import TestClient

from app.config.db import get_db_pool
from app.main import fastapi_app
from app.modules.auth.dependencies import get_current_user
from app.modules.chat import socket_service


class _FakeResult:
    def __init__(self, rows: list[tuple[object, ...]] | None = None) -> None:
        self._rows = rows or []

    def fetchone(self) -> tuple[object, ...] | None:
        return self._rows[0] if self._rows else None

    def fetchall(self) -> list[tuple[object, ...]]:
        return list(self._rows)


class _FakeTransaction:
    def __enter__(self) -> "_FakeTransaction":
        return self

    def __exit__(self, exc_type: object, exc: object, tb: object) -> None:
        return None


class _InMemoryState:
    def __init__(self) -> None:
        self.system_configs: dict[str, str] = {
            "waitlist_hold_hours": "24",
            "max_active_groups_per_student": "10",
        }
        self.departments: dict[UUID, dict[str, object]] = {}
        self.users: dict[UUID, dict[str, object]] = {}
        self.role_assignments: list[dict[str, object]] = []
        self.study_groups: dict[UUID, dict[str, object]] = {}
        self.memberships: list[dict[str, object]] = []
        self.join_requests: list[dict[str, object]] = []
        self.group_files: dict[UUID, dict[str, object]] = {}
        self.file_download_requests: list[dict[str, object]] = []
        self.notifications: list[dict[str, object]] = []
        self.audit_logs: list[dict[str, object]] = []
        self.executed_sql: list[str] = []


class _FakeConnection:
    def __init__(self, state: _InMemoryState) -> None:
        self.state = state

    def __enter__(self) -> "_FakeConnection":
        return self

    def __exit__(self, exc_type: object, exc: object, tb: object) -> None:
        return None

    def transaction(self) -> _FakeTransaction:
        return _FakeTransaction()

    def execute(self, query: str, params: object = None) -> _FakeResult:
        sql = " ".join(query.split())
        self.state.executed_sql.append(sql)
        args = tuple(params) if isinstance(params, (tuple, list)) else ()

        if "FROM system_configs WHERE config_key" in sql:
            val = self.state.system_configs.get(str(args[0]))
            return _FakeResult([(val,)] if val is not None else [])

        if "INSERT INTO audit_logs" in sql:
            actor_id, action, entity_id, reason, metadata_raw = args
            metadata = json.loads(metadata_raw) if isinstance(metadata_raw, str) else None
            self.state.audit_logs.append(
                {
                    "actor_id": actor_id,
                    "action": action,
                    "entity_id": entity_id,
                    "reason": reason,
                    "metadata": metadata,
                }
            )
            return _FakeResult()

        if "INSERT INTO notifications" in sql:
            user_id, title, body, link_url = args
            self.state.notifications.append(
                {
                    "user_id": user_id,
                    "title": title,
                    "body": body,
                    "link_url": link_url,
                }
            )
            return _FakeResult()

        if "SELECT group_id, name, status::text, max_members, department_id FROM study_groups" in sql:
            group = self.state.study_groups.get(args[0])
            if group is None:
                return _FakeResult([])
            return _FakeResult(
                [
                    (
                        group["group_id"],
                        group["name"],
                        group["status"],
                        group["max_members"],
                        group["department_id"],
                    )
                ]
            )

        if "SELECT group_id, status::text, department_id FROM study_groups" in sql:
            group = self.state.study_groups.get(args[0])
            if group is None:
                return _FakeResult([])
            return _FakeResult(
                [(group["group_id"], group["status"], group["department_id"])]
            )

        if "FROM user_role_assignments" in sql:
            user_id, dept_id = args
            matched = any(
                item["user_id"] == user_id
                and item["role"] == "DepartmentAdmin"
                and item["department_id"] == dept_id
                for item in self.state.role_assignments
            )
            return _FakeResult([(1,)] if matched else [])

        if "SELECT gm.membership_id, gm.group_role::text, u.status::text FROM group_memberships gm" in sql:
            group_id, user_id = args
            for member in self.state.memberships:
                if (
                    member["group_id"] == group_id
                    and member["user_id"] == user_id
                    and member["is_active"] is True
                ):
                    user_status = self.state.users[user_id].get("status", "Active")
                    return _FakeResult(
                        [(member["membership_id"], member["group_role"], user_status)]
                    )
            return _FakeResult([])

        if "SELECT membership_id, group_role::text FROM group_memberships" in sql:
            group_id, user_id = args
            for member in self.state.memberships:
                if (
                    member["group_id"] == group_id
                    and member["user_id"] == user_id
                    and member["is_active"] is True
                ):
                    return _FakeResult([(member["membership_id"], member["group_role"])])
            return _FakeResult([])

        if "SELECT u.status::text FROM group_memberships gm JOIN users u" in sql:
            group_id, user_id = args
            for member in self.state.memberships:
                if (
                    member["group_id"] == group_id
                    and member["user_id"] == user_id
                    and member["is_active"] is True
                ):
                    return _FakeResult([(self.state.users[user_id].get("status", "Active"),)])
            return _FakeResult([])

        if "SELECT 1 FROM group_memberships WHERE group_id = %s AND user_id = %s AND is_active = TRUE" in sql:
            group_id, user_id = args
            matched = any(
                member["group_id"] == group_id
                and member["user_id"] == user_id
                and member["is_active"] is True
                for member in self.state.memberships
            )
            return _FakeResult([(1,)] if matched else [])

        if "SELECT gm.user_id, u.full_name" in sql:
            group_id = args[0]
            role_rank = {"Leader": 1, "ViceLeader": 2, "Member": 3}
            active_members = [
                member
                for member in self.state.memberships
                if member["group_id"] == group_id and member["is_active"] is True
            ]
            active_members.sort(
                key=lambda item: (
                    role_rank.get(str(item["group_role"]), 9),
                    item["joined_at"],
                    str(item["membership_id"]),
                )
            )
            rows: list[tuple[object, ...]] = []
            for member in active_members:
                user = self.state.users[member["user_id"]]
                dept = (
                    self.state.departments.get(user["department_id"])
                    if user.get("department_id")
                    else None
                )
                rows.append(
                    (
                        member["user_id"],
                        user["full_name"],
                        user.get("avatar_url"),
                        member["group_role"],
                        dept["name"] if dept else None,
                        user.get("major"),
                        member["joined_at"],
                    )
                )
            return _FakeResult(rows)

        if "UPDATE group_memberships SET is_active = FALSE" in sql:
            membership_id = args[0]
            for member in self.state.memberships:
                if member["membership_id"] == membership_id:
                    member["is_active"] = False
                    member["group_role"] = "Member"
                    member["left_at"] = datetime.now(timezone.utc)
            return _FakeResult()

        if "UPDATE group_memberships SET group_role =" in sql:
            if "SET group_role = 'Member'" in sql:
                new_role, membership_id = "Member", args[0]
            elif "SET group_role = 'Leader'" in sql:
                new_role, membership_id = "Leader", args[0]
            else:
                new_role, membership_id = str(args[0]), args[1]
            for member in self.state.memberships:
                if member["membership_id"] == membership_id:
                    member["group_role"] = new_role
            return _FakeResult()

        if "UPDATE file_download_requests SET status = 'Revoked'" in sql:
            requester_id, group_id = args
            group_file_ids = {
                file_id
                for file_id, file_row in self.state.group_files.items()
                if file_row["group_id"] == group_id
            }
            for req in self.state.file_download_requests:
                if (
                    req["requester_id"] == requester_id
                    and req["file_id"] in group_file_ids
                    and req["status"] in ("Pending", "Approved")
                ):
                    req["status"] = "Revoked"
            return _FakeResult()

        if "SELECT gm.membership_id, gm.user_id, gm.group_role::text, gm.joined_at, u.status::text" in sql:
            group_id, excluded_user_id = args
            remaining = [
                member
                for member in self.state.memberships
                if member["group_id"] == group_id
                and member["is_active"] is True
                and member["user_id"] != excluded_user_id
            ]
            remaining.sort(key=lambda item: (item["joined_at"], str(item["membership_id"])))
            return _FakeResult(
                [
                    (
                        item["membership_id"],
                        item["user_id"],
                        item["group_role"],
                        item["joined_at"],
                        self.state.users[item["user_id"]].get("status", "Active"),
                    )
                    for item in remaining
                ]
            )

        if "UPDATE study_groups SET status = 'Archived'" in sql:
            group = self.state.study_groups[args[0]]
            group["status"] = "Archived"
            group["archived_at"] = datetime.now(timezone.utc)
            return _FakeResult()

        if "UPDATE join_requests SET status = 'Expired'" in sql:
            group_id = args[0]
            now = datetime.now(timezone.utc)
            expired: list[tuple[object, ...]] = []
            for req in self.state.join_requests:
                if (
                    req["group_id"] == group_id
                    and req["status"] == "Waitlisted"
                    and req.get("offer_expires_at") is not None
                    and req["offer_expires_at"] <= now
                ):
                    req["status"] = "Expired"
                    req["waitlist_position"] = None
                    expired.append((req["request_id"], req["user_id"]))
            return _FakeResult(expired)

        if "SELECT COUNT(*) FROM group_memberships gm JOIN study_groups sg" in sql:
            user_id = args[0]
            allowed_statuses = {"Pending Approval", "Active", "Full", "Locked"}
            count = sum(
                1
                for member in self.state.memberships
                if member["user_id"] == user_id
                and member["is_active"] is True
                and self.state.study_groups[member["group_id"]]["status"] in allowed_statuses
            )
            return _FakeResult([(count,)])

        if "SELECT COUNT(*) FROM group_memberships WHERE group_id = %s AND is_active = TRUE" in sql:
            group_id = args[0]
            count = sum(
                1
                for member in self.state.memberships
                if member["group_id"] == group_id and member["is_active"] is True
            )
            return _FakeResult([(count,)])

        if "SELECT 1 FROM join_requests WHERE group_id = %s AND user_id = %s" in sql:
            group_id, user_id = args
            now = datetime.now(timezone.utc)
            matched = any(
                req["group_id"] == group_id
                and req["user_id"] == user_id
                and req["status"] == "Waitlisted"
                and req.get("offer_expires_at") is not None
                and req["offer_expires_at"] > now
                for req in self.state.join_requests
            )
            return _FakeResult([(1,)] if matched else [])

        if "SELECT COUNT(*) FROM join_requests WHERE group_id = %s AND status = 'Waitlisted'" in sql:
            group_id = args[0]
            now = datetime.now(timezone.utc)
            count = sum(
                1
                for req in self.state.join_requests
                if req["group_id"] == group_id
                and req["status"] == "Waitlisted"
                and req.get("offer_expires_at") is not None
                and req["offer_expires_at"] > now
            )
            return _FakeResult([(count,)])

        if "SELECT jr.request_id, jr.user_id, u.status::text FROM join_requests jr" in sql:
            group_id = args[0]
            candidates = [
                req
                for req in self.state.join_requests
                if req["group_id"] == group_id
                and req["status"] == "Waitlisted"
                and req.get("slot_offered_at") is None
            ]
            candidates.sort(
                key=lambda item: (
                    item["waitlist_position"] is None,
                    item["waitlist_position"] or 0,
                    item["created_at"],
                    str(item["request_id"]),
                )
            )
            if not candidates:
                return _FakeResult([])
            top = candidates[0]
            user_status = self.state.users.get(top["user_id"], {}).get("status", "Active")
            return _FakeResult([(top["request_id"], top["user_id"], user_status)])

        if "UPDATE join_requests SET status = 'Cancelled'" in sql:
            request_id = args[0]
            for req in self.state.join_requests:
                if req["request_id"] == request_id:
                    req["status"] = "Cancelled"
                    req["waitlist_position"] = None
            return _FakeResult()

        if "UPDATE join_requests SET slot_offered_at = NOW()" in sql:
            hold_hours, request_id = int(args[0]), args[1]
            now = datetime.now(timezone.utc)
            for req in self.state.join_requests:
                if req["request_id"] == request_id:
                    req["slot_offered_at"] = now
                    req["offer_expires_at"] = now + timedelta(hours=hold_hours)
                    req["waitlist_position"] = None
            return _FakeResult()

        if "WITH ranked AS" in sql and "UPDATE join_requests jr SET waitlist_position" in sql:
            group_id = args[0]
            waiting = [
                req
                for req in self.state.join_requests
                if req["group_id"] == group_id
                and req["status"] == "Waitlisted"
                and req.get("slot_offered_at") is None
            ]
            waiting.sort(
                key=lambda item: (
                    item["waitlist_position"] is None,
                    item["waitlist_position"] or 0,
                    item["created_at"],
                    str(item["request_id"]),
                )
            )
            for idx, req in enumerate(waiting, start=1):
                req["waitlist_position"] = idx
            return _FakeResult()

        if "UPDATE study_groups SET status = %s::group_status" in sql:
            new_status, group_id = args
            self.state.study_groups[group_id]["status"] = new_status
            return _FakeResult()

        raise AssertionError(f"Unexpected SQL in test fake: {sql}")


class _FakePool:
    def __init__(self, state: _InMemoryState) -> None:
        self.state = state

    def connection(self) -> _FakeConnection:
        return _FakeConnection(self.state)


class TestGroupLeadershipT17(unittest.TestCase):
    def setUp(self) -> None:
        self.state = _InMemoryState()
        self.pool = _FakePool(self.state)

        self.dept_cntt = uuid4()
        self.dept_toan = uuid4()
        self.state.departments[self.dept_cntt] = {"name": "Công nghệ thông tin"}
        self.state.departments[self.dept_toan] = {"name": "Toán - Tin học"}

        self.leader_id = uuid4()
        self.vice_old_id = uuid4()
        self.vice_new_id = uuid4()
        self.member_old_id = uuid4()
        self.member_new_id = uuid4()
        self.outsider_id = uuid4()
        self.school_admin_id = uuid4()
        self.dept_admin_cntt_id = uuid4()
        self.dept_admin_toan_id = uuid4()

        base_time = datetime(2026, 12, 10, 8, 0, tzinfo=timezone.utc)
        for uid, name, dept in [
            (self.leader_id, "Trưởng Nhóm", self.dept_cntt),
            (self.vice_old_id, "Phó Nhóm Cũ", self.dept_cntt),
            (self.vice_new_id, "Phó Nhóm Mới", self.dept_cntt),
            (self.member_old_id, "Thành Viên Lâu Năm", self.dept_cntt),
            (self.member_new_id, "Thành Viên Mới", self.dept_cntt),
            (self.outsider_id, "Người Ngoài", self.dept_toan),
            (self.school_admin_id, "Admin Trường", None),
            (self.dept_admin_cntt_id, "Admin Khoa CNTT", self.dept_cntt),
            (self.dept_admin_toan_id, "Admin Khoa Toán", self.dept_toan),
        ]:
            self.state.users[uid] = {
                "full_name": name,
                "avatar_url": None,
                "department_id": dept,
                "major": "Kỹ thuật Phần mềm",
                "status": "Active",
            }

        self.state.role_assignments.extend(
            [
                {
                    "user_id": self.dept_admin_cntt_id,
                    "role": "DepartmentAdmin",
                    "department_id": self.dept_cntt,
                },
                {
                    "user_id": self.dept_admin_toan_id,
                    "role": "DepartmentAdmin",
                    "department_id": self.dept_toan,
                },
            ]
        )

        self.group_id = uuid4()
        self.state.study_groups[self.group_id] = {
            "group_id": self.group_id,
            "name": "Nhóm CTDL & Giải Thuật",
            "status": "Active",
            "max_members": 10,
            "department_id": self.dept_cntt,
            "archived_at": None,
        }

        self.state.memberships.extend(
            [
                {
                    "membership_id": uuid4(),
                    "group_id": self.group_id,
                    "user_id": self.leader_id,
                    "group_role": "Leader",
                    "is_active": True,
                    "joined_at": base_time,
                    "left_at": None,
                },
                {
                    "membership_id": uuid4(),
                    "group_id": self.group_id,
                    "user_id": self.member_old_id,
                    "group_role": "Member",
                    "is_active": True,
                    "joined_at": base_time + timedelta(hours=1),
                    "left_at": None,
                },
                {
                    "membership_id": uuid4(),
                    "group_id": self.group_id,
                    "user_id": self.vice_old_id,
                    "group_role": "ViceLeader",
                    "is_active": True,
                    "joined_at": base_time + timedelta(hours=2),
                    "left_at": None,
                },
                {
                    "membership_id": uuid4(),
                    "group_id": self.group_id,
                    "user_id": self.vice_new_id,
                    "group_role": "ViceLeader",
                    "is_active": True,
                    "joined_at": base_time + timedelta(hours=3),
                    "left_at": None,
                },
                {
                    "membership_id": uuid4(),
                    "group_id": self.group_id,
                    "user_id": self.member_new_id,
                    "group_role": "Member",
                    "is_active": True,
                    "joined_at": base_time + timedelta(hours=4),
                    "left_at": None,
                },
            ]
        )

        self.current_user = {
            "id": str(self.leader_id),
            "email": "leader@student.hcmus.edu.vn",
            "full_name": "Trưởng Nhóm",
            "role": "Student",
            "faculty_id": str(self.dept_cntt),
            "status": "Active",
        }

        fastapi_app.dependency_overrides[get_db_pool] = lambda: self.pool
        fastapi_app.dependency_overrides[get_current_user] = lambda: self.current_user
        self.client = TestClient(fastapi_app)

    def tearDown(self) -> None:
        fastapi_app.dependency_overrides.clear()
        socket_service._room_user_sids.clear()
        socket_service._sid_room_users.clear()

    def _set_actor(self, user_id: UUID, role: str = "Student") -> None:
        self.current_user = {
            "id": str(user_id),
            "email": f"{user_id}@student.hcmus.edu.vn",
            "full_name": str(self.state.users[user_id]["full_name"]),
            "role": role,
            "faculty_id": None,
            "status": "Active",
        }

    def test_get_members_ordering_and_access_control(self) -> None:
        res = self.client.get(f"/api/study-groups/{self.group_id}/members")
        self.assertEqual(res.status_code, 200)
        items = res.json()["data"]["items"]
        self.assertEqual(
            [item["userId"] for item in items],
            [
                str(self.leader_id),
                str(self.vice_old_id),
                str(self.vice_new_id),
                str(self.member_old_id),
                str(self.member_new_id),
            ],
        )

        self._set_actor(self.outsider_id, "Student")
        res_outsider = self.client.get(f"/api/study-groups/{self.group_id}/members")
        self.assertEqual(res_outsider.status_code, 403)
        self.assertEqual(res_outsider.json()["errorCode"], "NOT_GROUP_MEMBER")

        self._set_actor(self.school_admin_id, "SchoolAdmin")
        self.assertEqual(
            self.client.get(f"/api/study-groups/{self.group_id}/members").status_code,
            200,
        )

        self._set_actor(self.dept_admin_cntt_id, "DepartmentAdmin")
        self.assertEqual(
            self.client.get(f"/api/study-groups/{self.group_id}/members").status_code,
            200,
        )

        self._set_actor(self.dept_admin_toan_id, "DepartmentAdmin")
        res_other_dept = self.client.get(f"/api/study-groups/{self.group_id}/members")
        self.assertEqual(res_other_dept.status_code, 403)
        self.assertEqual(res_other_dept.json()["errorCode"], "DEPARTMENT_SCOPE_FORBIDDEN")

        # Nếu Admin khoa khác đồng thời là thành viên đang hoạt động của nhóm thì vẫn được xem
        self.state.memberships.append(
            {
                "membership_id": uuid4(),
                "group_id": self.group_id,
                "user_id": self.dept_admin_toan_id,
                "group_role": "Member",
                "is_active": True,
                "joined_at": datetime.now(timezone.utc),
                "left_at": None,
            }
        )
        self.assertEqual(
            self.client.get(f"/api/study-groups/{self.group_id}/members").status_code,
            200,
        )

    def test_appoint_and_revoke_vice_leader(self) -> None:
        res_appoint = self.client.patch(
            f"/api/study-groups/{self.group_id}/members/{self.member_new_id}/role",
            json={"groupRole": "ViceLeader"},
        )
        self.assertEqual(res_appoint.status_code, 200)
        self.assertEqual(res_appoint.json()["data"]["groupRole"], "ViceLeader")
        self.assertEqual(self.state.audit_logs[-1]["action"], "APPOINT_VICE_LEADER")
        self.assertEqual(self.state.notifications[-1]["user_id"], self.member_new_id)
        self.assertTrue(
            any("SET group_role = %s::member_group_role" in q for q in self.state.executed_sql)
        )

        res_revoke = self.client.patch(
            f"/api/study-groups/{self.group_id}/members/{self.member_new_id}/role",
            json={"groupRole": "Member"},
        )
        self.assertEqual(res_revoke.status_code, 200)
        self.assertEqual(res_revoke.json()["data"]["groupRole"], "Member")
        self.assertEqual(self.state.audit_logs[-1]["action"], "REVOKE_VICE_LEADER")

        # Chặn bổ nhiệm thành viên đang bị khóa tài khoản
        self.state.users[self.member_new_id]["status"] = "Temporarily Suspended"
        res_suspended = self.client.patch(
            f"/api/study-groups/{self.group_id}/members/{self.member_new_id}/role",
            json={"groupRole": "ViceLeader"},
        )
        self.assertEqual(res_suspended.status_code, 409)
        self.assertEqual(res_suspended.json()["errorCode"], "MEMBER_ACCOUNT_INACTIVE")
        self.state.users[self.member_new_id]["status"] = "Active"

        res_self = self.client.patch(
            f"/api/study-groups/{self.group_id}/members/{self.leader_id}/role",
            json={"groupRole": "Member"},
        )
        self.assertEqual(res_self.status_code, 400)
        self.assertEqual(res_self.json()["errorCode"], "CANNOT_CHANGE_OWN_ROLE")

        res_non_member = self.client.patch(
            f"/api/study-groups/{self.group_id}/members/{self.outsider_id}/role",
            json={"groupRole": "ViceLeader"},
        )
        self.assertEqual(res_non_member.status_code, 404)

        self._set_actor(self.vice_old_id)
        res_forbidden = self.client.patch(
            f"/api/study-groups/{self.group_id}/members/{self.member_new_id}/role",
            json={"groupRole": "ViceLeader"},
        )
        self.assertEqual(res_forbidden.status_code, 403)
        self.assertEqual(res_forbidden.json()["errorCode"], "GROUP_ROLE_FORBIDDEN")

    def test_transfer_leadership(self) -> None:
        res_self = self.client.post(
            f"/api/study-groups/{self.group_id}/transfer-leadership",
            json={"newLeaderId": str(self.leader_id)},
        )
        self.assertEqual(res_self.status_code, 400)
        self.assertEqual(res_self.json()["errorCode"], "CANNOT_TRANSFER_TO_SELF")

        self.state.users[self.member_old_id]["status"] = "Temporarily Suspended"
        res_inactive = self.client.post(
            f"/api/study-groups/{self.group_id}/transfer-leadership",
            json={"newLeaderId": str(self.member_old_id)},
        )
        self.assertEqual(res_inactive.status_code, 409)
        self.assertEqual(res_inactive.json()["errorCode"], "MEMBER_ACCOUNT_INACTIVE")
        self.state.users[self.member_old_id]["status"] = "Active"

        self._set_actor(self.member_old_id)
        res_forbidden = self.client.post(
            f"/api/study-groups/{self.group_id}/transfer-leadership",
            json={"newLeaderId": str(self.member_new_id)},
        )
        self.assertEqual(res_forbidden.status_code, 403)

        self._set_actor(self.leader_id)
        res_ok = self.client.post(
            f"/api/study-groups/{self.group_id}/transfer-leadership",
            json={"newLeaderId": str(self.member_old_id)},
        )
        self.assertEqual(res_ok.status_code, 200)
        roles = {
            m["user_id"]: m["group_role"]
            for m in self.state.memberships
            if m["group_id"] == self.group_id and m["is_active"]
        }
        self.assertEqual(roles[self.leader_id], "Member")
        self.assertEqual(roles[self.member_old_id], "Leader")
        self.assertEqual(self.state.audit_logs[-1]["action"], "TRANSFER_LEADERSHIP")
        self.assertEqual(self.state.notifications[-1]["user_id"], self.member_old_id)

    def test_leave_leader_priority_1_designated_successor(self) -> None:
        res = self.client.post(
            f"/api/study-groups/{self.group_id}/leave",
            json={"successorId": str(self.member_new_id)},
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()["data"]
        self.assertEqual(data["newLeaderId"], str(self.member_new_id))
        self.assertEqual(data["successionReason"], "designated")
        self.assertEqual(self.state.audit_logs[-1]["action"], "LEADER_LEFT_SUCCESSION")

    def test_leave_leader_priority_2_earliest_vice_leader(self) -> None:
        res = self.client.post(f"/api/study-groups/{self.group_id}/leave", json={})
        self.assertEqual(res.status_code, 200)
        data = res.json()["data"]
        self.assertEqual(data["newLeaderId"], str(self.vice_old_id))
        self.assertEqual(data["successionReason"], "vice_leader")

    def test_leave_leader_priority_3_longest_standing_member(self) -> None:
        for member in self.state.memberships:
            if member["group_role"] == "ViceLeader":
                member["group_role"] = "Member"

        res = self.client.post(f"/api/study-groups/{self.group_id}/leave")
        self.assertEqual(res.status_code, 200)
        data = res.json()["data"]
        self.assertEqual(data["newLeaderId"], str(self.member_old_id))
        self.assertEqual(data["successionReason"], "longest_member")

    def test_leave_leader_invalid_successor(self) -> None:
        res_self = self.client.post(
            f"/api/study-groups/{self.group_id}/leave",
            json={"successorId": str(self.leader_id)},
        )
        self.assertEqual(res_self.status_code, 400)
        self.assertEqual(res_self.json()["errorCode"], "INVALID_SUCCESSOR")

        res_outsider = self.client.post(
            f"/api/study-groups/{self.group_id}/leave",
            json={"successorId": str(self.outsider_id)},
        )
        self.assertEqual(res_outsider.status_code, 400)
        self.assertEqual(res_outsider.json()["errorCode"], "INVALID_SUCCESSOR")

        self.state.users[self.member_new_id]["status"] = "Disabled"
        res_disabled = self.client.post(
            f"/api/study-groups/{self.group_id}/leave",
            json={"successorId": str(self.member_new_id)},
        )
        self.assertEqual(res_disabled.status_code, 400)
        self.assertEqual(res_disabled.json()["errorCode"], "INVALID_SUCCESSOR")

    def test_leave_last_member_archives_empty_group(self) -> None:
        self.state.memberships = [
            member
            for member in self.state.memberships
            if member["user_id"] == self.leader_id
        ]
        res = self.client.post(f"/api/study-groups/{self.group_id}/leave")
        self.assertEqual(res.status_code, 200)
        data = res.json()["data"]
        self.assertIsNone(data["newLeaderId"])
        self.assertEqual(data["successionReason"], "group_archived_empty")
        self.assertEqual(data["groupStatus"], "Archived")
        self.assertIsNotNone(self.state.study_groups[self.group_id]["archived_at"])
        self.assertEqual(self.state.audit_logs[-1]["action"], "GROUP_AUTO_ARCHIVED_EMPTY")

    def test_leave_member_revokes_downloads_and_evicts_socket(self) -> None:
        file_id = uuid4()
        self.state.group_files[file_id] = {"file_id": file_id, "group_id": self.group_id}
        self.state.file_download_requests.extend(
            [
                {
                    "download_req_id": uuid4(),
                    "file_id": file_id,
                    "requester_id": self.member_old_id,
                    "status": "Approved",
                },
                {
                    "download_req_id": uuid4(),
                    "file_id": file_id,
                    "requester_id": self.member_old_id,
                    "status": "Pending",
                },
                {
                    "download_req_id": uuid4(),
                    "file_id": file_id,
                    "requester_id": self.member_new_id,
                    "status": "Approved",
                },
            ]
        )

        socket_service._track_room_member(
            str(self.group_id),
            str(self.member_old_id),
            "sid-leaving-member",
        )
        self._set_actor(self.member_old_id)

        with (
            patch.object(socket_service.sio, "leave_room", new=AsyncMock()) as mock_leave_room,
            patch.object(socket_service.sio, "emit", new=AsyncMock()) as mock_emit,
        ):
            res = self.client.post(f"/api/study-groups/{self.group_id}/leave")

        self.assertEqual(res.status_code, 200)
        self.assertEqual(self.state.file_download_requests[0]["status"], "Revoked")
        self.assertEqual(self.state.file_download_requests[1]["status"], "Revoked")
        self.assertEqual(self.state.file_download_requests[2]["status"], "Approved")

        mock_leave_room.assert_awaited_once_with(
            "sid-leaving-member",
            f"chat:{self.group_id}",
        )
        mock_emit.assert_awaited_once_with(
            "room_access_revoked",
            {
                "roomId": str(self.group_id),
                "userId": str(self.member_old_id),
                "reason": "LEFT_GROUP",
            },
            to="sid-leaving-member",
        )

    def test_leave_full_group_triggers_waitlist_skips_ineligible_and_recompresses(self) -> None:
        self.state.study_groups[self.group_id]["max_members"] = 5
        self.state.study_groups[self.group_id]["status"] = "Full"

        wait_user_suspended = uuid4()
        wait_user_eligible = uuid4()
        wait_user_remaining = uuid4()
        self.state.users[wait_user_suspended] = {
            "full_name": "Ứng Viên Bị Khóa",
            "status": "Temporarily Suspended",
        }
        self.state.users[wait_user_eligible] = {
            "full_name": "Ứng Viên Hợp Lệ",
            "status": "Active",
        }
        self.state.users[wait_user_remaining] = {
            "full_name": "Ứng Viên Tiếp Theo",
            "status": "Active",
        }

        now = datetime.now(timezone.utc)
        self.state.join_requests.extend(
            [
                {
                    "request_id": uuid4(),
                    "group_id": self.group_id,
                    "user_id": wait_user_suspended,
                    "status": "Waitlisted",
                    "waitlist_position": 1,
                    "slot_offered_at": None,
                    "offer_expires_at": None,
                    "created_at": now - timedelta(minutes=10),
                },
                {
                    "request_id": uuid4(),
                    "group_id": self.group_id,
                    "user_id": wait_user_eligible,
                    "status": "Waitlisted",
                    "waitlist_position": 2,
                    "slot_offered_at": None,
                    "offer_expires_at": None,
                    "created_at": now - timedelta(minutes=5),
                },
                {
                    "request_id": uuid4(),
                    "group_id": self.group_id,
                    "user_id": wait_user_remaining,
                    "status": "Waitlisted",
                    "waitlist_position": 3,
                    "slot_offered_at": None,
                    "offer_expires_at": None,
                    "created_at": now,
                },
            ]
        )

        self._set_actor(self.member_new_id)
        res_offer = self.client.post(f"/api/study-groups/{self.group_id}/leave")
        self.assertEqual(res_offer.status_code, 200)
        offer_data = res_offer.json()["data"]
        self.assertEqual(offer_data["waitlistOfferedUserId"], str(wait_user_eligible))
        self.assertEqual(offer_data["groupStatus"], "Full")
        self.assertEqual(self.state.join_requests[0]["status"], "Cancelled")
        self.assertIsNone(self.state.join_requests[0]["waitlist_position"])
        self.assertIsNotNone(self.state.join_requests[1]["slot_offered_at"])
        self.assertIsNotNone(self.state.join_requests[1]["offer_expires_at"])
        self.assertIsNone(self.state.join_requests[1]["waitlist_position"])
        # Ứng viên còn lại được nén vị trí từ 3 -> 1
        self.assertEqual(self.state.join_requests[2]["waitlist_position"], 1)

        # Trường hợp phòng Full không có hàng đợi -> mở lại Active
        self.state.join_requests.clear()
        self._set_actor(self.member_old_id)
        res_reopen = self.client.post(f"/api/study-groups/{self.group_id}/leave")
        self.assertEqual(res_reopen.status_code, 200)
        self.assertIsNone(res_reopen.json()["data"]["waitlistOfferedUserId"])
        self.assertEqual(res_reopen.json()["data"]["groupStatus"], "Active")
        self.assertEqual(self.state.study_groups[self.group_id]["status"], "Active")


if __name__ == "__main__":
    unittest.main()
