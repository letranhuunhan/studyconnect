from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager
import time
import uuid

from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg_pool import ConnectionPool
import pytest

from app.config.db import check_database_connection, create_pool
from app.config.env import settings
from app.middlewares.error_handler import register_error_handlers
from app.modules.admin_groups.controller import router as admin_groups_router
from app.modules.admin_users.routes import router as admin_users_router
from app.modules.auth.routes import router as auth_router
from tests.conftest import SeedData, _cleanup_seed_data, _insert_seed_data, make_hs256_jwt


@asynccontextmanager
async def _lifespan(app: FastAPI) -> AsyncIterator[None]:
    pool: ConnectionPool = create_pool()
    try:
        check_database_connection(pool)
        app.state.db_pool = pool
        yield
    finally:
        pool.close()


def _build_admin_users_test_app() -> FastAPI:
    test_app = FastAPI(title="StudyConnect Admin Users T-13 Test", lifespan=_lifespan)
    register_error_handlers(test_app)
    test_app.include_router(auth_router, prefix="/api/auth")
    test_app.include_router(admin_groups_router, prefix="/api/admin/study-groups")
    test_app.include_router(admin_users_router, prefix="/api/admin/users")
    return test_app


def _auth_headers(user_id: str) -> dict[str, str]:
    secret = settings.jwt_secret or settings.jwt_secret_key
    token = make_hs256_jwt(
        {"sub": user_id, "exp": int(time.time()) + 3600},
        secret,
    )
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def admin_users_env() -> Iterator[tuple[TestClient, SeedData, list[str]]]:
    extra_user_ids: list[str] = []
    with TestClient(_build_admin_users_test_app()) as client:
        seed = _insert_seed_data(client)
        try:
            yield client, seed, extra_user_ids
        finally:
            pool: ConnectionPool = client.app.state.db_pool
            if extra_user_ids:
                with pool.connection() as conn:
                    with conn.transaction():
                        conn.execute(
                            "DELETE FROM audit_logs WHERE actor_id = ANY(%s::uuid[]) OR entity_id = ANY(%s::uuid[])",
                            (extra_user_ids, extra_user_ids),
                        )
                        conn.execute(
                            "DELETE FROM notifications WHERE user_id = ANY(%s::uuid[])",
                            (extra_user_ids,),
                        )
                        conn.execute(
                            "DELETE FROM user_role_assignments WHERE user_id = ANY(%s::uuid[])",
                            (extra_user_ids,),
                        )
                        conn.execute(
                            "DELETE FROM users WHERE user_id = ANY(%s::uuid[])",
                            (extra_user_ids,),
                        )
            _cleanup_seed_data(client, seed)


def test_admin_users_requires_school_admin_role(
    admin_users_env: tuple[TestClient, SeedData, list[str]],
) -> None:
    """[NFR-SEC-02] Chỉ SchoolAdmin mới được truy cập /api/admin/users."""
    client, seed, _ = admin_users_env

    unauth = client.get("/api/admin/users")
    assert unauth.status_code == 401

    for forbidden_uid in (seed.student_id, seed.moderator_id, seed.dept_admin_a_id):
        headers = _auth_headers(forbidden_uid)
        assert client.get("/api/admin/users", headers=headers).status_code == 403
        assert (
            client.patch(
                f"/api/admin/users/{seed.student_id}/status",
                headers=headers,
                json={"status": "Temporarily Suspended", "reason": "Test"},
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/api/admin/users/staff",
                headers=headers,
                json={
                    "email": f"staff_{uuid.uuid4().hex[:8]}@hcmus.edu.vn",
                    "full_name": "Blocked Staff",
                    "password": "Password123!",
                    "role": "Moderator",
                },
            ).status_code
            == 403
        )


