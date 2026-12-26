from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager
import json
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
from app.modules.contributions import service as contribution_service
from app.modules.contributions.routes import router as contributions_router
from app.modules.contributions.schemas import RecordSignalInput
from app.modules.reports.routes import moderation_router, reports_router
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


def _build_contributions_test_app() -> FastAPI:
    test_app = FastAPI(title="StudyConnect Contributions & Reviews Test", lifespan=_lifespan)
    register_error_handlers(test_app)
    test_app.include_router(contributions_router, prefix="/api/study-groups")
    test_app.include_router(reports_router, prefix="/api/reports")
    test_app.include_router(moderation_router, prefix="/api/moderation/reports")
    return test_app


def _auth_headers(user_id: str) -> dict[str, str]:
    secret = settings.jwt_secret or settings.jwt_secret_key
    token = make_hs256_jwt({"sub": user_id, "exp": int(time.time()) + 3600}, secret)
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def contrib_env() -> Iterator[tuple[TestClient, SeedData, dict[str, str]]]:
    dept_b_admin_id = str(uuid.uuid4())
    extra_member_1_id = str(uuid.uuid4())
    extra_member_2_id = str(uuid.uuid4())
    extra_users = [dept_b_admin_id, extra_member_1_id, extra_member_2_id]
    with TestClient(_build_contributions_test_app()) as client:
        seed = _insert_seed_data(client)
        pool: ConnectionPool = client.app.state.db_pool
        with pool.connection() as conn:
            with conn.transaction():
                conn.execute(
                    """
                    INSERT INTO users (user_id, email, password_hash, full_name, status)
                    VALUES
                        (%s::uuid, %s, 'hash', 'Dept Admin B', 'Active'),
                        (%s::uuid, %s, 'hash', 'Extra Member 1', 'Active'),
                        (%s::uuid, %s, 'hash', 'Extra Member 2', 'Active')
                    """,
                    (
                        dept_b_admin_id,
                        f"dept_b_only_{uuid.uuid4().hex[:8]}@hcmus.edu.vn",
                        extra_member_1_id,
                        f"ext_m1_{uuid.uuid4().hex[:8]}@student.hcmus.edu.vn",
                        extra_member_2_id,
                        f"ext_m2_{uuid.uuid4().hex[:8]}@student.hcmus.edu.vn",
                    ),
                )
                conn.execute(
                    "INSERT INTO user_role_assignments (user_id, role, department_id) VALUES (%s::uuid, 'DepartmentAdmin', %s::uuid)",
                    (dept_b_admin_id, seed.dept_b_id),
                )
                conn.execute(
                    """
                    INSERT INTO group_memberships (group_id, user_id, group_role, is_active)
                    VALUES
                        (%s::uuid, %s::uuid, 'Member', TRUE),
                        (%s::uuid, %s::uuid, 'Member', TRUE)
                    """,
                    (
                        seed.group_active_id,
                        extra_member_1_id,
                        seed.group_active_id,
                        extra_member_2_id,
                    ),
                )
        extra = {
            "dept_b_admin_id": dept_b_admin_id,
            "extra_member_1_id": extra_member_1_id,
            "extra_member_2_id": extra_member_2_id,
        }
        try:
            yield client, seed, extra
        finally:
            with pool.connection() as conn:
                with conn.transaction():
                    conn.execute(
                        "DELETE FROM audit_logs WHERE entity_type IN ('member_reviews', 'study_groups', 'reports') AND (actor_id = ANY(%s::uuid[]) OR actor_id = ANY(%s::uuid[]))",
                        (seed.all_user_ids, extra_users),
                    )
                    conn.execute(
                        "DELETE FROM reports WHERE reporter_id = ANY(%s::uuid[]) OR reporter_id = ANY(%s::uuid[])",
                        (seed.all_user_ids, extra_users),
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
                        "DELETE FROM availability_slots WHERE group_id = ANY(%s::uuid[])",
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
                        "DELETE FROM group_memberships WHERE user_id = ANY(%s::uuid[])",
                        (extra_users,),
                    )
                    conn.execute(
                        "DELETE FROM user_role_assignments WHERE user_id = ANY(%s::uuid[])",
                        (extra_users,),
                    )
                    conn.execute(
                        "DELETE FROM users WHERE user_id = ANY(%s::uuid[])",
                        (extra_users,),
                    )
            _cleanup_seed_data(client, seed)


