import base64
import hashlib
import hmac
import json
import uuid
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg import Connection
from psycopg_pool import ConnectionPool

from app.config.db import check_database_connection, create_pool
from app.middlewares.error_handler import register_error_handlers
from app.modules.admin_groups.controller import router as admin_groups_router


def _build_t09_test_app() -> FastAPI:
    @asynccontextmanager
    async def _lifespan(app: FastAPI) -> AsyncIterator[None]:
        pool: ConnectionPool = create_pool()
        try:
            check_database_connection(pool)
            app.state.db_pool = pool
            yield
        finally:
            pool.close()

    test_app = FastAPI(title="StudyConnect T-09 Hermetic Test", lifespan=_lifespan)
    register_error_handlers(test_app)
    test_app.include_router(admin_groups_router, prefix="/api/admin/study-groups")
    return test_app


@dataclass(frozen=True)
class SeedData:
    dept_a_id: str
    dept_b_id: str
    dept_c_id: str
    school_admin_id: str
    dept_admin_a_id: str
    dept_admin_ab_id: str
    dept_admin_null_id: str
    moderator_id: str
    student_id: str
    pending_user_id: str
    suspended_user_id: str
    leader_id: str
    vice_leader_id: str
    member_id: str
    inactive_member_id: str
    group_a_pending_id: str
    group_b_pending_id: str
    group_c_pending_id: str
    group_null_pending_id: str
    group_active_id: str
    group_archived_id: str
    group_locked_id: str

    @property
    def all_user_ids(self) -> list[str]:
        return [
            self.school_admin_id,
            self.dept_admin_a_id,
            self.dept_admin_ab_id,
            self.dept_admin_null_id,
            self.moderator_id,
            self.student_id,
            self.pending_user_id,
            self.suspended_user_id,
            self.leader_id,
            self.vice_leader_id,
            self.member_id,
            self.inactive_member_id,
        ]

    @property
    def all_group_ids(self) -> list[str]:
        return [
            self.group_a_pending_id,
            self.group_b_pending_id,
            self.group_c_pending_id,
            self.group_null_pending_id,
            self.group_active_id,
            self.group_archived_id,
            self.group_locked_id,
        ]

    @property
    def all_dept_ids(self) -> list[str]:
        return [self.dept_a_id, self.dept_b_id, self.dept_c_id]


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def make_hs256_jwt(payload: dict[str, object], secret: str, alg: str = "HS256") -> str:
    header = {"alg": alg, "typ": "JWT"}
    header_seg = _b64url(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    payload_seg = _b64url(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header_seg}.{payload_seg}".encode("ascii")
    if alg == "none":
        return f"{header_seg}.{payload_seg}."
    sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{header_seg}.{payload_seg}.{_b64url(sig)}"


def _build_seed_data() -> SeedData:
    return SeedData(
        dept_a_id=str(uuid.uuid4()),
        dept_b_id=str(uuid.uuid4()),
        dept_c_id=str(uuid.uuid4()),
        school_admin_id=str(uuid.uuid4()),
        dept_admin_a_id=str(uuid.uuid4()),
        dept_admin_ab_id=str(uuid.uuid4()),
        dept_admin_null_id=str(uuid.uuid4()),
        moderator_id=str(uuid.uuid4()),
        student_id=str(uuid.uuid4()),
        pending_user_id=str(uuid.uuid4()),
        suspended_user_id=str(uuid.uuid4()),
        leader_id=str(uuid.uuid4()),
        vice_leader_id=str(uuid.uuid4()),
        member_id=str(uuid.uuid4()),
        inactive_member_id=str(uuid.uuid4()),
        group_a_pending_id=str(uuid.uuid4()),
        group_b_pending_id=str(uuid.uuid4()),
        group_c_pending_id=str(uuid.uuid4()),
        group_null_pending_id=str(uuid.uuid4()),
        group_active_id=str(uuid.uuid4()),
        group_archived_id=str(uuid.uuid4()),
        group_locked_id=str(uuid.uuid4()),
    )


def _seed_users_and_roles(conn: Connection[Any], seed: SeedData, tag: str) -> None:
    with conn.cursor() as cur:
        cur.executemany(
            "INSERT INTO departments (department_id, code, name) VALUES (%s, %s, %s)",
            [
                (seed.dept_a_id, f"CNTT_{tag}", f"Cong nghe thong tin {tag}"),
                (seed.dept_b_id, f"TOAN_{tag}", f"Toan Tin hoc {tag}"),
                (seed.dept_c_id, f"VATLY_{tag}", f"Vat ly {tag}"),
            ],
        )
        cur.executemany(
            "INSERT INTO users (user_id, email, password_hash, full_name, status) VALUES (%s, %s, %s, %s, %s)",
            [
                (seed.school_admin_id, f"school_{tag}@hcmus.edu.vn", "hash", "School Admin", "Active"),
                (seed.dept_admin_a_id, f"dept_a_{tag}@hcmus.edu.vn", "hash", "Dept Admin A", "Active"),
                (seed.dept_admin_ab_id, f"dept_ab_{tag}@hcmus.edu.vn", "hash", "Dept Admin AB", "Active"),
                (seed.dept_admin_null_id, f"dept_null_{tag}@hcmus.edu.vn", "hash", "Dept Admin Null", "Active"),
                (seed.moderator_id, f"mod_{tag}@hcmus.edu.vn", "hash", "Moderator", "Active"),
                (seed.student_id, f"student_{tag}@student.hcmus.edu.vn", "hash", "Student", "Active"),
                (seed.pending_user_id, f"pending_{tag}@student.hcmus.edu.vn", "hash", "Pending", "Pending Verification"),
                (seed.suspended_user_id, f"susp_{tag}@student.hcmus.edu.vn", "hash", "Suspended", "Temporarily Suspended"),
                (seed.leader_id, f"leader_{tag}@student.hcmus.edu.vn", "hash", "Leader", "Active"),
                (seed.vice_leader_id, f"vice_{tag}@student.hcmus.edu.vn", "hash", "Vice", "Active"),
                (seed.member_id, f"member_{tag}@student.hcmus.edu.vn", "hash", "Member", "Active"),
                (seed.inactive_member_id, f"left_{tag}@student.hcmus.edu.vn", "hash", "Left", "Active"),
            ],
        )
        cur.executemany(
            "INSERT INTO user_role_assignments (user_id, role, department_id) VALUES (%s, %s, %s)",
            [
                (seed.school_admin_id, "SchoolAdmin", None),
                (seed.dept_admin_a_id, "DepartmentAdmin", seed.dept_a_id),
                (seed.dept_admin_ab_id, "DepartmentAdmin", seed.dept_a_id),
                (seed.dept_admin_ab_id, "DepartmentAdmin", seed.dept_b_id),
                (seed.dept_admin_null_id, "DepartmentAdmin", None),
                (seed.moderator_id, "Moderator", seed.dept_a_id),
            ],
        )


def _seed_groups_and_memberships(conn: Connection[Any], seed: SeedData, tag: str) -> None:
    groups_rows = [
        (seed.group_a_pending_id, f"Nhom A {tag}", "Lap trinh", "On thi", seed.dept_a_id, "On tap", True, "Public", 10, "Pending Approval", seed.student_id),
        (seed.group_b_pending_id, f"Nhom B {tag}", "Dai so", "Do an", seed.dept_b_id, "Bai tap", True, "Public", 10, "Pending Approval", seed.student_id),
        (seed.group_c_pending_id, f"Nhom C {tag}", "Co hoc", "On thi", seed.dept_c_id, "Ly thuyet", True, "Public", 10, "Pending Approval", seed.student_id),
        (seed.group_null_pending_id, f"Nhom Lien Khoa {tag}", "Anh van", "Ngoai ngu", None, "Giao tiep", True, "Private", 15, "Pending Approval", seed.student_id),
        (seed.group_active_id, f"Nhom Active {tag}", "CSDL", "Nghien cuu", seed.dept_a_id, "SQL", True, "Public", 10, "Active", seed.leader_id),
        (seed.group_archived_id, f"Nhom Archived {tag}", "Mang", "Nghien cuu", seed.dept_a_id, "TCP", True, "Public", 10, "Archived", seed.leader_id),
        (seed.group_locked_id, f"Nhom Locked {tag}", "He dieu hanh", "On thi", seed.dept_a_id, "OS", True, "Public", 10, "Locked", seed.leader_id),
    ]
    memberships = [
        (seed.group_active_id, seed.leader_id, "Leader", True),
        (seed.group_active_id, seed.vice_leader_id, "ViceLeader", True),
        (seed.group_active_id, seed.member_id, "Member", True),
        (seed.group_active_id, seed.inactive_member_id, "Member", False),
        (seed.group_archived_id, seed.leader_id, "Leader", True),
        (seed.group_locked_id, seed.leader_id, "Leader", True),
    ]
    with conn.cursor() as cur:
        cur.executemany(
            """
            INSERT INTO study_groups (
                group_id, name, subject_name, group_type, department_id,
                purpose, purpose_committed, privacy, max_members, status, created_by
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            groups_rows,
        )
        cur.executemany(
            "INSERT INTO group_memberships (group_id, user_id, group_role, is_active) VALUES (%s, %s, %s, %s)",
            memberships,
        )


def _insert_seed_data(client: TestClient) -> SeedData:
    tag = uuid.uuid4().hex[:8]
    seed = _build_seed_data()
    pool = client.app.state.db_pool
    with pool.connection() as conn:
        with conn.transaction():
            _seed_users_and_roles(conn, seed, tag)
            _seed_groups_and_memberships(conn, seed, tag)
    return seed


def _cleanup_seed_data(client: TestClient, seed: SeedData) -> None:
    pool = client.app.state.db_pool
    with pool.connection() as conn:
        with conn.transaction():
            conn.execute(
                "DELETE FROM audit_logs WHERE actor_id = ANY(%s::uuid[]) OR entity_id = ANY(%s::uuid[])",
                (seed.all_user_ids, seed.all_group_ids),
            )
            conn.execute("DELETE FROM notifications WHERE user_id = ANY(%s::uuid[])", (seed.all_user_ids,))
            conn.execute(
                "DELETE FROM group_memberships WHERE group_id = ANY(%s::uuid[]) OR user_id = ANY(%s::uuid[])",
                (seed.all_group_ids, seed.all_user_ids),
            )
            conn.execute(
                "DELETE FROM study_groups WHERE group_id = ANY(%s::uuid[]) OR created_by = ANY(%s::uuid[])",
                (seed.all_group_ids, seed.all_user_ids),
            )
            conn.execute("DELETE FROM user_role_assignments WHERE user_id = ANY(%s::uuid[])", (seed.all_user_ids,))
            conn.execute("DELETE FROM users WHERE user_id = ANY(%s::uuid[])", (seed.all_user_ids,))
            conn.execute("DELETE FROM departments WHERE department_id = ANY(%s::uuid[])", (seed.all_dept_ids,))


@pytest.fixture
def api_env(monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[TestClient, SeedData]]:
    from app.config.env import settings

    monkeypatch.setattr(settings, "app_env", "test")
    monkeypatch.setattr(settings, "allow_dev_user_header", True)
    with TestClient(_build_t09_test_app()) as client:
        seed = _insert_seed_data(client)
        try:
            yield client, seed
        finally:
            _cleanup_seed_data(client, seed)