def test_list_and_get_user_detail_with_filters(
    admin_users_env: tuple[TestClient, SeedData, list[str]],
) -> None:
    """Tra cứu danh sách tài khoản với filter q, status, role, department_id và xem chi tiết."""
    client, seed, extra_user_ids = admin_users_env
    headers = _auth_headers(seed.school_admin_id)

    res_dept = client.get(
        "/api/admin/users",
        headers=headers,
        params={"role": "DepartmentAdmin", "department_id": seed.dept_a_id},
    )
    assert res_dept.status_code == 200
    body = res_dept.json()
    assert body["success"] is True
    returned_ids = {item["userId"] for item in body["data"]["items"]}
    assert seed.dept_admin_a_id in returned_ids
    assert seed.dept_admin_ab_id in returned_ids
    assert seed.student_id not in returned_ids

    res_susp = client.get(
        "/api/admin/users",
        headers=headers,
        params={"status": "Temporarily Suspended", "q": "Suspended"},
    )
    assert res_susp.status_code == 200
    susp_ids = {item["userId"] for item in res_susp.json()["data"]["items"]}
    assert seed.suspended_user_id in susp_ids

    detail_res = client.get(f"/api/admin/users/{seed.dept_admin_ab_id}", headers=headers)
    assert detail_res.status_code == 200
    detail = detail_res.json()["data"]
    assert detail["userId"] == seed.dept_admin_ab_id
    assert len(detail["roles"]) == 2

    missing_res = client.get(f"/api/admin/users/{uuid.uuid4()}", headers=headers)
    assert missing_res.status_code == 404
    assert missing_res.json()["errorCode"] == "USER_NOT_FOUND"

    # Ký tự wildcard SQL (%, _) phải được escape, không khớp toàn bộ bảng
    clean_user_id = str(uuid.uuid4())
    extra_user_ids.append(clean_user_id)
    with client.app.state.db_pool.connection() as conn:
        with conn.transaction():
            conn.execute(
                "INSERT INTO users (user_id, email, password_hash, full_name, status) VALUES (%s, %s, %s, %s, 'Active')",
                (clean_user_id, f"clean.{uuid.uuid4().hex[:8]}@student.hcmus.edu.vn", "hash", "Clean User"),
            )

    res_percent = client.get("/api/admin/users", headers=headers, params={"q": "%"})
    assert res_percent.status_code == 200
    percent_ids = {item["userId"] for item in res_percent.json()["data"]["items"]}
    assert seed.student_id not in percent_ids
    assert clean_user_id not in percent_ids

    res_underscore = client.get("/api/admin/users", headers=headers, params={"q": "_"})
    assert res_underscore.status_code == 200
    underscore_ids = {item["userId"] for item in res_underscore.json()["data"]["items"]}
    # Email seed chứa dấu '_' thật nên khớp, còn user không chứa '_' thì không khớp
    assert seed.student_id in underscore_ids
    assert clean_user_id not in underscore_ids