def test_pure_50_50_decimal_formula_chat_antispam_and_openapi_security() -> None:
    """[FR-RATE-01,03] Kiểm tra Decimal ROUND_HALF_UP 50/50, lọc tin nhắn ngắn/lặp Socket.IO và ổ khóa Swagger."""
    assert contribution_service.compute_system_score(0, 0, 0) == 0.0
    assert contribution_service.compute_system_score(10, 1, 1) == 2.25
    assert contribution_service.compute_system_score(20, 3, 2) == 5.0
    assert contribution_service.compute_system_score(100, 20, 10) == 5.0

    assert contribution_service.compute_final_score(4.5, 4.2) == 4.35
    assert contribution_service.compute_final_score(2.68, 2.67) == 2.68  # 2.675 -> 2.68 (ROUND_HALF_UP)
    assert contribution_service.compute_final_score(3.15, 3.00) == 3.08  # 3.075 -> 3.08 (ROUND_HALF_UP)

    assert contribution_service.resolve_contribution_label(0.0, False) == "Thành viên mới"
    assert contribution_service.resolve_contribution_label(4.0, True) == "Tích cực"
    assert contribution_service.resolve_contribution_label(2.5, True) == "Đóng góp tốt"
    assert contribution_service.resolve_contribution_label(2.49, True) == "Cần cố gắng"

    assert contribution_service._format_remaining_cooldown(6 * 86400 + 5 * 3600) == "6 ngày 5 giờ"
    assert contribution_service._format_remaining_cooldown(3 * 86400) == "3 ngày"
    assert contribution_service._format_remaining_cooldown(4 * 3600 + 1800) == "4 giờ 30 phút"
    assert contribution_service._format_remaining_cooldown(90) == "2 phút"

    # Chống spam tin nhắn ngắn ("ok"), tin nhắn trùng lặp và bắn dồn dập trên Socket.IO
    room_id = str(uuid.uuid4())
    user_id = str(uuid.uuid4())
    try:
        assert socket_service._should_record_chat_signal(room_id, user_id, "ok") is False
        assert socket_service._should_record_chat_signal(room_id, user_id, "   hi  ") is False
        assert (
            socket_service._should_record_chat_signal(
                room_id,
                user_id,
                "Thảo luận bài tập cây đỏ đen câu 1",
            )
            is True
        )
        # Bắn dồn dập ngay lập tức (< 5s) -> không cộng điểm
        assert (
            socket_service._should_record_chat_signal(
                room_id,
                user_id,
                "Thảo luận tiếp câu số 2",
            )
            is False
        )
        # Kể cả khi hết 5s nhưng copy-paste y nguyên câu trước -> không cộng điểm
        socket_service._last_chat_signal_state[(room_id, user_id)] = (
            time.monotonic() - 10.0,
            "thảo luận bài tập cây đỏ đen câu 1",
        )
        assert (
            socket_service._should_record_chat_signal(
                room_id,
                user_id,
                "  Thảo luận   bài tập cây đỏ đen câu 1 ",
            )
            is False
        )
        assert (
            socket_service._should_record_chat_signal(
                room_id,
                user_id,
                "Giải pháp tối ưu độ phức tạp O(n log n)",
            )
            is True
        )
    finally:
        socket_service._last_chat_signal_state.pop((room_id, user_id), None)

    schema = _build_contributions_test_app().openapi()
    schemes = schema.get("components", {}).get("securitySchemes", {})
    assert "HTTPBearer" in schemes
    paths = schema.get("paths", {})
    for path, method in (
        ("/api/study-groups/{group_id}/contributions/me", "get"),
        ("/api/study-groups/{group_id}/contributions", "get"),
        ("/api/study-groups/{group_id}/reviews", "post"),
        ("/api/study-groups/{group_id}/contributions/signals", "post"),
    ):
        assert {"HTTPBearer": []} in paths[path][method].get("security", [])


