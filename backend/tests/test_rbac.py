import time

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config.env import Settings, settings
from app.middlewares.error_handler import register_error_handlers
from app.middlewares.rbac import (
    CurrentUser,
    require_department_scope,
    require_group_role,
    require_roles,
)
from tests.conftest import SeedData, make_hs256_jwt


def _build_rbac_probe_client(main_client: TestClient) -> TestClient:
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

    @probe_app.get("/probe/departments/{department_id}")
    def dept_scope_path_probe(
        department_id: str,
        user: CurrentUser = Depends(require_department_scope()),
    ) -> dict[str, str]:
        return {"userId": user.user_id, "departmentId": department_id}

    @probe_app.get("/probe/departments")
    def dept_scope_query_probe(
        user: CurrentUser = Depends(require_department_scope()),
    ) -> dict[str, str]:
        return {"userId": user.user_id}

    return TestClient(probe_app)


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


def test_moderator_blocked_from_admin_endpoints_with_403(
    api_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = api_env
    resp = client.get("/api/admin/study-groups", headers={"X-User-Id": seed.moderator_id})
    assert resp.status_code == 403
    assert resp.json()["errorCode"] == "FORBIDDEN"


def test_jwt_hs256_requires_sub_claim_and_rejects_expired_and_revoked(
    api_env: tuple[TestClient, SeedData],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.modules.auth.revocation import clear_revoked_tokens, revoke_token

    client, seed = api_env
    secret = "test-studyconnect-jwt-secret-key-32bytes"
    monkeypatch.setattr(settings, "jwt_secret", secret)
    now = int(time.time())

    # Chỉ chấp nhận chuẩn claim "sub" thống nhất với auth/dependencies.py
    token = make_hs256_jwt({"sub": seed.school_admin_id, "exp": now + 300}, secret)
    resp = client.get("/api/admin/study-groups", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200

    # Token không có "sub" (dùng user_id / userId cũ) phải bị từ chối
    for legacy_key in ("user_id", "userId"):
        legacy_token = make_hs256_jwt({legacy_key: seed.school_admin_id, "exp": now + 300}, secret)
        legacy_resp = client.get(
            "/api/admin/study-groups", headers={"Authorization": f"Bearer {legacy_token}"}
        )
        assert legacy_resp.status_code == 401
        assert legacy_resp.json()["errorCode"] == "INVALID_TOKEN"

    # Token bị thu hồi sau khi logout phải bị chặn ngay 401 TOKEN_REVOKED
    revoke_token(token, now + 300)
    try:
        revoked_resp = client.get(
            "/api/admin/study-groups", headers={"Authorization": f"Bearer {token}"}
        )
        assert revoked_resp.status_code == 401
        assert revoked_resp.json()["errorCode"] == "TOKEN_REVOKED"
    finally:
        clear_revoked_tokens()

    bad_sig = make_hs256_jwt({"sub": seed.school_admin_id, "exp": now + 300}, "wrong-secret")
    assert client.get("/api/admin/study-groups", headers={"Authorization": f"Bearer {bad_sig}"}).status_code == 401

    expired = make_hs256_jwt({"sub": seed.school_admin_id, "exp": now - 10}, secret)
    resp_exp = client.get("/api/admin/study-groups", headers={"Authorization": f"Bearer {expired}"})
    assert resp_exp.status_code == 401
    assert resp_exp.json()["errorCode"] == "TOKEN_EXPIRED"


def test_jwt_rejects_alg_none_missing_exp_and_non_finite_exp(
    api_env: tuple[TestClient, SeedData],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, seed = api_env
    secret = "test-studyconnect-jwt-secret-key-32bytes"
    monkeypatch.setattr(settings, "jwt_secret", secret)

    alg_none = make_hs256_jwt({"sub": seed.school_admin_id, "exp": int(time.time()) + 300}, secret, alg="none")
    missing_exp = make_hs256_jwt({"sub": seed.school_admin_id}, secret)
    nan_exp = make_hs256_jwt({"sub": seed.school_admin_id, "exp": float("nan")}, secret)

    for bad_token in (alg_none, missing_exp, nan_exp):
        resp = client.get("/api/admin/study-groups", headers={"Authorization": f"Bearer {bad_token}"})
        assert resp.status_code == 401
        assert resp.json()["errorCode"] == "INVALID_TOKEN"


def test_dev_header_fallback_disabled_in_development_and_production(
    api_env: tuple[TestClient, SeedData],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, seed = api_env
    # [P0] Chặn tuyệt đối X-User-Id ở cả development lẫn production (kể cả khi allow_dev_user_header=True)
    for env_name in ("development", "production"):
        monkeypatch.setattr(settings, "app_env", env_name)
        resp = client.get("/api/admin/study-groups", headers={"X-User-Id": seed.school_admin_id})
        assert resp.status_code == 401
        assert resp.json()["errorCode"] == "UNAUTHORIZED"

    with pytest.raises(ValidationError):
        Settings(
            app_env="development",
            database_url="postgresql://postgres:postgres@localhost:5432/studyconnect",
            jwt_secret_key="a" * 32,
            allow_dev_user_header=True,
        )

    with pytest.raises(ValidationError):
        Settings(
            app_env="production",
            database_url="postgresql://postgres:postgres@localhost:5432/studyconnect",
            jwt_secret="too-short",
            otp_delivery="smtp",
            smtp_host="smtp.example.com",
            smtp_from="noreply@example.com",
        )


def test_require_group_role_enforces_roles_and_group_status_ac06_ac09(
    api_env: tuple[TestClient, SeedData],
) -> None:
    main_client, seed = api_env
    with _build_rbac_probe_client(main_client) as probe_client:
        assert probe_client.post(f"/probe/{seed.group_active_id}/approve-member", headers={"X-User-Id": seed.leader_id}).status_code == 200
        assert probe_client.post(f"/probe/{seed.group_active_id}/approve-member", headers={"X-User-Id": seed.vice_leader_id}).status_code == 200

        r_member = probe_client.post(f"/probe/{seed.group_active_id}/approve-member", headers={"X-User-Id": seed.member_id})
        assert r_member.status_code == 403
        assert r_member.json()["errorCode"] == "GROUP_ROLE_FORBIDDEN"

        r_inactive = probe_client.post(f"/probe/{seed.group_active_id}/approve-member", headers={"X-User-Id": seed.inactive_member_id})
        assert r_inactive.status_code == 403
        assert r_inactive.json()["errorCode"] == "NOT_GROUP_MEMBER"

        for blocked_group in (seed.group_archived_id, seed.group_locked_id):
            r_closed = probe_client.post(f"/probe/{blocked_group}/approve-member", headers={"X-User-Id": seed.leader_id})
            assert r_closed.status_code == 403
            assert r_closed.json()["errorCode"] == "GROUP_NOT_ACCESSIBLE"

        r_student = probe_client.get("/probe/student-check", headers={"X-User-Id": seed.student_id})
        assert r_student.status_code == 200
        assert r_student.json()["hasStudent"] is True


def test_require_department_scope_enforces_assigned_departments(
    api_env: tuple[TestClient, SeedData],
) -> None:
    main_client, seed = api_env
    with _build_rbac_probe_client(main_client) as probe_client:
        assert probe_client.get(f"/probe/departments/{seed.dept_a_id}", headers={"X-User-Id": seed.dept_admin_a_id}).status_code == 200
        assert probe_client.get(f"/probe/departments/{seed.dept_c_id}", headers={"X-User-Id": seed.school_admin_id}).status_code == 200

        r_other = probe_client.get(f"/probe/departments/{seed.dept_b_id}", headers={"X-User-Id": seed.dept_admin_a_id})
        assert r_other.status_code == 403
        assert r_other.json()["errorCode"] == "DEPARTMENT_SCOPE_FORBIDDEN"

        r_null = probe_client.get("/probe/departments", headers={"X-User-Id": seed.dept_admin_null_id})
        assert r_null.status_code == 403
        assert r_null.json()["errorCode"] == "DEPARTMENT_SCOPE_FORBIDDEN"

        r_bad_uuid = probe_client.get("/probe/departments/not-a-uuid", headers={"X-User-Id": seed.school_admin_id})
        assert r_bad_uuid.status_code == 400
        assert r_bad_uuid.json()["errorCode"] == "INVALID_DEPARTMENT_ID"

        r_camel_other = probe_client.get(
            f"/probe/departments?departmentId={seed.dept_b_id}",
            headers={"X-User-Id": seed.dept_admin_a_id},
        )
        assert r_camel_other.status_code == 403
        assert r_camel_other.json()["errorCode"] == "DEPARTMENT_SCOPE_FORBIDDEN"


def test_jwt_non_ascii_and_malformed_base64_return_401_not_500(
    api_env: tuple[TestClient, SeedData],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.exceptions import AppError
    from app.middlewares.rbac import decode_hs256_jwt

    client, _ = api_env
    secret = "secret-key-for-test-only"
    monkeypatch.setattr(settings, "jwt_secret", secret)

    with pytest.raises(AppError) as exc_info:
        decode_hs256_jwt("eyJhbGciOiJIUzI1NiJ9.tiếng_việt.abc", secret)
    assert exc_info.value.status_code == 401
    assert exc_info.value.error_code == "INVALID_TOKEN"

    resp = client.get(
        "/api/admin/study-groups",
        headers={"Authorization": "Bearer eyJhbGciOiJIUzI1NiJ9.abc=def.xyz"},
    )
    assert resp.status_code == 401
    assert resp.json()["errorCode"] == "INVALID_TOKEN"


def test_jwt_nbf_in_future_rejected_and_whitespace_secret_rejected_in_prod(
    api_env: tuple[TestClient, SeedData],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, seed = api_env
    secret = "secret-key-for-test-only"
    monkeypatch.setattr(settings, "jwt_secret", secret)

    now = int(time.time())
    future_nbf = make_hs256_jwt(
        {"sub": seed.school_admin_id, "nbf": now + 300, "exp": now + 3600},
        secret,
    )
    r_nbf = client.get("/api/admin/study-groups", headers={"Authorization": f"Bearer {future_nbf}"})
    assert r_nbf.status_code == 401
    assert r_nbf.json()["errorCode"] == "INVALID_TOKEN"

    with pytest.raises(ValidationError):
        Settings(
            app_env="production",
            database_url="postgresql://postgres:postgres@localhost:5432/studyconnect",
            jwt_secret=" " * 40,
            otp_delivery="smtp",
            smtp_host="smtp.example.com",
            smtp_from="noreply@example.com",
        )


def test_require_department_scope_blocks_hpp_query_conflict(
    api_env: tuple[TestClient, SeedData],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    main_client, seed = api_env
    with _build_rbac_probe_client(main_client) as probe_client:
        r_hpp = probe_client.get(
            f"/probe/departments?department_id={seed.dept_a_id}&departmentId={seed.dept_b_id}",
            headers={"X-User-Id": seed.dept_admin_a_id},
        )
        assert r_hpp.status_code == 400
        assert r_hpp.json()["errorCode"] == "INVALID_REQUEST"

        r_dup = probe_client.get(
            f"/probe/departments?department_id={seed.dept_a_id}&department_id={seed.dept_b_id}",
            headers={"X-User-Id": seed.dept_admin_a_id},
        )
        assert r_dup.status_code == 400
        assert r_dup.json()["errorCode"] == "INVALID_REQUEST"

    monkeypatch.setattr(settings, "jwt_secret", "   ")
    token = make_hs256_jwt({"sub": seed.school_admin_id, "exp": int(time.time()) + 300}, "   ")
    r_ws = main_client.get("/api/admin/study-groups", headers={"Authorization": f"Bearer {token}"})
    assert r_ws.status_code == 401
    assert r_ws.json()["errorCode"] == "INVALID_TOKEN"


def test_rbac_falls_back_to_jwt_secret_key_when_jwt_secret_is_none(
    api_env: tuple[TestClient, SeedData],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Nếu .env có JWT_SECRET= rỗng (None) thì rbac vẫn dùng JWT_SECRET_KEY."""
    client, seed = api_env
    monkeypatch.setattr(settings, "jwt_secret", None)
    token = make_hs256_jwt(
        {"sub": seed.school_admin_id, "exp": int(time.time()) + 300},
        settings.jwt_secret_key,
    )
    resp = client.get("/api/admin/study-groups", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