def test_lock_disable_and_unlock_student_account_with_audit_and_instant_jwt_block(
    admin_users_env: tuple[TestClient, SeedData, list[str]],
) -> None:
    """[FR-AUTH-06] [FR-ADMIN-06] Khóa/mở khóa tài khoản ghi AuditLog, Notification và chặn JWT tức thì."""
    client, seed, extra_user_ids = admin_users_env
    admin_headers = _auth_headers(seed.school_admin_id)
    student_headers = _auth_headers(seed.student_id)

    # 1. Cấm tự khóa chính mình
    self_lock = client.patch(
        f"/api/admin/users/{seed.school_admin_id}/status",
        headers=admin_headers,
        json={"status": "Temporarily Suspended", "reason": "Self lock"},
    )
    assert self_lock.status_code == 400
    assert self_lock.json()["errorCode"] == "CANNOT_MODIFY_OWN_STATUS"

    # 2. Cấm khóa SchoolAdmin khác
    other_admin_id = str(uuid.uuid4())
    extra_user_ids.append(other_admin_id)
    with client.app.state.db_pool.connection() as conn:
        with conn.transaction():
            conn.execute(
                "INSERT INTO users (user_id, email, password_hash, full_name, status) VALUES (%s, %s, %s, %s, 'Active')",
                (other_admin_id, f"admin2_{uuid.uuid4().hex[:8]}@hcmus.edu.vn", "hash", "School Admin 2"),
            )
            conn.execute(
                "INSERT INTO user_role_assignments (user_id, role) VALUES (%s, 'SchoolAdmin')",
                (other_admin_id,),
            )
    lock_admin = client.patch(
        f"/api/admin/users/{other_admin_id}/status",
        headers=admin_headers,
        json={"status": "Disabled", "reason": "Try lock admin"},
    )
    assert lock_admin.status_code == 403
    assert lock_admin.json()["errorCode"] == "CANNOT_LOCK_SCHOOL_ADMIN"

    # 3. Khóa thiếu lý do -> 400
    no_reason = client.patch(
        f"/api/admin/users/{seed.student_id}/status",
        headers=admin_headers,
        json={"status": "Temporarily Suspended", "reason": "   "},
    )
    assert no_reason.status_code == 400
    assert no_reason.json()["errorCode"] == "LOCK_REASON_REQUIRED"

    # 4. Chặn mọi thay đổi trạng thái của tài khoản Pending Verification (chống lách OTP 2 bước)
    for target_status, body in (
        ("Active", {"status": "Active"}),
        ("Disabled", {"status": "Disabled", "reason": "Bypass test"}),
        ("Temporarily Suspended", {"status": "Temporarily Suspended", "reason": "Bypass test"}),
    ):
        pending_change = client.patch(
            f"/api/admin/users/{seed.pending_user_id}/status",
            headers=admin_headers,
            json=body,
        )
        assert pending_change.status_code == 409, f"Failed for {target_status}"
        assert pending_change.json()["errorCode"] == "CANNOT_MODIFY_PENDING_USER"

    with client.app.state.db_pool.connection() as conn:
        pending_status_row = conn.execute(
            "SELECT status::text FROM users WHERE user_id = %s::uuid",
            (seed.pending_user_id,),
        ).fetchone()
    assert pending_status_row is not None
    assert pending_status_row[0] == "Pending Verification"

    # 5. Khóa tạm thời sinh viên -> 200, JWT của sinh viên lập tức bị chặn 403 ở /api/auth/me
    assert client.get("/api/auth/me", headers=student_headers).status_code == 200

    suspend_res = client.patch(
        f"/api/admin/users/{seed.student_id}/status",
        headers=admin_headers,
        json={"status": "Temporarily Suspended", "reason": "Spam link quảng cáo"},
    )
    assert suspend_res.status_code == 200
    assert suspend_res.json()["data"]["status"] == "Temporarily Suspended"

    blocked_me = client.get("/api/auth/me", headers=student_headers)
    assert blocked_me.status_code == 403
    assert blocked_me.json()["errorCode"] == "ACCOUNT_LOCKED"

    # Trùng trạng thái -> 409
    same_status = client.patch(
        f"/api/admin/users/{seed.student_id}/status",
        headers=admin_headers,
        json={"status": "Temporarily Suspended", "reason": "Lặp lại"},
    )
    assert same_status.status_code == 409
    assert same_status.json()["errorCode"] == "USER_STATUS_UNCHANGED"

    # 6. Chuyển sang Disabled rồi mở khóa Active trở lại
    disable_res = client.patch(
        f"/api/admin/users/{seed.student_id}/status",
        headers=admin_headers,
        json={"status": "Disabled", "reason": "Tái phạm nghiêm trọng"},
    )
    assert disable_res.status_code == 200
    assert disable_res.json()["data"]["status"] == "Disabled"

    unlock_res = client.patch(
        f"/api/admin/users/{seed.student_id}/status",
        headers=admin_headers,
        json={"status": "Active", "reason": "Đã xử lý khiếu nại"},
    )
    assert unlock_res.status_code == 200
    assert unlock_res.json()["data"]["status"] == "Active"
    assert client.get("/api/auth/me", headers=student_headers).status_code == 200

    # Kiểm tra audit_logs và notifications đã được ghi đủ 3 hành động
    with client.app.state.db_pool.connection() as conn:
        audit_actions = [
            row[0]
            for row in conn.execute(
                "SELECT action FROM audit_logs WHERE entity_id = %s::uuid ORDER BY created_at ASC",
                (seed.student_id,),
            ).fetchall()
        ]
        notif_count = conn.execute(
            "SELECT COUNT(*) FROM notifications WHERE user_id = %s::uuid",
            (seed.student_id,),
        ).fetchone()[0]
    assert audit_actions == ["SUSPEND_USER", "DISABLE_USER", "UNLOCK_USER"]
    assert notif_count == 3


