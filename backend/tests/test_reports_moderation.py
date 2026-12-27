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
from app.modules.chat import socket_service
from app.modules.reports.routes import moderation_router, reports_router
from scripts.seed_demo_accounts import DEMO_USERS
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


def _build_reports_test_app() -> FastAPI:
    test_app = FastAPI(title="StudyConnect Reports & Moderation Test", lifespan=_lifespan)
    register_error_handlers(test_app)
    test_app.include_router(reports_router, prefix="/api/reports")
    test_app.include_router(moderation_router, prefix="/api/moderation/reports")
    return test_app


def _auth_headers(user_id: str) -> dict[str, str]:
    secret = settings.jwt_secret or settings.jwt_secret_key
    token = make_hs256_jwt({"sub": user_id, "exp": int(time.time()) + 3600}, secret)
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def reports_env() -> Iterator[tuple[TestClient, SeedData, dict[str, str]]]:
    extra_user_ids: list[str] = []
    with TestClient(_build_reports_test_app()) as client:
        seed = _insert_seed_data(client)
        pool: ConnectionPool = client.app.state.db_pool

        message_id = str(uuid.uuid4())
        deleted_message_id = str(uuid.uuid4())
        mod_own_message_id = str(uuid.uuid4())
        file_id = str(uuid.uuid4())
        review_id = str(uuid.uuid4())
        mod_dept_b_spam_id = str(uuid.uuid4())
        mod_dept_a2_id = str(uuid.uuid4())
        dual_dept_a_admin_dept_b_spam_mod_id = str(uuid.uuid4())
        extra_user_ids.extend(
            [
                mod_dept_b_spam_id,
                mod_dept_a2_id,
                dual_dept_a_admin_dept_b_spam_mod_id,
            ]
        )

        with pool.connection() as conn:
            with conn.transaction():
                conn.execute(
                    "INSERT INTO student_profiles (user_id, department_id, student_code) VALUES (%s::uuid, %s::uuid, %s)",
                    (seed.member_id, seed.dept_b_id, f"SV{uuid.uuid4().hex[:8]}"),
                )
                conn.execute(
                    """
                    INSERT INTO users (user_id, email, password_hash, full_name, status)
                    VALUES
                        (%s::uuid, %s, 'hash', 'Mod Dept B Spam', 'Active'),
                        (%s::uuid, %s, 'hash', 'Mod Dept A Peer', 'Active'),
                        (%s::uuid, %s, 'hash', 'Dual Admin A + Spam Mod B', 'Active')
                    """,
                    (
                        mod_dept_b_spam_id,
                        f"mod_b_{uuid.uuid4().hex[:8]}@hcmus.edu.vn",
                        mod_dept_a2_id,
                        f"mod_a2_{uuid.uuid4().hex[:8]}@hcmus.edu.vn",
                        dual_dept_a_admin_dept_b_spam_mod_id,
                        f"dual_ab_{uuid.uuid4().hex[:8]}@hcmus.edu.vn",
                    ),
                )
                conn.execute(
                    """
                    INSERT INTO user_role_assignments (user_id, role, department_id, assigned_category)
                    VALUES
                        (%s::uuid, 'Moderator', %s::uuid, 'Spam'),
                        (%s::uuid, 'Moderator', %s::uuid, NULL),
                        (%s::uuid, 'DepartmentAdmin', %s::uuid, NULL),
                        (%s::uuid, 'Moderator', %s::uuid, 'Spam')
                    """,
                    (
                        mod_dept_b_spam_id,
                        seed.dept_b_id,
                        mod_dept_a2_id,
                        seed.dept_a_id,
                        dual_dept_a_admin_dept_b_spam_mod_id,
                        seed.dept_a_id,
                        dual_dept_a_admin_dept_b_spam_mod_id,
                        seed.dept_b_id,
                    ),
                )
                conn.execute(
                    """
                    INSERT INTO group_messages (message_id, group_id, sender_id, content, is_deleted)
                    VALUES
                        (%s::uuid, %s::uuid, %s::uuid, 'Link quang cao spam vi pham noi quy', FALSE),
                        (%s::uuid, %s::uuid, %s::uuid, 'Noi dung chat da xoa nhung phai giu cho kiem duyet', TRUE),
                        (%s::uuid, %s::uuid, %s::uuid, 'Tin nhan do Moderator A gui', FALSE)
                    """,
                    (
                        message_id,
                        seed.group_active_id,
                        seed.member_id,
                        deleted_message_id,
                        seed.group_active_id,
                        seed.member_id,
                        mod_own_message_id,
                        seed.group_active_id,
                        seed.moderator_id,
                    ),
                )
                conn.execute(
                    """
                    INSERT INTO group_files (file_id, group_id, owner_id, file_name, mime_type, file_size_bytes, storage_key)
                    VALUES (%s::uuid, %s::uuid, %s::uuid, 'de_thi_noi_bo.pdf', 'application/pdf', 2048, 'studyconnect/test/de_thi.pdf')
                    """,
                    (file_id, seed.group_active_id, seed.member_id),
                )
                conn.execute(
                    """
                    INSERT INTO contribution_metrics (group_id, user_id, valid_messages_cnt, system_score, peer_score, final_score)
                    VALUES (%s::uuid, %s::uuid, 18, 4.50, 1.50, 3.00)
                    """,
                    (seed.group_active_id, seed.vice_leader_id),
                )
                conn.execute(
                    """
                    INSERT INTO member_reviews (review_id, group_id, reviewer_id, reviewee_id, score, comment)
                    VALUES (%s::uuid, %s::uuid, %s::uuid, %s::uuid, 1, 'Cham diem tra dua 1 sao')
                    """,
                    (review_id, seed.group_active_id, seed.member_id, seed.vice_leader_id),
                )

        ids = {
            "message_id": message_id,
            "deleted_message_id": deleted_message_id,
            "mod_own_message_id": mod_own_message_id,
            "file_id": file_id,
            "review_id": review_id,
            "mod_dept_b_spam_id": mod_dept_b_spam_id,
            "mod_dept_a2_id": mod_dept_a2_id,
            "dual_role_id": dual_dept_a_admin_dept_b_spam_mod_id,
        }
        try:
            yield client, seed, ids
        finally:
            with pool.connection() as conn:
                with conn.transaction():
                    conn.execute(
                        "DELETE FROM audit_logs WHERE entity_type = 'reports' AND (actor_id = ANY(%s::uuid[]) OR actor_id = ANY(%s::uuid[]))",
                        (seed.all_user_ids, extra_user_ids),
                    )
                    conn.execute(
                        "DELETE FROM notifications WHERE user_id = ANY(%s::uuid[])",
                        (extra_user_ids,),
                    )
                    conn.execute(
                        "DELETE FROM reports WHERE reporter_id = ANY(%s::uuid[]) OR reporter_id = ANY(%s::uuid[])",
                        (seed.all_user_ids, extra_user_ids),
                    )
                    conn.execute(
                        "DELETE FROM member_reviews WHERE group_id = ANY(%s::uuid[])",
                        (seed.all_group_ids,),
                    )
                    conn.execute(
                        "DELETE FROM contribution_metrics WHERE group_id = ANY(%s::uuid[])",
                        (seed.all_group_ids,),
                    )
                    conn.execute(
                        "DELETE FROM group_files WHERE group_id = ANY(%s::uuid[])",
                        (seed.all_group_ids,),
                    )
                    conn.execute(
                        "DELETE FROM group_messages WHERE group_id = ANY(%s::uuid[])",
                        (seed.all_group_ids,),
                    )
                    conn.execute(
                        "DELETE FROM student_profiles WHERE user_id = ANY(%s::uuid[])",
                        (seed.all_user_ids,),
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


def test_submit_all_five_report_types_and_enforce_group_member_permissions(
    reports_env: tuple[TestClient, SeedData, dict[str, str]],
) -> None:
    """[FR-REPORT-01..02] [OPEN-05] [FR-RATE-06] Gửi báo cáo 5 loại + chặn người ngoài/đã rời nhóm báo cáo nội bộ."""
    client, seed, ids = reports_env
    student_headers = _auth_headers(seed.student_id)
    left_member_headers = _auth_headers(seed.inactive_member_id)
    leader_headers = _auth_headers(seed.leader_id)
    vice_headers = _auth_headers(seed.vice_leader_id)
    member_headers = _auth_headers(seed.member_id)

    assert client.post("/api/reports", json={}).status_code == 401

    self_rep = client.post(
        "/api/reports",
        headers=student_headers,
        json={"targetType": "User", "targetId": seed.student_id, "reason": "Self report"},
    )
    assert self_rep.status_code == 400
    assert self_rep.json()["errorCode"] == "SELF_REPORT_FORBIDDEN"

    missing_rep = client.post(
        "/api/reports",
        headers=student_headers,
        json={"targetType": "Group", "targetId": str(uuid.uuid4()), "reason": "Missing group"},
    )
    assert missing_rep.status_code == 404
    assert missing_rep.json()["errorCode"] == "TARGET_NOT_FOUND"

    # [OPEN-05] Người ngoài nhóm và thành viên đã rời nhóm (is_active=FALSE) bị chặn báo cáo Message/File nội bộ
    for unauthorized_headers in (student_headers, left_member_headers):
        blocked_msg = client.post(
            "/api/reports",
            headers=unauthorized_headers,
            json={"targetType": "Message", "targetId": ids["message_id"], "reason": "Spam"},
        )
        assert blocked_msg.status_code == 403
        assert blocked_msg.json()["errorCode"] == "NOT_GROUP_MEMBER"

        blocked_file = client.post(
            "/api/reports",
            headers=unauthorized_headers,
            json={"targetType": "File", "targetId": ids["file_id"], "reason": "Chia se de thi"},
        )
        assert blocked_file.status_code == 403
        assert blocked_file.json()["errorCode"] == "NOT_GROUP_MEMBER"

    # [FR-RATE-06] Khiếu nại Review: chặn người ngoài, người đã rời nhóm và thành viên thường không phải reviewee/Leader
    for non_appealer_headers in (student_headers, left_member_headers, member_headers):
        blocked_rev = client.post(
            "/api/reports",
            headers=non_appealer_headers,
            json={"targetType": "Review", "targetId": ids["review_id"], "reason": "Khieu nai diem"},
        )
        assert blocked_rev.status_code == 403
        assert blocked_rev.json()["errorCode"] == "REVIEW_APPEAL_FORBIDDEN"

    r_user = client.post(
        "/api/reports",
        headers=leader_headers,
        json={
            "targetType": "User",
            "targetId": seed.member_id,
            "reason": "Quấy rối thành viên",
            "description": "Nhắn tin xúc phạm",
        },
    )
    assert r_user.status_code == 201
    assert r_user.json()["data"]["departmentId"] == seed.dept_b_id
    assert r_user.json()["data"]["status"] == "New"

    r_msg = client.post(
        "/api/reports",
        headers=leader_headers,
        json={
            "targetType": "Message",
            "targetId": ids["message_id"],
            "reason": "Spam / Quảng cáo sai mục đích học tập",
        },
    )
    assert r_msg.status_code == 201
    assert r_msg.json()["data"]["departmentId"] == seed.dept_a_id

    # Chống spam gửi trùng báo cáo đang mở bởi cùng 1 người dùng trên cùng đối tượng
    dup_msg = client.post(
        "/api/reports",
        headers=leader_headers,
        json={
            "targetType": "Message",
            "targetId": ids["message_id"],
            "reason": "Gửi lặp lại khi báo cáo cũ vẫn đang mở",
        },
    )
    assert dup_msg.status_code == 409
    assert dup_msg.json()["errorCode"] == "DUPLICATE_OPEN_REPORT"

    # Thành viên khác trong nhóm vẫn báo cáo độc lập được trên cùng đối tượng
    other_member_msg = client.post(
        "/api/reports",
        headers=vice_headers,
        json={
            "targetType": "Message",
            "targetId": ids["message_id"],
            "reason": "Tôi cũng báo cáo tin nhắn spam này",
        },
    )
    assert other_member_msg.status_code == 201

    r_file = client.post(
        "/api/reports",
        headers=leader_headers,
        json={
            "targetType": "File",
            "targetId": ids["file_id"],
            "reason": "Gian lận học thuật / Chia sẻ đề thi",
        },
    )
    assert r_file.status_code == 201
    assert r_file.json()["data"]["departmentId"] == seed.dept_a_id

    r_group = client.post(
        "/api/reports",
        headers=leader_headers,
        json={
            "targetType": "Group",
            "targetId": seed.group_null_pending_id,
            "reason": "Phòng học sai mục đích",
        },
    )
    assert r_group.status_code == 201
    assert r_group.json()["data"]["departmentId"] is None

    # Cả người bị đánh giá (reviewee = vice_leader) lẫn Trưởng nhóm (leader) đều khiếu nại Review hợp lệ
    r_review = client.post(
        "/api/reports",
        headers=vice_headers,
        json={
            "targetType": "Review",
            "targetId": ids["review_id"],
            "reason": "Đánh giá đóng góp bất thường / Trả đũa",
            "description": "Tôi đóng góp đầy đủ nhưng bị chấm 1 sao trả đũa.",
        },
    )
    assert r_review.status_code == 201
    assert r_review.json()["data"]["departmentId"] == seed.dept_a_id

    r_review_leader = client.post(
        "/api/reports",
        headers=leader_headers,
        json={
            "targetType": "Review",
            "targetId": ids["review_id"],
            "reason": "Trưởng nhóm yêu cầu hậu kiểm điểm bất thường",
        },
    )
    assert r_review_leader.status_code == 201

    my_leader_reports = client.get("/api/reports/me", headers=leader_headers)
    assert my_leader_reports.status_code == 200
    assert my_leader_reports.json()["data"]["total"] == 5

    my_vice_reports = client.get("/api/reports/me", headers=vice_headers)
    assert my_vice_reports.status_code == 200
    assert my_vice_reports.json()["data"]["total"] == 2


def test_moderation_queue_scope_dual_role_isolation_and_evidence_snapshots(
    reports_env: tuple[TestClient, SeedData, dict[str, str]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """[OPEN-09] [AC-10] [AC-11] [FR-CHAT-05] Kiểm tra lọc phạm vi đơn/đa vai trò và bằng chứng gốc."""
    client, seed, ids = reports_env
    student_headers = _auth_headers(seed.student_id)
    leader_headers = _auth_headers(seed.leader_id)
    mod_a_headers = _auth_headers(seed.moderator_id)
    mod_b_spam_headers = _auth_headers(ids["mod_dept_b_spam_id"])
    dual_headers = _auth_headers(ids["dual_role_id"])
    dept_a_headers = _auth_headers(seed.dept_admin_a_id)
    school_headers = _auth_headers(seed.school_admin_id)

    assert client.get("/api/moderation/reports", headers=student_headers).status_code == 403

    rep_deleted_msg = client.post(
        "/api/reports",
        headers=leader_headers,
        json={
            "targetType": "Message",
            "targetId": ids["deleted_message_id"],
            "reason": "Nội dung xúc phạm trước khi xóa",
        },
    ).json()["data"]["reportId"]

    rep_b_spam = client.post(
        "/api/reports",
        headers=student_headers,
        json={
            "targetType": "User",
            "targetId": seed.member_id,
            "reason": "Spam link quang cao",
        },
    ).json()["data"]["reportId"]

    rep_b_other = client.post(
        "/api/reports",
        headers=student_headers,
        json={
            "targetType": "Group",
            "targetId": seed.group_b_pending_id,
            "reason": "Phong khong hoat dong",
        },
    ).json()["data"]["reportId"]

    rep_review = client.post(
        "/api/reports",
        headers=_auth_headers(seed.vice_leader_id),
        json={
            "targetType": "Review",
            "targetId": ids["review_id"],
            "reason": "Khiếu nại điểm 50/50",
        },
    ).json()["data"]["reportId"]

    q_dept_a = client.get("/api/moderation/reports", headers=dept_a_headers)
    assert q_dept_a.status_code == 200
    dept_a_ids = {item["reportId"] for item in q_dept_a.json()["data"]["items"]}
    assert {rep_deleted_msg, rep_review} <= dept_a_ids
    assert rep_b_spam not in dept_a_ids

    assert (
        client.get(
            "/api/moderation/reports",
            headers=dept_a_headers,
            params={"departmentId": seed.dept_b_id},
        ).status_code
        == 403
    )
    assert client.get(f"/api/moderation/reports/{rep_b_spam}", headers=dept_a_headers).status_code == 403
    assert client.get(f"/api/moderation/reports/{rep_b_spam}", headers=mod_a_headers).status_code == 403

    q_mod_b = client.get("/api/moderation/reports", headers=mod_b_spam_headers)
    assert q_mod_b.status_code == 200
    mod_b_ids = {item["reportId"] for item in q_mod_b.json()["data"]["items"]}
    assert rep_b_spam in mod_b_ids
    assert rep_b_other not in mod_b_ids

    # Tài khoản kiêm nhiệm (DepartmentAdmin Khoa A + Moderator Spam Khoa B):
    # thấy toàn bộ Khoa A + chỉ thấy mục Spam ở Khoa B, KHÔNG bị rò rỉ báo cáo ngoài Spam ở Khoa B
    q_dual = client.get("/api/moderation/reports", headers=dual_headers)
    assert q_dual.status_code == 200
    dual_ids = {item["reportId"] for item in q_dual.json()["data"]["items"]}
    assert {rep_deleted_msg, rep_review, rep_b_spam} <= dual_ids
    assert rep_b_other not in dual_ids

    q_dual_dept_b = client.get(
        "/api/moderation/reports",
        headers=dual_headers,
        params={"departmentId": seed.dept_b_id},
    )
    assert q_dual_dept_b.status_code == 200
    assert {item["reportId"] for item in q_dual_dept_b.json()["data"]["items"]} == {rep_b_spam}

    dual_forbidden_detail = client.get(
        f"/api/moderation/reports/{rep_b_other}",
        headers=dual_headers,
    )
    assert dual_forbidden_detail.status_code == 403
    assert dual_forbidden_detail.json()["errorCode"] == "DEPARTMENT_SCOPE_FORBIDDEN"

    # Khi đóng vai Moderator ở Khoa B, vẫn được claim và chuyển cấp lên DepartmentAdmin Khoa B,
    # nhưng sau khi đã Escalated thì KHÔNG được dùng quyền DepartmentAdmin Khoa A để tự đóng báo cáo Khoa B
    assert client.post(f"/api/moderation/reports/{rep_b_spam}/claim", headers=dual_headers).status_code == 200
    dual_esc_b = client.post(
        f"/api/moderation/reports/{rep_b_spam}/escalate",
        headers=dual_headers,
        json={"escalateTo": "DepartmentAdmin", "note": "Chuyển lên Admin khoa B xem xét"},
    )
    assert dual_esc_b.status_code == 200
    assert dual_esc_b.json()["data"]["escalatedTo"] == "DepartmentAdmin"

    dual_close_esc_b = client.post(
        f"/api/moderation/reports/{rep_b_spam}/resolve",
        headers=dual_headers,
        json={"resolutionNote": "Cố tình dùng quyền Admin Khoa A đóng báo cáo Khoa B", "hideTargetContent": False},
    )
    assert dual_close_esc_b.status_code == 403
    assert dual_close_esc_b.json()["errorCode"] == "ESCALATED_REPORT_REQUIRES_ADMIN"

    msg_detail = client.get(f"/api/moderation/reports/{rep_deleted_msg}", headers=mod_a_headers)
    assert msg_detail.status_code == 200
    snapshot_msg = msg_detail.json()["data"]["evidenceSnapshot"]
    assert snapshot_msg["isDeleted"] is True
    assert snapshot_msg["content"] == "Noi dung chat da xoa nhung phai giu cho kiem duyet"

    rev_detail = client.get(f"/api/moderation/reports/{rep_review}", headers=school_headers)
    assert rev_detail.status_code == 200
    snapshot_rev = rev_detail.json()["data"]["evidenceSnapshot"]
    assert snapshot_rev["score"] == 1
    assert snapshot_rev["systemScore"] == 4.5
    assert snapshot_rev["finalScore"] == 3.0

    # [P2-10] Bằng chứng User mặc định không trả studentCode ẩn theo privacy_settings
    user_detail = client.get(f"/api/moderation/reports/{rep_b_spam}", headers=school_headers)
    assert user_detail.status_code == 200
    assert "studentCode" not in user_detail.json()["data"]["evidenceSnapshot"]

    # [P2-9] Giới hạn tốc độ gửi báo cáo theo người báo cáo (429 REPORT_RATE_LIMIT_EXCEEDED)
    monkeypatch.setattr(settings, "report_max_per_minute", 2)
    rate_blocked = client.post(
        "/api/reports",
        headers=student_headers,
        json={"targetType": "Group", "targetId": seed.group_c_pending_id, "reason": "Spam bao cao lien tuc"},
    )
    assert rate_blocked.status_code == 429
    assert rate_blocked.json()["errorCode"] == "REPORT_RATE_LIMIT_EXCEEDED"
    monkeypatch.setattr(settings, "report_max_per_minute", 5)


def test_claim_escalate_tier_locks_peer_hijack_and_conflict_of_interest(
    reports_env: tuple[TestClient, SeedData, dict[str, str]],
) -> None:
    """[FR-REPORT-04..06] [OPEN-09] [AC-11] Luồng claim bắt buộc, chống cướp In Review, khóa cấp SchoolAdmin & xung đột lợi ích."""
    client, seed, ids = reports_env
    leader_headers = _auth_headers(seed.leader_id)
    mod_a_headers = _auth_headers(seed.moderator_id)
    mod_a2_headers = _auth_headers(ids["mod_dept_a2_id"])
    dept_a_headers = _auth_headers(seed.dept_admin_a_id)
    school_headers = _auth_headers(seed.school_admin_id)
    pool: ConnectionPool = client.app.state.db_pool

    rep_file_id = client.post(
        "/api/reports",
        headers=leader_headers,
        json={
            "targetType": "File",
            "targetId": ids["file_id"],
            "reason": "Chia sẻ đề thi nội bộ",
        },
    ).json()["data"]["reportId"]

    rep_msg_id = client.post(
        "/api/reports",
        headers=leader_headers,
        json={
            "targetType": "Message",
            "targetId": ids["message_id"],
            "reason": "Spam quảng cáo",
        },
    ).json()["data"]["reportId"]

    rep_null_id = client.post(
        "/api/reports",
        headers=leader_headers,
        json={
            "targetType": "Group",
            "targetId": seed.group_null_pending_id,
            "reason": "Nhóm liên khoa vi phạm",
        },
    ).json()["data"]["reportId"]

    # 1. Bắt buộc phải claim (New -> In Review) trước khi resolve / reject / escalate
    for jump_action, jump_body in (
        ("resolve", {"resolutionNote": "Nhảy cóc", "hideTargetContent": False}),
        ("reject", {"resolutionNote": "Nhảy cóc"}),
        ("escalate", {"escalateTo": "DepartmentAdmin", "note": "Nhảy cóc chuyển cấp"}),
    ):
        jump_res = client.post(
            f"/api/moderation/reports/{rep_file_id}/{jump_action}",
            headers=mod_a_headers,
            json=jump_body,
        )
        assert jump_res.status_code == 409
        assert jump_res.json()["errorCode"] == "REPORT_MUST_BE_CLAIMED_FIRST"

    claim_res = client.post(f"/api/moderation/reports/{rep_file_id}/claim", headers=mod_a_headers)
    assert claim_res.status_code == 200
    assert claim_res.json()["data"]["status"] == "In Review"
    assert claim_res.json()["data"]["assignedTo"] == seed.moderator_id

    # [P2-10] Bằng chứng File không trả khóa nội bộ storageKey
    file_detail_in_review = client.get(f"/api/moderation/reports/{rep_file_id}", headers=mod_a_headers)
    assert file_detail_in_review.status_code == 200
    assert "storageKey" not in file_detail_in_review.json()["data"]["evidenceSnapshot"]

    claim_again = client.post(f"/api/moderation/reports/{rep_file_id}/claim", headers=dept_a_headers)
    assert claim_again.status_code == 409
    assert claim_again.json()["errorCode"] == "REPORT_NOT_CLAIMABLE"

    # 2. Moderator ngang cấp (Mod A2) KHÔNG được ghi đè / chuyển cấp báo cáo đang In Review của Mod A
    for peer_action, peer_body in (
        ("resolve", {"resolutionNote": "Cướp báo cáo", "hideTargetContent": False}),
        ("reject", {"resolutionNote": "Cướp báo cáo"}),
        ("escalate", {"escalateTo": "DepartmentAdmin", "note": "Cướp báo cáo chuyển cấp"}),
    ):
        hijack_res = client.post(
            f"/api/moderation/reports/{rep_file_id}/{peer_action}",
            headers=mod_a2_headers,
            json=peer_body,
        )
        assert hijack_res.status_code == 403
        assert hijack_res.json()["errorCode"] == "REPORT_ASSIGNED_TO_OTHER"

    # 3. Mod A chuyển cấp lên DepartmentAdmin -> Moderator bị khóa xử lý
    esc_dept = client.post(
        f"/api/moderation/reports/{rep_file_id}/escalate",
        headers=mod_a_headers,
        json={
            "escalateTo": "DepartmentAdmin",
            "note": "Tài liệu chứa đề thi nội bộ Khoa CNTT, cần Admin khoa xử lý.",
        },
    )
    assert esc_dept.status_code == 200
    assert esc_dept.json()["data"]["status"] == "Escalated"
    assert esc_dept.json()["data"]["escalatedTo"] == "DepartmentAdmin"

    # Hàng đợi Moderator không còn hiển thị báo cáo đã Escalated;
    # Hàng đợi DepartmentAdmin xếp báo cáo Escalated lên #1 đầu danh sách
    mod_queue_after_esc1 = client.get("/api/moderation/reports", headers=mod_a_headers).json()["data"]["items"]
    assert rep_file_id not in {item["reportId"] for item in mod_queue_after_esc1}

    dept_queue_after_esc1 = client.get("/api/moderation/reports", headers=dept_a_headers).json()["data"]["items"]
    assert dept_queue_after_esc1[0]["reportId"] == rep_file_id
    assert dept_queue_after_esc1[0]["escalatedTo"] == "DepartmentAdmin"

    # [P2-1] Khi báo cáo đã chuyển lên DepartmentAdmin: Moderator gọi chi tiết GET /{id} bị chặn 403, DepartmentAdmin nhận 200
    mod_detail_esc1 = client.get(f"/api/moderation/reports/{rep_file_id}", headers=mod_a_headers)
    assert mod_detail_esc1.status_code == 403
    assert mod_detail_esc1.json()["errorCode"] == "ESCALATED_REPORT_REQUIRES_ADMIN"
    assert client.get(f"/api/moderation/reports/{rep_file_id}", headers=dept_a_headers).status_code == 200

    assert (
        client.post(
            f"/api/moderation/reports/{rep_file_id}/resolve",
            headers=mod_a_headers,
            json={"resolutionNote": "Tự đóng", "hideTargetContent": False},
        ).status_code
        == 403
    )

    bad_esc = client.post(
        f"/api/moderation/reports/{rep_file_id}/escalate",
        headers=dept_a_headers,
        json={"escalateTo": "DepartmentAdmin", "note": "Chuyển ngang hàng"},
    )
    assert bad_esc.status_code == 403
    assert bad_esc.json()["errorCode"] == "ESCALATE_TARGET_FORBIDDEN"

    # 4. DepartmentAdmin chuyển cấp tiếp lên SchoolAdmin -> khóa chặt DepartmentAdmin đóng hoặc escalate lặp lại
    esc_school = client.post(
        f"/api/moderation/reports/{rep_file_id}/escalate",
        headers=dept_a_headers,
        json={
            "escalateTo": "SchoolAdmin",
            "note": "Đề nghị Admin trường xem xét kỷ luật toàn trường.",
        },
    )
    assert esc_school.status_code == 200
    assert esc_school.json()["data"]["status"] == "Escalated"
    assert esc_school.json()["data"]["escalatedTo"] == "SchoolAdmin"

    # Sau khi chuyển lên SchoolAdmin: ẩn khỏi hàng đợi xử lý của DepartmentAdmin và đẩy lên #1 của SchoolAdmin
    dept_queue_after_esc2 = client.get("/api/moderation/reports", headers=dept_a_headers).json()["data"]["items"]
    assert rep_file_id not in {item["reportId"] for item in dept_queue_after_esc2}

    school_queue_after_esc2 = client.get("/api/moderation/reports", headers=school_headers).json()["data"]["items"]
    assert school_queue_after_esc2[0]["reportId"] == rep_file_id
    assert school_queue_after_esc2[0]["escalatedTo"] == "SchoolAdmin"

    # [P2-1] Khi báo cáo đã chuyển lên SchoolAdmin: cả Moderator lẫn DepartmentAdmin gọi GET /{id} đều bị chặn 403, chỉ SchoolAdmin nhận 200
    for lower_tier_headers in (mod_a_headers, dept_a_headers):
        detail_esc2 = client.get(f"/api/moderation/reports/{rep_file_id}", headers=lower_tier_headers)
        assert detail_esc2.status_code == 403
        assert detail_esc2.json()["errorCode"] == "ESCALATED_TO_SCHOOL_ADMIN_ONLY"
    assert client.get(f"/api/moderation/reports/{rep_file_id}", headers=school_headers).status_code == 200

    dept_reesc = client.post(
        f"/api/moderation/reports/{rep_file_id}/escalate",
        headers=dept_a_headers,
        json={"escalateTo": "SchoolAdmin", "note": "Chuyển cấp lặp lại lên Admin trường"},
    )
    assert dept_reesc.status_code == 409
    assert dept_reesc.json()["errorCode"] == "ALREADY_AT_HIGHEST_ESCALATION"

    for dept_close_action, dept_close_body in (
        ("resolve", {"resolutionNote": "Admin khoa vượt quyền đóng", "hideTargetContent": False}),
        ("reject", {"resolutionNote": "Admin khoa vượt quyền bác bỏ"}),
    ):
        dept_close_res = client.post(
            f"/api/moderation/reports/{rep_file_id}/{dept_close_action}",
            headers=dept_a_headers,
            json=dept_close_body,
        )
        assert dept_close_res.status_code == 403
        assert dept_close_res.json()["errorCode"] == "ESCALATED_TO_SCHOOL_ADMIN_ONLY"

    school_esc = client.post(
        f"/api/moderation/reports/{rep_file_id}/escalate",
        headers=school_headers,
        json={"escalateTo": "SchoolAdmin", "note": "Cannot escalate further"},
    )
    assert school_esc.status_code == 400
    assert school_esc.json()["errorCode"] == "CANNOT_ESCALATE_FROM_SCHOOL_ADMIN"

    resolve_res = client.post(
        f"/api/moderation/reports/{rep_file_id}/resolve",
        headers=school_headers,
        json={
            "resolutionNote": "Xác nhận tài liệu vi phạm, đã gỡ khỏi phòng học.",
            "hideTargetContent": True,
        },
    )
    assert resolve_res.status_code == 200
    assert resolve_res.json()["data"]["status"] == "Resolved"
    assert resolve_res.json()["data"]["escalatedTo"] is None

    with pool.connection() as conn:
        file_deleted = conn.execute(
            "SELECT is_deleted FROM group_files WHERE file_id = %s::uuid",
            (ids["file_id"],),
        ).fetchone()[0]
        dept_notif_cnt = conn.execute(
            "SELECT COUNT(*) FROM notifications WHERE user_id = %s::uuid",
            (seed.dept_admin_a_id,),
        ).fetchone()[0]
        school_notif_cnt = conn.execute(
            "SELECT COUNT(*) FROM notifications WHERE user_id = %s::uuid",
            (seed.school_admin_id,),
        ).fetchone()[0]
        leader_notif_cnt = conn.execute(
            "SELECT COUNT(*) FROM notifications WHERE user_id = %s::uuid",
            (seed.leader_id,),
        ).fetchone()[0]
        action_types = [
            row[0]
            for row in conn.execute(
                "SELECT action_type FROM moderation_actions WHERE report_id = %s::uuid ORDER BY created_at ASC",
                (rep_file_id,),
            ).fetchall()
        ]
    assert file_deleted is True
    assert dept_notif_cnt >= 1
    assert school_notif_cnt >= 1
    assert leader_notif_cnt >= 1
    assert action_types == ["CLAIM", "ESCALATE", "ESCALATE", "RESOLVE"]

    assert (
        client.post(
            f"/api/moderation/reports/{rep_file_id}/reject",
            headers=school_headers,
            json={"resolutionNote": "Đóng lại"},
        ).status_code
        == 409
    )

    # Luồng claim -> reject chuẩn
    assert client.post(f"/api/moderation/reports/{rep_msg_id}/claim", headers=mod_a_headers).status_code == 200
    reject_res = client.post(
        f"/api/moderation/reports/{rep_msg_id}/reject",
        headers=mod_a_headers,
        json={"resolutionNote": "Tin nhắn trao đổi tài liệu hợp lệ, không phải spam."},
    )
    assert reject_res.status_code == 200
    assert reject_res.json()["data"]["status"] == "Rejected"

    my_res = client.get("/api/reports/me", headers=leader_headers, params={"status": "Resolved"})
    assert my_res.status_code == 200
    assert my_res.json()["data"]["items"][0]["reportId"] == rep_file_id

    assert client.post(f"/api/moderation/reports/{rep_null_id}/claim", headers=school_headers).status_code == 200
    assert (
        client.post(
            f"/api/moderation/reports/{rep_null_id}/resolve",
            headers=school_headers,
            json={"resolutionNote": "Đã nhắc nhở nhóm liên khoa.", "hideTargetContent": False},
        ).status_code
        == 200
    )

    # [P2-11] Chuyển cấp lên Khoa chưa có DepartmentAdmin đang Active (Dept C) -> fallback gửi thông báo cho SchoolAdmin
    global_mod_id = str(uuid.uuid4())
    with pool.connection() as conn:
        with conn.transaction():
            conn.execute(
                "INSERT INTO users (user_id, email, password_hash, full_name, status) VALUES (%s::uuid, %s, 'hash', 'Global Mod', 'Active')",
                (global_mod_id, f"gmod_{uuid.uuid4().hex[:8]}@hcmus.edu.vn"),
            )
            conn.execute(
                "INSERT INTO user_role_assignments (user_id, role, department_id) VALUES (%s::uuid, 'Moderator', NULL)",
                (global_mod_id,),
            )
    try:
        before_school_notifs = 0
        with pool.connection() as conn:
            before_school_notifs = conn.execute(
                "SELECT COUNT(*) FROM notifications WHERE user_id = %s::uuid",
                (seed.school_admin_id,),
            ).fetchone()[0]

        rep_dept_c = client.post(
            "/api/reports",
            headers=leader_headers,
            json={"targetType": "Group", "targetId": seed.group_c_pending_id, "reason": "Nhom Khoa C vi pham"},
        ).json()["data"]["reportId"]
        global_mod_headers = _auth_headers(global_mod_id)
        assert client.post(f"/api/moderation/reports/{rep_dept_c}/claim", headers=global_mod_headers).status_code == 200
        assert (
            client.post(
                f"/api/moderation/reports/{rep_dept_c}/escalate",
                headers=global_mod_headers,
                json={"escalateTo": "DepartmentAdmin", "note": "Khoa C chua co Admin khoa, he thong tu bao Admin truong"},
            ).status_code
            == 200
        )
        with pool.connection() as conn:
            after_school_notifs = conn.execute(
                "SELECT COUNT(*) FROM notifications WHERE user_id = %s::uuid",
                (seed.school_admin_id,),
            ).fetchone()[0]
        assert after_school_notifs == before_school_notifs + 1
    finally:
        with pool.connection() as conn:
            with conn.transaction():
                conn.execute("DELETE FROM audit_logs WHERE actor_id = %s::uuid", (global_mod_id,))
                conn.execute("DELETE FROM moderation_actions WHERE actor_id = %s::uuid", (global_mod_id,))
                conn.execute("DELETE FROM user_role_assignments WHERE user_id = %s::uuid", (global_mod_id,))
                conn.execute("DELETE FROM users WHERE user_id = %s::uuid", (global_mod_id,))
    # 5a. Moderator / Admin khoa không được tự xử lý báo cáo do chính mình gửi
    rep_self_submitted = client.post(
        "/api/reports",
        headers=mod_a_headers,
        json={"targetType": "Group", "targetId": seed.group_active_id, "reason": "Mod A tự gửi báo cáo"},
    ).json()["data"]["reportId"]
    self_claim = client.post(f"/api/moderation/reports/{rep_self_submitted}/claim", headers=mod_a_headers)
    assert self_claim.status_code == 403
    assert self_claim.json()["errorCode"] == "CONFLICT_OF_INTEREST"
    # Moderator đồng cấp không liên quan (Mod A2) tiếp nhận và xử lý bình thường
    assert client.post(f"/api/moderation/reports/{rep_self_submitted}/claim", headers=mod_a2_headers).status_code == 200

    # 5b. Moderator bị báo cáo tin nhắn của chính mình -> bị chặn tự claim/reject
    rep_targeting_mod = client.post(
        "/api/reports",
        headers=leader_headers,
        json={"targetType": "Message", "targetId": ids["mod_own_message_id"], "reason": "Mod A gửi tin vi phạm"},
    ).json()["data"]["reportId"]
    accused_claim = client.post(f"/api/moderation/reports/{rep_targeting_mod}/claim", headers=mod_a_headers)
    assert accused_claim.status_code == 403
    assert accused_claim.json()["errorCode"] == "CONFLICT_OF_INTEREST"

    # Admin khoa A (cấp cao hơn, không xung đột lợi ích) tiếp nhận và xử lý hợp lệ + dọn cache RAM Socket.IO
    innocent_msg_id = str(uuid.uuid4())
    socket_service._save_message_to_memory(
        seed.group_active_id,
        {
            "messageId": ids["mod_own_message_id"],
            "roomId": seed.group_active_id,
            "senderId": seed.moderator_id,
            "content": "Tin nhan do Moderator A gui",
        },
    )
    socket_service._save_message_to_memory(
        seed.group_active_id,
        {
            "messageId": innocent_msg_id,
            "roomId": seed.group_active_id,
            "senderId": seed.leader_id,
            "content": "Tin nhan hoc tap binh thuong",
        },
    )
    try:
        assert client.post(f"/api/moderation/reports/{rep_targeting_mod}/claim", headers=dept_a_headers).status_code == 200
        assert (
            client.post(
                f"/api/moderation/reports/{rep_targeting_mod}/resolve",
                headers=dept_a_headers,
                json={"resolutionNote": "Admin khoa xác nhận vi phạm và ẩn tin nhắn.", "hideTargetContent": True},
            ).status_code
            == 200
        )
        cached_ids = {
            item["messageId"]
            for item in socket_service._room_messages.get(seed.group_active_id, [])
        }
        assert ids["mod_own_message_id"] not in cached_ids
        assert innocent_msg_id in cached_ids
    finally:
        socket_service._room_messages.pop(seed.group_active_id, None)


def test_openapi_http_bearer_padlock_and_demo_scoped_moderator() -> None:
    """Swagger /docs hiển thị ổ khóa HTTPBearer cho /api/reports & /api/moderation/reports; seed demo có Moderator CNTT."""
    schema = _build_reports_test_app().openapi()
    schemes = schema.get("components", {}).get("securitySchemes", {})
    assert "HTTPBearer" in schemes
    assert schemes["HTTPBearer"]["scheme"] == "bearer"

    paths = schema.get("paths", {})
    for path, method in (
        ("/api/reports", "post"),
        ("/api/reports/me", "get"),
        ("/api/moderation/reports", "get"),
        ("/api/moderation/reports/{report_id}", "get"),
        ("/api/moderation/reports/{report_id}/claim", "post"),
        ("/api/moderation/reports/{report_id}/escalate", "post"),
        ("/api/moderation/reports/{report_id}/resolve", "post"),
        ("/api/moderation/reports/{report_id}/reject", "post"),
    ):
        endpoint_security = paths[path][method].get("security", [])
        assert {"HTTPBearer": []} in endpoint_security

    demo_by_email = {item["email"]: item for item in DEMO_USERS}
    assert demo_by_email["moderator.demo@hcmus.edu.vn"]["dept_code"] is None
    assert demo_by_email["moderator.cntt.demo@hcmus.edu.vn"]["role"] == "Moderator"
    assert demo_by_email["moderator.cntt.demo@hcmus.edu.vn"]["dept_code"] == "CNTT"
