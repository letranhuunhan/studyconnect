import uuid

import pytest
from fastapi.testclient import TestClient

from tests.conftest import SeedData


def test_department_admin_lists_only_own_department_and_supports_alias_ac10(
    api_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = api_env
    resp = client.get("/api/admin/study-groups", headers={"X-User-Id": seed.dept_admin_a_id})
    assert resp.status_code == 200
    items = resp.json()["data"]["items"]
    group_ids = {item["groupId"] for item in items}
    assert seed.group_a_pending_id in group_ids
    assert seed.group_b_pending_id not in group_ids
    assert seed.group_null_pending_id not in group_ids
    group_a = next(item for item in items if item["groupId"] == seed.group_a_pending_id)
    assert group_a["creatorName"] == "Student"
    assert group_a["creatorEmail"].endswith("@student.hcmus.edu.vn")

    resp_camel = client.get(
        f"/api/admin/study-groups?departmentId={seed.dept_a_id}",
        headers={"X-User-Id": seed.dept_admin_a_id},
    )
    assert resp_camel.status_code == 200
    assert {item["groupId"] for item in resp_camel.json()["data"]["items"]} == {seed.group_a_pending_id}

    resp_other = client.get(
        f"/api/admin/study-groups?department_id={seed.dept_b_id}",
        headers={"X-User-Id": seed.dept_admin_a_id},
    )
    assert resp_other.status_code == 403
    assert resp_other.json()["errorCode"] == "DEPARTMENT_SCOPE_FORBIDDEN"


def test_department_admin_multi_dept_and_zero_dept_scope(
    api_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = api_env
    r_null = client.get("/api/admin/study-groups", headers={"X-User-Id": seed.dept_admin_null_id})
    assert r_null.status_code == 403
    assert r_null.json()["errorCode"] == "DEPARTMENT_SCOPE_FORBIDDEN"

    r_ab = client.get("/api/admin/study-groups", headers={"X-User-Id": seed.dept_admin_ab_id})
    assert r_ab.status_code == 200
    ab_ids = {item["groupId"] for item in r_ab.json()["data"]["items"]}
    assert {seed.group_a_pending_id, seed.group_b_pending_id}.issubset(ab_ids)
    assert seed.group_c_pending_id not in ab_ids

    r_approve_b = client.post(
        f"/api/admin/study-groups/{seed.group_b_pending_id}/approve",
        headers={"X-User-Id": seed.dept_admin_ab_id},
    )
    assert r_approve_b.status_code == 200

    r_approve_c = client.post(
        f"/api/admin/study-groups/{seed.group_c_pending_id}/approve",
        headers={"X-User-Id": seed.dept_admin_ab_id},
    )
    assert r_approve_c.status_code == 403
    assert r_approve_c.json()["errorCode"] == "DEPARTMENT_SCOPE_FORBIDDEN"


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


def test_approve_resets_last_activity_creates_leader_audit_and_notification(
    api_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = api_env
    pool = client.app.state.db_pool
    with pool.connection() as conn:
        old_ts = conn.execute(
            "UPDATE study_groups SET last_activity_at = NOW() - INTERVAL '20 days' WHERE group_id = %s RETURNING last_activity_at",
            (seed.group_a_pending_id,),
        ).fetchone()[0]

    resp = client.post(
        f"/api/admin/study-groups/{seed.group_a_pending_id}/approve",
        headers={"X-User-Id": seed.dept_admin_a_id},
        json={"note": "Hop le"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["data"]["status"] == "Active"
    assert body["data"]["approvedBy"] == seed.dept_admin_a_id

    with pool.connection() as conn:
        new_ts = conn.execute(
            "SELECT last_activity_at FROM study_groups WHERE group_id = %s",
            (seed.group_a_pending_id,),
        ).fetchone()[0]
        assert new_ts > old_ts
        assert conn.execute(
            "SELECT group_role::text, is_active FROM group_memberships WHERE group_id = %s AND user_id = %s",
            (seed.group_a_pending_id, seed.student_id),
        ).fetchone() == ("Leader", True)
        assert conn.execute(
            "SELECT actor_id::text, action, entity_type FROM audit_logs WHERE entity_id = %s ORDER BY created_at DESC LIMIT 1",
            (seed.group_a_pending_id,),
        ).fetchone() == (seed.dept_admin_a_id, "APPROVE_GROUP", "study_groups")
        assert conn.execute(
            "SELECT user_id::text FROM notifications WHERE user_id = %s AND link_url = %s",
            (seed.student_id, f"/groups/{seed.group_a_pending_id}"),
        ).fetchone() == (seed.student_id,)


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


def test_approve_blocks_uncommitted_purpose_and_inactive_creator(
    api_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = api_env
    pool = client.app.state.db_pool
    with pool.connection() as conn:
        conn.execute("UPDATE study_groups SET purpose_committed = FALSE WHERE group_id = %s", (seed.group_a_pending_id,))
        conn.execute("UPDATE study_groups SET created_by = %s WHERE group_id = %s", (seed.suspended_user_id, seed.group_b_pending_id))

    r_uncommitted = client.post(
        f"/api/admin/study-groups/{seed.group_a_pending_id}/approve",
        headers={"X-User-Id": seed.school_admin_id},
    )
    assert r_uncommitted.status_code == 400
    assert r_uncommitted.json()["errorCode"] == "PURPOSE_NOT_COMMITTED"

    r_inactive_creator = client.post(
        f"/api/admin/study-groups/{seed.group_b_pending_id}/approve",
        headers={"X-User-Id": seed.school_admin_id},
    )
    assert r_inactive_creator.status_code == 409
    assert r_inactive_creator.json()["errorCode"] == "CREATOR_NOT_ACTIVE"


def test_reject_http_requires_non_empty_reason_open08(
    api_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = api_env
    r_no_body = client.post(
        f"/api/admin/study-groups/{seed.group_a_pending_id}/reject",
        headers={"X-User-Id": seed.dept_admin_a_id},
    )
    assert r_no_body.status_code == 400
    assert r_no_body.json()["errorCode"] == "REJECTION_REASON_REQUIRED"

    for empty_payload in ({}, {"rejectionReason": "   "}, {"rejection_reason": ""}):
        resp = client.post(
            f"/api/admin/study-groups/{seed.group_a_pending_id}/reject",
            headers={"X-User-Id": seed.dept_admin_a_id},
            json=empty_payload,
        )
        assert resp.status_code == 400
        assert resp.json()["errorCode"] == "REJECTION_REASON_REQUIRED"


def test_reject_group_keeps_approved_by_null_and_records_logs(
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
    assert r1.json()["data"]["approvedBy"] is None
    assert r1.json()["data"]["rejectionReason"] == "Muc dich chua ro rang"

    r2 = client.post(
        f"/api/admin/study-groups/{seed.group_b_pending_id}/reject",
        headers={"X-User-Id": seed.school_admin_id},
        json={"reason": "Trung ten phong khac"},
    )
    assert r2.status_code == 200
    assert r2.json()["data"]["approvedBy"] is None

    with client.app.state.db_pool.connection() as conn:
        assert conn.execute(
            "SELECT action, reason FROM audit_logs WHERE entity_id = %s ORDER BY created_at DESC LIMIT 1",
            (seed.group_a_pending_id,),
        ).fetchone() == ("REJECT_GROUP", "Muc dich chua ro rang")
        notif = conn.execute(
            "SELECT body FROM notifications WHERE user_id = %s AND link_url = %s",
            (seed.student_id, f"/groups/{seed.group_a_pending_id}"),
        ).fetchone()
        assert notif is not None and "Muc dich chua ro rang" in notif[0]


def test_not_found_and_non_pending_group_errors(
    api_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = api_env
    r_404 = client.post(f"/api/admin/study-groups/{uuid.uuid4()}/approve", headers={"X-User-Id": seed.school_admin_id})
    assert r_404.status_code == 404
    assert r_404.json()["errorCode"] == "GROUP_NOT_FOUND"

    r_409_app = client.post(f"/api/admin/study-groups/{seed.group_active_id}/approve", headers={"X-User-Id": seed.school_admin_id})
    assert r_409_app.status_code == 409
    assert r_409_app.json()["errorCode"] == "GROUP_NOT_PENDING_APPROVAL"

    r_409_rej = client.post(
        f"/api/admin/study-groups/{seed.group_active_id}/reject",
        headers={"X-User-Id": seed.school_admin_id},
        json={"rejection_reason": "Da Active"},
    )
    assert r_409_rej.status_code == 409
    assert r_409_rej.json()["errorCode"] == "GROUP_NOT_PENDING_APPROVAL"


@pytest.mark.xfail(
    reason="Blocked by origin/develop error_handler.py:36 TypeError on RequestValidationError.errors(include_url=False)",
    strict=False,
)
def test_fastapi_validation_400_returns_details(
    api_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = api_env
    r_bad_uuid = client.post("/api/admin/study-groups/not-a-uuid/approve", headers={"X-User-Id": seed.school_admin_id})
    assert r_bad_uuid.status_code == 400
    assert r_bad_uuid.json()["errorCode"] == "INVALID_REQUEST"

    r_bad_dept = client.get("/api/admin/study-groups?departmentId=bad-uuid", headers={"X-User-Id": seed.school_admin_id})
    assert r_bad_dept.status_code == 400
    assert r_bad_dept.json()["errorCode"] == "INVALID_REQUEST"


def test_approve_with_whitespace_note_stores_null_audit_reason(
    api_env: tuple[TestClient, SeedData],
) -> None:
    from app.middlewares.rbac import CurrentUser, RoleAssignment
    from app.modules.admin_groups import service
    from app.modules.admin_groups.schemas import GroupDecisionParams

    client, seed = api_env
    actor = CurrentUser(
        user_id=seed.dept_admin_a_id,
        email="dept_a@hcmus.edu.vn",
        full_name="Dept Admin A",
        status="Active",
        assignments=(RoleAssignment(role="DepartmentAdmin", department_id=seed.dept_a_id),),
    )
    service.approve_study_group(
        client.app.state.db_pool,
        GroupDecisionParams(group_id=seed.group_a_pending_id, actor=actor, reason_or_note="   "),
    )
    with client.app.state.db_pool.connection() as conn:
        audit_row = conn.execute(
            "SELECT reason FROM audit_logs WHERE entity_id = %s ORDER BY created_at DESC LIMIT 1",
            (seed.group_a_pending_id,),
        ).fetchone()
        assert audit_row == (None,)


def test_approve_blocks_when_creator_reaches_max_groups_br03(
    api_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = api_env
    extra_group_ids = [str(uuid.uuid4()) for _ in range(10)]
    with client.app.state.db_pool.connection() as conn:
        with conn.transaction():
            for idx, gid in enumerate(extra_group_ids):
                conn.execute(
                    """
                    INSERT INTO study_groups (
                        group_id, name, subject_name, group_type, department_id,
                        purpose, purpose_committed, privacy, max_members, status, created_by
                    ) VALUES (%s, %s, 'Test', 'On thi', %s, 'Test BR-03', TRUE, 'Public', 10, 'Active', %s)
                    """,
                    (gid, f"Active {idx}", seed.dept_a_id, seed.student_id),
                )
                conn.execute(
                    "INSERT INTO group_memberships (group_id, user_id, group_role, is_active) VALUES (%s, %s, 'Leader', TRUE)",
                    (gid, seed.student_id),
                )

    resp = client.post(
        f"/api/admin/study-groups/{seed.group_a_pending_id}/approve",
        headers={"X-User-Id": seed.dept_admin_a_id},
    )
    assert resp.status_code == 409
    assert resp.json()["errorCode"] == "MAX_GROUPS_REACHED"


def test_reject_deactivates_precreated_leader_membership(
    api_env: tuple[TestClient, SeedData],
) -> None:
    client, seed = api_env
    with client.app.state.db_pool.connection() as conn:
        with conn.transaction():
            conn.execute(
                "INSERT INTO group_memberships (group_id, user_id, group_role, is_active) VALUES (%s, %s, 'Leader', TRUE)",
                (seed.group_a_pending_id, seed.student_id),
            )

    resp = client.post(
        f"/api/admin/study-groups/{seed.group_a_pending_id}/reject",
        headers={"X-User-Id": seed.dept_admin_a_id},
        json={"rejectionReason": "Khong dat yeu cau"},
    )
    assert resp.status_code == 200
    with client.app.state.db_pool.connection() as conn:
        row = conn.execute(
            "SELECT is_active, left_at IS NOT NULL FROM group_memberships WHERE group_id = %s AND user_id = %s",
            (seed.group_a_pending_id, seed.student_id),
        ).fetchone()
        assert row == (False, True)


@pytest.mark.xfail(
    reason="Blocked by origin/develop 61204f2: storage/routes.py empty prefix+path",
    strict=False,
)
def test_main_app_wiring_includes_admin_groups() -> None:
    from app.main import fastapi_app

    paths = {route.path for route in fastapi_app.routes}
    assert "/api/admin/study-groups" in paths