def test_system_signals_soft_delete_decrement_50_50_and_strict_anonymity(
    contrib_env: tuple[TestClient, SeedData, dict[str, str]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """[FR-RATE-01..05] [OPEN-05..07] Tín hiệu hệ thống giảm khi xóa mềm, loại bỏ đánh giá của user bị khóa & ẩn danh."""
    client, seed, extra = contrib_env
    pool: ConnectionPool = client.app.state.db_pool
    group_id = seed.group_active_id

    leader_headers = _auth_headers(seed.leader_id)
    vice_headers = _auth_headers(seed.vice_leader_id)
    member_headers = _auth_headers(seed.member_id)
    spammer_headers = _auth_headers(extra["extra_member_1_id"])
    student_headers = _auth_headers(seed.student_id)
    left_headers = _auth_headers(seed.inactive_member_id)
    dept_a_headers = _auth_headers(seed.dept_admin_a_id)
    dept_b_headers = _auth_headers(extra["dept_b_admin_id"])

    # 1. Thành viên mới chưa có hoạt động & đánh giá -> "Thành viên mới"
    empty_me = client.get(f"/api/study-groups/{group_id}/contributions/me", headers=vice_headers)
    assert empty_me.status_code == 200
    assert empty_me.json()["data"]["contributionLabel"] == "Thành viên mới"

    # 2. [OPEN-05] Người ngoài và thành viên đã rời nhóm bị chặn 403; phòng khóa/lưu trữ bị chặn 403
    for blocked_headers in (student_headers, left_headers):
        res = client.get(f"/api/study-groups/{group_id}/contributions/me", headers=blocked_headers)
        assert res.status_code == 403
        assert res.json()["errorCode"] == "NOT_GROUP_MEMBER"

    for closed_group in (seed.group_locked_id, seed.group_archived_id):
        res_closed = client.get(
            f"/api/study-groups/{closed_group}/contributions/me",
            headers=leader_headers,
        )
        assert res_closed.status_code == 403
        assert res_closed.json()["errorCode"] == "GROUP_NOT_ACCESSIBLE"

    # 3. Kiểm tra giảm điểm hệ thống ngay khi tài liệu / tin nhắn bị xóa mềm (is_deleted = TRUE)
    temp_file_id = str(uuid.uuid4())
    with pool.connection() as conn:
        with conn.transaction():
            conn.execute(
                """
                INSERT INTO group_files (file_id, group_id, owner_id, file_name, mime_type, file_size_bytes, storage_key, is_deleted)
                VALUES (%s::uuid, %s::uuid, %s::uuid, 'temp_upload.pdf', 'application/pdf', 1024, 'k/temp', FALSE)
                """,
                (temp_file_id, group_id, seed.member_id),
            )
    member_before_del = client.get(
        f"/api/study-groups/{group_id}/contributions/me",
        headers=member_headers,
    ).json()["data"]
    assert member_before_del["filesUploadedCnt"] == 1
    assert member_before_del["systemScore"] == 0.5
    assert member_before_del["finalScore"] == 0.25

    # [P2-6] GET /contributions/me là thao tác chỉ đọc, KHÔNG tự ý UPSERT dòng mới vào contribution_metrics
    with pool.connection() as conn:
        metric_rows_after_get = conn.execute(
            "SELECT COUNT(*) FROM contribution_metrics WHERE group_id = %s::uuid AND user_id = %s::uuid",
            (group_id, seed.member_id),
        ).fetchone()[0]
    assert metric_rows_after_get == 0

    # [P2-3] Nếu bật cờ review_unreviewed_uses_system_score=True, khi chưa có ai chấm thì finalScore = systemScore
    monkeypatch.setattr(settings, "review_unreviewed_uses_system_score", True)
    unreviewed_full = client.get(
        f"/api/study-groups/{group_id}/contributions/me",
        headers=member_headers,
    ).json()["data"]
    assert unreviewed_full["finalScore"] == 0.5
    monkeypatch.setattr(settings, "review_unreviewed_uses_system_score", False)

    with pool.connection() as conn:
        with conn.transaction():
            conn.execute(
                "UPDATE group_files SET is_deleted = TRUE, deleted_at = NOW() WHERE file_id = %s::uuid",
                (temp_file_id,),
            )
    member_after_del = client.get(
        f"/api/study-groups/{group_id}/contributions/me",
        headers=member_headers,
    ).json()["data"]
    assert member_after_del["filesUploadedCnt"] == 0
    assert member_after_del["systemScore"] == 0.0

    # 4. Sinh viên thường không được tự gọi endpoint ghi nhận tín hiệu thủ công; Admin khác khoa bị chặn 403
    assert (
        client.post(
            f"/api/study-groups/{group_id}/contributions/signals",
            headers=vice_headers,
            json={"userId": seed.vice_leader_id, "signalType": "valid_message", "delta": 20},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/study-groups/{group_id}/contributions/signals",
            headers=dept_b_headers,
            json={"userId": seed.vice_leader_id, "signalType": "valid_message", "delta": 5},
        ).status_code
        == 403
    )

    # 5. Ghi nhận tín hiệu từ DB thật: bỏ qua tin đã xóa, tin ngắn "ok" (<5 ký tự) và tin copy-paste trùng liên tiếp
    with pool.connection() as conn:
        with conn.transaction():
            for i in range(4):
                conn.execute(
                    "INSERT INTO group_messages (group_id, sender_id, content, is_deleted) VALUES (%s::uuid, %s::uuid, %s, FALSE)",
                    (group_id, seed.vice_leader_id, f"Thao luan bai tap cau {i + 1}"),
                )
            # Tin nhắn copy-paste trùng hệt câu thứ 4 -> bị bỏ qua!
            conn.execute(
                "INSERT INTO group_messages (group_id, sender_id, content, is_deleted) VALUES (%s::uuid, %s::uuid, 'Thao luan bai tap cau 4', FALSE)",
                (group_id, seed.vice_leader_id),
            )
            conn.execute(
                "INSERT INTO group_messages (group_id, sender_id, content, is_deleted) VALUES (%s::uuid, %s::uuid, 'Tin da thu hoi', TRUE)",
                (group_id, seed.vice_leader_id),
            )
            conn.execute(
                "INSERT INTO group_messages (group_id, sender_id, content, is_deleted) VALUES (%s::uuid, %s::uuid, 'ok', FALSE)",
                (group_id, seed.vice_leader_id),
            )
            conn.execute(
                "INSERT INTO group_files (group_id, owner_id, file_name, mime_type, file_size_bytes, storage_key, is_deleted) VALUES (%s::uuid, %s::uuid, 'slide.pdf', 'application/pdf', 1024, 'k/1', FALSE)",
                (group_id, seed.vice_leader_id),
            )
            conn.execute(
                "INSERT INTO availability_slots (group_id, user_id, day_of_week, start_time, end_time) VALUES (%s::uuid, %s::uuid, 2, '19:00', '21:00')",
                (group_id, seed.vice_leader_id),
            )

    check_db_only = client.get(
        f"/api/study-groups/{group_id}/contributions/me",
        headers=vice_headers,
    ).json()["data"]
    assert check_db_only["validMessagesCnt"] == 4
    assert check_db_only["filesUploadedCnt"] == 1
    assert check_db_only["scheduleUpdatesCnt"] == 1

    # Đẩy đủ 20 msg + 3 file + 2 sched => systemScore = 5.00
    assert (
        client.post(
            f"/api/study-groups/{group_id}/contributions/signals",
            headers=dept_a_headers,
            json={"userId": seed.vice_leader_id, "signalType": "valid_message", "delta": 16},
        ).status_code
        == 200
    )
    contribution_service.record_system_signal(
        pool,
        RecordSignalInput(group_id=group_id, user_id=seed.vice_leader_id, signal_type="file_uploaded", delta=2),
    )
    contribution_service.record_system_signal(
        pool,
        RecordSignalInput(group_id=group_id, user_id=seed.vice_leader_id, signal_type="schedule_updated", delta=1),
    )

    # 6. Chấm điểm ẩn danh: Leader (5 sao), Member (3 sao), và Spammer (1 sao)
    assert (
        client.post(
            f"/api/study-groups/{group_id}/reviews",
            headers=leader_headers,
            json={
                "revieweeId": seed.vice_leader_id,
                "score": 5,
                "criteriaDetail": {"participation": 5, "sharing": 5, "punctuality": 5},
                "comment": "Chuẩn bị đề cương ôn tập rất kỹ.",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/study-groups/{group_id}/reviews",
            headers=member_headers,
            json={
                "revieweeId": seed.vice_leader_id,
                "score": 3,
                "criteriaDetail": {"participation": 3, "sharing": 3, "punctuality": 3},
                "comment": "Cần phản hồi tin nhắn sớm hơn.",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/study-groups/{group_id}/reviews",
            headers=spammer_headers,
            json={
                "revieweeId": seed.vice_leader_id,
                "score": 1,
                "criteriaDetail": {"participation": 1, "sharing": 1, "punctuality": 1},
                "comment": "Spam 1 sao ác ý",
            },
        ).status_code
        == 201
    )

    # Khi tài khoản Spammer bị Admin khóa (Disabled) -> đánh giá 1 sao của Spammer tự động bị loại khỏi peerScore!
    with pool.connection() as conn:
        with conn.transaction():
            conn.execute(
                "UPDATE users SET status = 'Disabled'::account_status WHERE user_id = %s::uuid",
                (extra["extra_member_1_id"],),
            )

    me_after = client.get(f"/api/study-groups/{group_id}/contributions/me", headers=vice_headers)
    assert me_after.status_code == 200
    data = me_after.json()["data"]
    assert data["validMessagesCnt"] == 20
    assert data["filesUploadedCnt"] == 3
    assert data["scheduleUpdatesCnt"] == 2
    assert data["systemScore"] == 5.0
    assert data["peerScore"] == 4.0  # Chỉ tính (5 + 3) / 2 = 4.00 từ 2 thành viên Active!
    assert data["finalScore"] == 4.5
    assert data["contributionLabel"] == "Tích cực"
    assert data["reviewCount"] == 2
    assert len(data["anonymousFeedbacks"]) == 2

    # [OPEN-07] Kiểm tra khóa ẩn danh tuyệt đối
    raw_json = json.dumps(me_after.json(), ensure_ascii=False)
    assert "reviewerId" not in raw_json
    assert "reviewer_id" not in raw_json
    assert "reviewerName" not in raw_json
    assert seed.leader_id not in raw_json
    assert seed.member_id not in raw_json


def test_group_overview_rbac_criteria_consistency_burst_ratelimit_and_retaliation(
    contrib_env: tuple[TestClient, SeedData, dict[str, str]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """[FR-RATE-04..06] [OPEN-07] RBAC tổng quan, chặn tiêu chí rác/lệch điểm, rate-limit rải spam & gắn cờ trả đũa."""
    client, seed, extra = contrib_env
    pool: ConnectionPool = client.app.state.db_pool
    group_id = seed.group_active_id

    leader_headers = _auth_headers(seed.leader_id)
    vice_headers = _auth_headers(seed.vice_leader_id)
    member_headers = _auth_headers(seed.member_id)
    bomber_headers = _auth_headers(extra["extra_member_2_id"])
    student_headers = _auth_headers(seed.student_id)
    left_headers = _auth_headers(seed.inactive_member_id)
    dept_a_headers = _auth_headers(seed.dept_admin_a_id)
    dept_b_headers = _auth_headers(extra["dept_b_admin_id"])
    school_headers = _auth_headers(seed.school_admin_id)

    # 1. [OPEN-07] Quyền xem bảng tổng quan cả nhóm
    for low_role_headers in (member_headers, vice_headers):
        res = client.get(f"/api/study-groups/{group_id}/contributions", headers=low_role_headers)
        assert res.status_code == 403
        assert res.json()["errorCode"] == "GROUP_ROLE_FORBIDDEN"

    for outsider_headers in (student_headers, left_headers):
        res = client.get(f"/api/study-groups/{group_id}/contributions", headers=outsider_headers)
        assert res.status_code == 403
        assert res.json()["errorCode"] == "NOT_GROUP_MEMBER"

    res_wrong_dept = client.get(f"/api/study-groups/{group_id}/contributions", headers=dept_b_headers)
    assert res_wrong_dept.status_code == 403
    assert res_wrong_dept.json()["errorCode"] == "DEPARTMENT_SCOPE_FORBIDDEN"

    for allowed_headers in (leader_headers, dept_a_headers, school_headers):
        res_ok = client.get(f"/api/study-groups/{group_id}/contributions", headers=allowed_headers)
        assert res_ok.status_code == 200
        assert res_ok.json()["data"]["total"] == 5

    # 2. Chặn tiêu chí rác (ngoài 3 tiêu chí chuẩn) và chặn điểm score mâu thuẫn với criteriaDetail
    junk_key_res = client.post(
        f"/api/study-groups/{group_id}/reviews",
        headers=leader_headers,
        json={
            "revieweeId": seed.member_id,
            "score": 5,
            "criteriaDetail": {"arbitrary_key": 5, "participation": 5},
        },
    )
    assert junk_key_res.status_code == 400
    assert junk_key_res.json()["errorCode"] == "INVALID_REQUEST"

    inconsistent_res = client.post(
        f"/api/study-groups/{group_id}/reviews",
        headers=leader_headers,
        json={
            "revieweeId": seed.member_id,
            "score": 1,
            "criteriaDetail": {"participation": 5, "sharing": 5, "punctuality": 5},
        },
    )
    assert inconsistent_res.status_code == 400
    assert inconsistent_res.json()["errorCode"] == "INCONSISTENT_REVIEW_SCORE"

    # 3. Chặn tự chấm, chặn người ngoài / đã rời nhóm, chặn chấm người không thuộc nhóm
    self_rev = client.post(
        f"/api/study-groups/{group_id}/reviews",
        headers=leader_headers,
        json={"revieweeId": seed.leader_id, "score": 5},
    )
    assert self_rev.status_code == 400
    assert self_rev.json()["errorCode"] == "SELF_REVIEW_FORBIDDEN"

    for bad_reviewer in (student_headers, left_headers):
        res = client.post(
            f"/api/study-groups/{group_id}/reviews",
            headers=bad_reviewer,
            json={"revieweeId": seed.leader_id, "score": 4},
        )
        assert res.status_code == 403
        assert res.json()["errorCode"] == "NOT_GROUP_MEMBER"

    for missing_reviewee in (seed.student_id, seed.inactive_member_id):
        res = client.post(
            f"/api/study-groups/{group_id}/reviews",
            headers=leader_headers,
            json={"revieweeId": missing_reviewee, "score": 4},
        )
        assert res.status_code == 404
        assert res.json()["errorCode"] == "REVIEWEE_NOT_IN_GROUP"

    # 4. Chặn spam rải đánh giá hàng loạt theo người chấm (429 REVIEW_RATE_LIMIT_EXCEEDED)
    monkeypatch.setattr(settings, "review_max_per_minute", 2)
    assert (
        client.post(
            f"/api/study-groups/{group_id}/reviews",
            headers=bomber_headers,
            json={"revieweeId": seed.leader_id, "score": 1},
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/study-groups/{group_id}/reviews",
            headers=bomber_headers,
            json={"revieweeId": seed.vice_leader_id, "score": 1},
        ).status_code
        == 201
    )
    burst_blocked = client.post(
        f"/api/study-groups/{group_id}/reviews",
        headers=bomber_headers,
        json={"revieweeId": seed.member_id, "score": 1},
    )
    assert burst_blocked.status_code == 429
    assert burst_blocked.json()["errorCode"] == "REVIEW_RATE_LIMIT_EXCEEDED"
    monkeypatch.setattr(settings, "review_max_per_minute", 5)

    # 5. Chặn cooldown 7 ngày trên cùng 1 người và cho phép cập nhật lại sau 8 ngày
    first_rev = client.post(
        f"/api/study-groups/{group_id}/reviews",
        headers=leader_headers,
        json={"revieweeId": seed.member_id, "score": 2, "comment": "Ít tham gia tuần đầu."},
    )
    assert first_rev.status_code == 201
    review_id = first_rev.json()["data"]["reviewId"]

    dup_within_7d = client.post(
        f"/api/study-groups/{group_id}/reviews",
        headers=leader_headers,
        json={"revieweeId": seed.member_id, "score": 1, "comment": "Spam sửa điểm ngay lập tức"},
    )
    assert dup_within_7d.status_code == 429
    assert dup_within_7d.json()["errorCode"] == "REVIEW_COOLDOWN_ACTIVE"
    assert "Còn khoảng" in dup_within_7d.json()["message"]
    assert "ngày" in dup_within_7d.json()["message"]

    with pool.connection() as conn:
        with conn.transaction():
            conn.execute(
                "UPDATE member_reviews SET created_at = NOW() - INTERVAL '8 days' WHERE review_id = %s::uuid",
                (review_id,),
            )

    update_after_7d = client.post(
        f"/api/study-groups/{group_id}/reviews",
        headers=leader_headers,
        json={"revieweeId": seed.member_id, "score": 4, "comment": "Tuần 2 đã cải thiện rõ rệt."},
    )
    assert update_after_7d.status_code == 201
    assert update_after_7d.json()["data"]["updatedExisting"] is True
    assert update_after_7d.json()["data"]["revieweeContribution"]["peerScore"] == 4.0

    # 6. Kiểm tra điều kiện thời gian tham gia nhóm tối thiểu (khi bật cấu hình > 0 giờ)
    monkeypatch.setattr(settings, "review_min_membership_hours", 24)
    too_soon = client.post(
        f"/api/study-groups/{group_id}/reviews",
        headers=member_headers,
        json={"revieweeId": seed.leader_id, "score": 4},
    )
    assert too_soon.status_code == 403
    assert too_soon.json()["errorCode"] == "REVIEW_MIN_MEMBERSHIP_NOT_MET"
    monkeypatch.setattr(settings, "review_min_membership_hours", 0)

    # 7. Phát hiện dấu hiệu đánh giá trả đũa đối xứng trong 24h và ghi cờ vào AuditLog (FR-RATE-04, FR-RATE-06)
    rev_a = client.post(
        f"/api/study-groups/{group_id}/reviews",
        headers=member_headers,
        json={"revieweeId": seed.vice_leader_id, "score": 1, "comment": "Chấm 1 sao"},
    )
    assert rev_a.status_code == 201

    rev_b = client.post(
        f"/api/study-groups/{group_id}/reviews",
        headers=vice_headers,
        json={"revieweeId": seed.member_id, "score": 1, "comment": "Chấm trả đũa 1 sao"},
    )
    assert rev_b.status_code == 201
    retaliation_review_id = rev_b.json()["data"]["reviewId"]

    with pool.connection() as conn:
        audit_meta = conn.execute(
            """
            SELECT metadata
            FROM audit_logs
            WHERE action = 'SUBMIT_MEMBER_REVIEW'
              AND entity_id = %s::uuid
            ORDER BY created_at DESC
            LIMIT 1
            """,
            (retaliation_review_id,),
        ).fetchone()[0]
    assert audit_meta["retaliationRisk"] is True
    assert "MUTUAL_LOW_SCORE_24H" in audit_meta["anomalyFlags"]

    # 8. Khi đánh giá 1 sao trả đũa bị khiếu nại (POST /api/reports):
    # - Kẻ chấm không thể sửa thành 5 sao để phi tang bằng chứng (409 REVIEW_UNDER_MODERATION), kể cả sau 8 ngày!
    # - Khi Moderator kết luận Resolved kèm hideTargetContent=True -> gỡ đánh giá 1 sao, giữ snapshot trong AuditLog và phục hồi ngay điểm 50/50 cho nạn nhân!
    before_appeal_me = client.get(
        f"/api/study-groups/{group_id}/contributions/me",
        headers=member_headers,
    ).json()["data"]
    assert before_appeal_me["peerScore"] == 2.5  # (4 từ Leader + 1 trả đũa từ ViceLeader) / 2 = 2.50

    appeal_rep = client.post(
        "/api/reports",
        headers=member_headers,
        json={
            "targetType": "Review",
            "targetId": retaliation_review_id,
            "reason": "Đánh giá đóng góp bất thường / Trả đũa",
            "description": "Chấm 1 sao trả đũa ngay sau khi được góp ý.",
        },
    )
    assert appeal_rep.status_code == 201
    appeal_report_id = appeal_rep.json()["data"]["reportId"]

    with pool.connection() as conn:
        with conn.transaction():
            conn.execute(
                "UPDATE member_reviews SET created_at = NOW() - INTERVAL '8 days' WHERE review_id = %s::uuid",
                (retaliation_review_id,),
            )

    tamper_attempt = client.post(
        f"/api/study-groups/{group_id}/reviews",
        headers=vice_headers,
        json={
            "revieweeId": seed.member_id,
            "score": 5,
            "comment": "Cố tình sửa thành 5 sao để xóa dấu vết khi đang bị kiện",
        },
    )
    assert tamper_attempt.status_code == 409
    assert tamper_attempt.json()["errorCode"] == "REVIEW_UNDER_MODERATION"

    mod_headers = _auth_headers(seed.moderator_id)
    assert client.post(f"/api/moderation/reports/{appeal_report_id}/claim", headers=mod_headers).status_code == 200
    resolve_appeal = client.post(
        f"/api/moderation/reports/{appeal_report_id}/resolve",
        headers=mod_headers,
        json={
            "resolutionNote": "Xác nhận đánh giá 1 sao có dấu hiệu trả đũa, đã gỡ khỏi điểm đóng góp.",
            "hideTargetContent": True,
        },
    )
    assert resolve_appeal.status_code == 200

    restored_me = client.get(
        f"/api/study-groups/{group_id}/contributions/me",
        headers=member_headers,
    ).json()["data"]
    assert restored_me["peerScore"] == 4.0  # Phục hồi về đúng 4.00 từ đánh giá hợp lệ của Leader!
    assert restored_me["reviewCount"] == 1

    # [P2-4] Khi cấu hình ngưỡng tối thiểu hiển thị nhận xét = 3 cho nhóm nhỏ, ẩn nhận xét nhưng vẫn tính đủ điểm
    monkeypatch.setattr(settings, "review_min_count_to_show_feedback", 3)
    hidden_fb_me = client.get(
        f"/api/study-groups/{group_id}/contributions/me",
        headers=member_headers,
    ).json()["data"]
    assert hidden_fb_me["peerScore"] == 4.0
    assert hidden_fb_me["anonymousFeedbacks"] == []
    assert hidden_fb_me["feedbackHiddenForAnonymity"] is True
    monkeypatch.setattr(settings, "review_min_count_to_show_feedback", 1)

    # [P2-2] Kẻ vừa bị Kiểm duyệt gỡ đánh giá trả đũa KHÔNG thể gửi lại ngay đánh giá 1 sao mới cho nạn nhân!
    re_attack = client.post(
        f"/api/study-groups/{group_id}/reviews",
        headers=vice_headers,
        json={
            "revieweeId": seed.member_id,
            "score": 1,
            "comment": "Bị gỡ xong cố tình gửi lại 1 sao ngay lập tức",
        },
    )
    assert re_attack.status_code == 403
    assert re_attack.json()["errorCode"] == "REVIEW_BLOCKED_AFTER_MODERATION"
    assert "chờ thêm khoảng" in re_attack.json()["message"]

    # Bằng chứng gốc 1 sao vẫn được lưu giữ nguyên vẹn khi tra cứu lại chi tiết báo cáo đã đóng
    resolved_detail = client.get(
        f"/api/moderation/reports/{appeal_report_id}",
        headers=mod_headers,
    )
    assert resolved_detail.status_code == 200
    preserved_snapshot = resolved_detail.json()["data"]["evidenceSnapshot"]
    assert preserved_snapshot["score"] == 1
    assert preserved_snapshot["isRemovedByModeration"] is True