def test_create_staff_department_admin_and_moderator_can_login_and_act_in_scope(
    admin_users_env: tuple[TestClient, SeedData, list[str]],
) -> None:
    """[FR-ADMIN-01] [OPEN-08] [OPEN-09] Tạo Admin khoa & Moderator, đăng nhập thật và kiểm tra phạm vi khoa."""
    client, seed, extra_user_ids = admin_users_env
    admin_headers = _auth_headers(seed.school_admin_id)

    # 1. Domain ngoài trường -> 400
    bad_domain = client.post(
        "/api/admin/users/staff",
        headers=admin_headers,
        json={
            "email": "outsider@gmail.com",
            "full_name": "Outsider",
            "password": "Password123!",
            "role": "Moderator",
        },
    )
    assert bad_domain.status_code == 400
    assert bad_domain.json()["errorCode"] == "EMAIL_DOMAIN_NOT_ALLOWED"

    # 2. DepartmentAdmin thiếu department_ids -> 400
    no_dept = client.post(
        "/api/admin/users/staff",
        headers=admin_headers,
        json={
            "email": f"da_nodept_{uuid.uuid4().hex[:8]}@hcmus.edu.vn",
            "full_name": "Admin Khoa Thieu Khoa",
            "password": "Password123!",
            "role": "DepartmentAdmin",
            "department_ids": [],
        },
    )
    assert no_dept.status_code == 400
    assert no_dept.json()["errorCode"] == "DEPARTMENT_REQUIRED"

    # 3. department_id không tồn tại -> 400
    bad_dept = client.post(
        "/api/admin/users/staff",
        headers=admin_headers,
        json={
            "email": f"da_baddept_{uuid.uuid4().hex[:8]}@hcmus.edu.vn",
            "full_name": "Admin Khoa Sai Ma",
            "password": "Password123!",
            "role": "DepartmentAdmin",
            "departmentIds": [str(uuid.uuid4())],
        },
    )
    assert bad_dept.status_code == 400
    assert bad_dept.json()["errorCode"] == "DEPARTMENT_NOT_FOUND"

    # 4. Tạo DepartmentAdmin hợp lệ (khoa A) bằng camelCase
    da_email = f"da_cntt_{uuid.uuid4().hex[:8]}@hcmus.edu.vn"
    create_da = client.post(
        "/api/admin/users/staff",
        headers=admin_headers,
        json={
            "email": da_email,
            "fullName": "Admin Khoa CNTT",
            "password": "Password123!",
            "role": "DepartmentAdmin",
            "departmentIds": [seed.dept_a_id],
        },
    )
    assert create_da.status_code == 201
    da_data = create_da.json()["data"]
    extra_user_ids.append(da_data["userId"])
    assert da_data["status"] == "Active"
    assert len(da_data["roles"]) == 1
    assert da_data["roles"][0]["role"] == "DepartmentAdmin"
    assert da_data["roles"][0]["departmentId"] == seed.dept_a_id

    # Trùng email -> 409
    dup_da = client.post(
        "/api/admin/users/staff",
        headers=admin_headers,
        json={
            "email": da_email,
            "full_name": "Duplicate",
            "password": "Password123!",
            "role": "DepartmentAdmin",
            "department_ids": [seed.dept_a_id],
        },
    )
    assert dup_da.status_code == 409
    assert dup_da.json()["errorCode"] == "EMAIL_ALREADY_REGISTERED"

    # Đăng nhập thật bằng tài khoản Admin khoa vừa tạo và kiểm tra phạm vi duyệt phòng
    login_res = client.post(
        "/api/auth/login",
        json={"email": da_email, "password": "Password123!"},
    )
    assert login_res.status_code == 200
    da_token = login_res.json()["data"]["access_token"]
    da_headers = {"Authorization": f"Bearer {da_token}"}

    # Xem phòng khoa A được (200), xem phòng khoa B bị chặn (403)
    assert (
        client.get(
            "/api/admin/study-groups",
            headers=da_headers,
            params={"department_id": seed.dept_a_id},
        ).status_code
        == 200
    )
    assert (
        client.get(
            "/api/admin/study-groups",
            headers=da_headers,
            params={"department_id": seed.dept_b_id},
        ).status_code
        == 403
    )

    # 5. Tạo Moderator hàng đợi chung (department_ids rỗng + assigned_category)
    mod_email = f"mod_spam_{uuid.uuid4().hex[:8]}@hcmus.edu.vn"
    create_mod = client.post(
        "/api/admin/users/staff",
        headers=admin_headers,
        json={
            "email": mod_email,
            "full_name": "Kiem Duyet Vien Spam",
            "password": "Password123!",
            "role": "Moderator",
            "department_ids": [],
            "assigned_category": "Spam",
        },
    )
    assert create_mod.status_code == 201
    mod_data = create_mod.json()["data"]
    extra_user_ids.append(mod_data["userId"])
    assert len(mod_data["roles"]) == 1
    assert mod_data["roles"][0]["role"] == "Moderator"
    assert mod_data["roles"][0]["departmentId"] is None
    assert mod_data["roles"][0]["assignedCategory"] == "Spam"


