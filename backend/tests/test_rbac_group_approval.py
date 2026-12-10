import base64
import hashlib
import hmac
import json
import time
import uuid
from collections.abc import Iterator
from dataclasses import dataclass

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from app.config.env import settings
from app.main import app
from app.middlewares.error_handler import register_error_handlers
from app.middlewares.rbac import (
    CurrentUser,
    require_group_role,
    require_roles,
)


@dataclass(frozen=True)
class SeedData:
    dept_a_id: str
    dept_b_id: str
    school_admin_id: str
    dept_admin_a_id: str
    student_id: str
    pending_user_id: str
    suspended_user_id: str
    leader_id: str
    vice_leader_id: str
    member_id: str
    inactive_member_id: str
    group_a_pending_id: str
    group_b_pending_id: str
    group_null_pending_id: str
    group_active_id: str

    @property
    def all_user_ids(self) -> list[str]:
        return [
            self.school_admin_id,
            self.dept_admin_a_id,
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
            self.group_null_pending_id,
            self.group_active_id,
        ]

    @property
    def all_dept_ids(self) -> list[str]:
        return [self.dept_a_id, self.dept_b_id]


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def make_hs256_jwt(payload: dict[str, object], secret: str) -> str:
    header = {"alg": "HS256", "typ": "JWT"}
    header_seg = _b64url(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    payload_seg = _b64url(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header_seg}.{payload_seg}".encode("ascii")
    sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{header_seg}.{payload_seg}.{_b64url(sig)}"


def _insert_seed_data(client: TestClient) -> SeedData:
    tag = uuid.uuid4().hex[:8]
    seed = SeedData(
        dept_a_id=str(uuid.uuid4()),
        dept_b_id=str(uuid.uuid4()),
        school_admin_id=str(uuid.uuid4()),
        dept_admin_a_id=str(uuid.uuid4()),
        student_id=str(uuid.uuid4()),
        pending_user_id=str(uuid.uuid4()),
        suspended_user_id=str(uuid.uuid4()),
        leader_id=str(uuid.uuid4()),
        vice_leader_id=str(uuid.uuid4()),
        member_id=str(uuid.uuid4()),
        inactive_member_id=str(uuid.uuid4()),
        group_a_pending_id=str(uuid.uuid4()),
        group_b_pending_id=str(uuid.uuid4()),
        group_null_pending_id=str(uuid.uuid4()),
        group_active_id=str(uuid.uuid4()),
    )
    pool = client.app.state.db_pool
    with pool.connection() as conn:
        with conn.transaction():
            conn.execute(
                "INSERT INTO departments (department_id, code, name) VALUES (%s, %s, %s), (%s, %s, %s)",
                (
                    seed.dept_a_id,
                    f"CNTT_{tag}",
                    f"Cong nghe thong tin {tag}",
                    seed.dept_b_id,
                    f"TOAN_{tag}",
                    f"Toan Tin hoc {tag}",
                ),
            )
            users_rows = [
                (seed.school_admin_id, f"school_{tag}@hcmus.edu.vn", "hash", "School Admin", "Active"),
                (seed.dept_admin_a_id, f"dept_a_{tag}@hcmus.edu.vn", "hash", "Dept Admin A", "Active"),
                (seed.student_id, f"student_{tag}@student.hcmus.edu.vn", "hash", "Student No Role", "Active"),
                (seed.pending_user_id, f"pending_{tag}@student.hcmus.edu.vn", "hash", "Pending User", "Pending Verification"),
                (seed.suspended_user_id, f"suspended_{tag}@student.hcmus.edu.vn", "hash", "Suspended User", "Temporarily Suspended"),
                (seed.leader_id, f"leader_{tag}@student.hcmus.edu.vn", "hash", "Group Leader", "Active"),
                (seed.vice_leader_id, f"vice_{tag}@student.hcmus.edu.vn", "hash", "Group Vice", "Active"),
                (seed.member_id, f"member_{tag}@student.hcmus.edu.vn", "hash", "Group Member", "Active"),
                (seed.inactive_member_id, f"left_{tag}@student.hcmus.edu.vn", "hash", "Left Member", "Active"),
            ]
            with conn.cursor() as cur:
                cur.executemany(
                    "INSERT INTO users (user_id, email, password_hash, full_name, status) VALUES (%s, %s, %s, %s, %s)",
                    users_rows,
                )
            conn.execute(
                """
                INSERT INTO user_role_assignments (user_id, role, department_id)
                VALUES (%s, 'SchoolAdmin', NULL), (%s, 'DepartmentAdmin', %s)
                """,
                (seed.school_admin_id, seed.dept_admin_a_id, seed.dept_a_id),
            )
            groups_rows = [
                (
                    seed.group_a_pending_id,
                    f"Nhom Khoa A {tag}",
                    "Nhap mon lap trinh",
                    "On thi",
                    seed.dept_a_id,
                    "On tap giua ky",
                    True,
                    "Public",
                    10,
                    "Pending Approval",
                    seed.student_id,
                ),
                (
                    seed.group_b_pending_id,
                    f"Nhom Khoa B {tag}",
                    "Dai so tuyen tinh",
                    "Do an",
                    seed.dept_b_id,
                    "Giai bai tap tuan",
                    True,
                    "Public",
                    10,
                    "Pending Approval",
                    seed.student_id,
                ),
                (
                    seed.group_null_pending_id,
                    f"Nhom Lien Khoa {tag}",
                    "Tieng Anh hoc thuat",
                    "Ngoai ngu",
                    None,
                    "Luyen giao tiep",
                    True,
                    "Private",
                    15,
                    "Pending Approval",
                    seed.student_id,
                ),
                (
                    seed.group_active_id,
                    f"Nhom Active {tag}",
                    "Co so du lieu",
                    "Nghien cuu",
                    seed.dept_a_id,
                    "Thao luan SQL",
                    True,
                    "Public",
                    10,
                    "Active",
                    seed.leader_id,
                ),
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
            memberships = [
                (seed.group_active_id, seed.leader_id, "Leader", True),
                (seed.group_active_id, seed.vice_leader_id, "ViceLeader", True),
                (seed.group_active_id, seed.member_id, "Member", True),
                (seed.group_active_id, seed.inactive_member_id, "Member", False),
            ]
            with conn.cursor() as cur:
                cur.executemany(
                    """
                    INSERT INTO group_memberships (group_id, user_id, group_role, is_active)
                    VALUES (%s, %s, %s, %s)
                    """,
                    memberships,
                )
    return seed


def _cleanup_seed_data(client: TestClient, seed: SeedData) -> None:
    pool = client.app.state.db_pool
    with pool.connection() as conn:
        with conn.transaction():
            conn.execute(
                "DELETE FROM audit_logs WHERE actor_id = ANY(%s::uuid[]) OR entity_id = ANY(%s::uuid[])",
                (seed.all_user_ids, seed.all_group_ids),
            )
            conn.execute(
                "DELETE FROM notifications WHERE user_id = ANY(%s::uuid[])",
                (seed.all_user_ids,),
            )
            conn.execute(
                "DELETE FROM group_memberships WHERE group_id = ANY(%s::uuid[]) OR user_id = ANY(%s::uuid[])",
                (seed.all_group_ids, seed.all_user_ids),
            )
            conn.execute(
                "DELETE FROM study_groups WHERE group_id = ANY(%s::uuid[]) OR created_by = ANY(%s::uuid[])",
                (seed.all_group_ids, seed.all_user_ids),
            )
            conn.execute(
                "DELETE FROM user_role_assignments WHERE user_id = ANY(%s::uuid[])",
                (seed.all_user_ids,),
            )
            conn.execute(
                "DELETE FROM users WHERE user_id = ANY(%s::uuid[])",
                (seed.all_user_ids,),
            )
            conn.execute(
                "DELETE FROM departments WHERE department_id = ANY(%s::uuid[])",
                (seed.all_dept_ids,),
            )


@pytest.fixture
def api_env() -> Iterator[tuple[TestClient, SeedData]]:
    with TestClient(app) as client:
        seed = _insert_seed_data(client)
        try:
            yield client, seed
        finally:
            _cleanup_seed_data(client, seed)


def test_unauthenticated_request_returns_401(api_env: tuple[TestClient, SeedData]) -> None:
    client, _ = api_env
    resp = client.get("/api/admin/study-groups")
    assert resp.status_code == 401
    assert resp.json()["success"] is False
    assert resp.json()["errorCode"] == "UNAUTHORIZED"


def test_pending_and_suspended_user_blocked_ac02(api_env: tuple[TestClient, SeedData]) -> None:
    client, seed = api_env
    for uid in (seed.pending_user_id, seed.suspended_user_id):
        resp = client.get("/api/admin/study-groups", headers={"X-User-Id": uid})
        assert resp.status_code == 403
        assert resp.json()["errorCode"] == "ACCOUNT_NOT_ACTIVE"


def test_active_user_without_role_row_defaults_to_student_and_blocked_from_admin(
    api_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = api_env
    resp = client.get("/api/admin/study-groups", headers={"X-User-Id": seed.student_id})
    assert resp.status_code == 403
    assert resp.json()["errorCode"] == "FORBIDDEN"


def test_jwt_hs256_supports_sub_user_id_userId_and_rejects_invalid_or_expired(
    api_env: tuple[TestClient, SeedData],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, seed = api_env
    secret = "test-studyconnect-jwt-secret-key"
    monkeypatch.setattr(settings, "jwt_secret", secret)

    now = int(time.time())
    for claim_key in ("sub", "user_id", "userId"):
        token = make_hs256_jwt({claim_key: seed.school_admin_id, "exp": now + 300}, secret)
        resp = client.get(
            "/api/admin/study-groups",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert resp.status_code == 200

    bad_sig = make_hs256_jwt({"sub": seed.school_admin_id, "exp": now + 300}, "wrong-secret")
    assert (
        client.get("/api/admin/study-groups", headers={"Authorization": f"Bearer {bad_sig}"}).status_code
        == 401
    )

    expired = make_hs256_jwt({"sub": seed.school_admin_id, "exp": now - 10}, secret)
    resp_exp = client.get("/api/admin/study-groups", headers={"Authorization": f"Bearer {expired}"})
    assert resp_exp.status_code == 401
    assert resp_exp.json()["errorCode"] == "TOKEN_EXPIRED"


def test_dev_header_fallback_disabled_in_production(
    api_env: tuple[TestClient, SeedData],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, seed = api_env
    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setattr(settings, "allow_dev_user_header", False)

    resp = client.get("/api/admin/study-groups", headers={"X-User-Id": seed.school_admin_id})
    assert resp.status_code == 401
    assert resp.json()["errorCode"] == "UNAUTHORIZED"


def test_department_admin_lists_only_own_department_and_blocks_other_dept_ac10(
    api_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = api_env
    resp = client.get("/api/admin/study-groups", headers={"X-User-Id": seed.dept_admin_a_id})
    assert resp.status_code == 200
    body = resp.json()
    assert body["success"] is True
    group_ids = {item["groupId"] for item in body["data"]["items"]}
    assert seed.group_a_pending_id in group_ids
    assert seed.group_b_pending_id not in group_ids
    assert seed.group_null_pending_id not in group_ids

    resp_other = client.get(
        f"/api/admin/study-groups?department_id={seed.dept_b_id}",
        headers={"X-User-Id": seed.dept_admin_a_id},
    )
    assert resp_other.status_code == 403
    assert resp_other.json()["errorCode"] == "DEPARTMENT_SCOPE_FORBIDDEN"


def test_department_admin_cannot_approve_or_reject_other_dept_or_null_dept_ac10(
    api_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = api_env
    for target_group in (seed.group_b_pending_id, seed.group_null_pending_id):
        r_approve = client.post(
            f"/api/admin/study-groups/{target_group}/approve",
            headers={"X-User-Id": seed.dept_admin_a_id},
        )
        assert r_approve.status_code == 403
        assert r_approve.json()["errorCode"] == "DEPARTMENT_SCOPE_FORBIDDEN"

        r_reject = client.post(
            f"/api/admin/study-groups/{target_group}/reject",
            headers={"X-User-Id": seed.dept_admin_a_id},
            json={"rejectionReason": "Thu tu choi trai khoa"},
        )
        assert r_reject.status_code == 403
        assert r_reject.json()["errorCode"] == "DEPARTMENT_SCOPE_FORBIDDEN"


def test_department_admin_approves_own_dept_group_creates_leader_audit_and_notification(
    api_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = api_env
    resp = client.post(
        f"/api/admin/study-groups/{seed.group_a_pending_id}/approve",
        headers={"X-User-Id": seed.dept_admin_a_id},
        json={"note": "Hop le"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["success"] is True
    assert body["data"]["groupId"] == seed.group_a_pending_id
    assert body["data"]["status"] == "Active"
    assert body["data"]["approvedBy"] == seed.dept_admin_a_id

    pool = client.app.state.db_pool
    with pool.connection() as conn:
        member_row = conn.execute(
            "SELECT group_role::text, is_active FROM group_memberships WHERE group_id = %s AND user_id = %s",
            (seed.group_a_pending_id, seed.student_id),
        ).fetchone()
        assert member_row == ("Leader", True)

        audit_row = conn.execute(
            "SELECT actor_id::text, action, entity_type, reason FROM audit_logs WHERE entity_id = %s ORDER BY created_at DESC LIMIT 1",
            (seed.group_a_pending_id,),
        ).fetchone()
        assert audit_row is not None
        assert audit_row[0] == seed.dept_admin_a_id
        assert audit_row[1] == "APPROVE_GROUP"
        assert audit_row[2] == "study_groups"

        notif_row = conn.execute(
            "SELECT user_id::text, title, body FROM notifications WHERE user_id = %s ORDER BY created_at DESC LIMIT 1",
            (seed.student_id,),
        ).fetchone()
        assert notif_row is not None
        assert notif_row[0] == seed.student_id


def test_school_admin_approves_any_and_null_department_group(
    api_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = api_env
    for target_group in (seed.group_b_pending_id, seed.group_null_pending_id):
        resp = client.post(
            f"/api/admin/study-groups/{target_group}/approve",
            headers={"X-User-Id": seed.school_admin_id},
        )
        assert resp.status_code == 200
        assert resp.json()["data"]["status"] == "Active"
        assert resp.json()["data"]["approvedBy"] == seed.school_admin_id


def test_reject_group_requires_non_empty_reason_open08(
    api_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = api_env
    for bad_body in ({}, {"rejectionReason": "   "}, {"rejection_reason": ""}):
        resp = client.post(
            f"/api/admin/study-groups/{seed.group_a_pending_id}/reject",
            headers={"X-User-Id": seed.dept_admin_a_id},
            json=bad_body,
        )
        assert resp.status_code == 400
        assert resp.json()["success"] is False


def test_reject_group_accepts_reason_aliases_and_records_audit_and_notification(
    api_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = api_env
    r1 = client.post(
        f"/api/admin/study-groups/{seed.group_a_pending_id}/reject",
        headers={"X-User-Id": seed.dept_admin_a_id},
        json={"rejectionReason": "Muc dich chua ro rang"},
    )
    assert r1.status_code == 200
    assert r1.json()["data"]["status"] == "Rejected"
    assert r1.json()["data"]["rejectionReason"] == "Muc dich chua ro rang"

    r2 = client.post(
        f"/api/admin/study-groups/{seed.group_b_pending_id}/reject",
        headers={"X-User-Id": seed.school_admin_id},
        json={"reason": "Trung ten phong khac"},
    )
    assert r2.status_code == 200
    assert r2.json()["data"]["status"] == "Rejected"
    assert r2.json()["data"]["rejectionReason"] == "Trung ten phong khac"

    pool = client.app.state.db_pool
    with pool.connection() as conn:
        audit_row = conn.execute(
            "SELECT action, reason FROM audit_logs WHERE entity_id = %s ORDER BY created_at DESC LIMIT 1",
            (seed.group_a_pending_id,),
        ).fetchone()
        assert audit_row == ("REJECT_GROUP", "Muc dich chua ro rang")

        notif_row_a = conn.execute(
            "SELECT body FROM notifications WHERE user_id = %s AND link_url = %s",
            (seed.student_id, f"/groups/{seed.group_a_pending_id}"),
        ).fetchone()
        assert notif_row_a is not None
        assert "Muc dich chua ro rang" in notif_row_a[0]

        notif_row_b = conn.execute(
            "SELECT body FROM notifications WHERE user_id = %s AND link_url = %s",
            (seed.student_id, f"/groups/{seed.group_b_pending_id}"),
        ).fetchone()
        assert notif_row_b is not None
        assert "Trung ten phong khac" in notif_row_b[0]


def test_cannot_approve_or_reject_non_pending_group_returns_409(
    api_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = api_env
    r1 = client.post(
        f"/api/admin/study-groups/{seed.group_active_id}/approve",
        headers={"X-User-Id": seed.school_admin_id},
    )
    assert r1.status_code == 409
    assert r1.json()["errorCode"] == "GROUP_NOT_PENDING_APPROVAL"

    r2 = client.post(
        f"/api/admin/study-groups/{seed.group_active_id}/reject",
        headers={"X-User-Id": seed.school_admin_id},
        json={"rejection_reason": "Khong the tu choi phong da Active"},
    )
    assert r2.status_code == 409
    assert r2.json()["errorCode"] == "GROUP_NOT_PENDING_APPROVAL"


def test_require_group_role_enforces_leader_viceleader_member_ac06(
    api_env: tuple[TestClient, SeedData],
) -> None:
    main_client, seed = api_env

    probe_app = FastAPI()
    register_error_handlers(probe_app)
    probe_app.state.db_pool = main_client.app.state.db_pool

    @probe_app.post("/probe/{group_id}/approve-member")
    def approve_member_probe(
        group_id: str,
        user: CurrentUser = Depends(require_group_role("Leader", "ViceLeader")),
    ) -> dict[str, str]:
        return {"userId": user.user_id, "groupId": group_id}

    @probe_app.get("/probe/student-check")
    def student_fallback_probe(
        user: CurrentUser = Depends(require_roles("Student")),
    ) -> dict[str, object]:
        return {"userId": user.user_id, "hasStudent": user.has_role("Student")}

    with TestClient(probe_app) as probe_client:
        assert (
            probe_client.post(
                f"/probe/{seed.group_active_id}/approve-member",
                headers={"X-User-Id": seed.leader_id},
            ).status_code
            == 200
        )
        assert (
            probe_client.post(
                f"/probe/{seed.group_active_id}/approve-member",
                headers={"X-User-Id": seed.vice_leader_id},
            ).status_code
            == 200
        )
        r_member = probe_client.post(
            f"/probe/{seed.group_active_id}/approve-member",
            headers={"X-User-Id": seed.member_id},
        )
        assert r_member.status_code == 403
        assert r_member.json()["errorCode"] == "GROUP_ROLE_FORBIDDEN"

        r_inactive = probe_client.post(
            f"/probe/{seed.group_active_id}/approve-member",
            headers={"X-User-Id": seed.inactive_member_id},
        )
        assert r_inactive.status_code == 403
        assert r_inactive.json()["errorCode"] == "NOT_GROUP_MEMBER"

        r_student = probe_client.get(
            "/probe/student-check",
            headers={"X-User-Id": seed.student_id},
        )
        assert r_student.status_code == 200
        assert r_student.json()["hasStudent"] is True