def test_update_role_scope_and_revoke_assignment(
    admin_users_env: tuple[TestClient, SeedData, list[str]],
) -> None:
    """[FR-ADMIN-01] Cập nhật phạm vi không bị trùng NULL, giữ nguyên role khác, và thu hồi đúng quyền."""
    client, seed, _ = admin_users_env
    admin_headers = _auth_headers(seed.school_admin_id)

    # 1. Không gán role cho tài khoản không Active -> 409
    inactive_assign = client.put(
        f"/api/admin/users/{seed.suspended_user_id}/roles",
        headers=admin_headers,
        json={"role": "Moderator", "department_ids": []},
    )
    assert inactive_assign.status_code == 409
    assert inactive_assign.json()["errorCode"] == "USER_NOT_ACTIVE"

    # 2. Gán DepartmentAdmin với 2 khoa (cố tình truyền trùng dept_a để kiểm tra khử trùng)
    update_da = client.put(
        f"/api/admin/users/{seed.student_id}/roles",
        headers=admin_headers,
        json={
            "role": "DepartmentAdmin",
            "department_ids": [seed.dept_a_id, seed.dept_a_id, seed.dept_b_id],
            "reason": "Bổ nhiệm phụ trách 2 khoa",
        },
    )
    assert update_da.status_code == 200
    da_roles = [r for r in update_da.json()["data"]["roles"] if r["role"] == "DepartmentAdmin"]
    assert len(da_roles) == 2
    assert {r["departmentId"] for r in da_roles} == {seed.dept_a_id, seed.dept_b_id}

    # 3. Gán thêm Moderator toàn trường (NULL department) 2 lần liên tiếp -> không tạo dòng trùng
    for category in ("Spam", "Academic"):
        update_mod = client.put(
            f"/api/admin/users/{seed.student_id}/roles",
            headers=admin_headers,
            json={
                "role": "Moderator",
                "department_ids": [],
                "assigned_category": category,
            },
        )
        assert update_mod.status_code == 200

    roles_after = update_mod.json()["data"]["roles"]
    mod_roles = [r for r in roles_after if r["role"] == "Moderator"]
    da_roles_kept = [r for r in roles_after if r["role"] == "DepartmentAdmin"]
    assert len(mod_roles) == 1
    assert mod_roles[0]["departmentId"] is None
    assert mod_roles[0]["assignedCategory"] == "Academic"
    # Cập nhật Moderator không làm mất 2 phân công DepartmentAdmin đã có
    assert len(da_roles_kept) == 2

    # 4. Thu hồi 1 phân công Moderator
    mod_assignment_id = mod_roles[0]["assignmentId"]
    revoke_res = client.delete(
        f"/api/admin/users/{seed.student_id}/roles/{mod_assignment_id}",
        headers=admin_headers,
        params={"reason": "Kết thúc nhiệm kỳ kiểm duyệt"},
    )
    assert revoke_res.status_code == 200
    remaining_roles = revoke_res.json()["data"]["roles"]
    assert all(r["assignmentId"] != mod_assignment_id for r in remaining_roles)
    assert len(remaining_roles) == 2

    # Thu hồi lại lần 2 -> 404
    revoke_again = client.delete(
        f"/api/admin/users/{seed.student_id}/roles/{mod_assignment_id}",
        headers=admin_headers,
    )
    assert revoke_again.status_code == 404
    assert revoke_again.json()["errorCode"] == "ROLE_ASSIGNMENT_NOT_FOUND"

    # 5. Không cho thu hồi SchoolAdmin -> 403
    admin_detail = client.get(
        f"/api/admin/users/{seed.school_admin_id}",
        headers=admin_headers,
    ).json()["data"]
    school_admin_assignment_id = admin_detail["roles"][0]["assignmentId"]
    revoke_protected = client.delete(
        f"/api/admin/users/{seed.school_admin_id}/roles/{school_admin_assignment_id}",
        headers=admin_headers,
    )
    assert revoke_protected.status_code == 403
    assert revoke_protected.json()["errorCode"] == "CANNOT_REVOKE_PROTECTED_ROLE"
