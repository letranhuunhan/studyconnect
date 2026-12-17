import uuid
from datetime import datetime, timedelta, timezone

import jwt
from fastapi.testclient import TestClient

from app.config.env import settings
from app.main import fastapi_app


def _make_token(user_id: str, *, expires_in_minutes: int = 5, secret: str | None = None) -> str:
    """Ký JWT giống token mà /api/auth/login phát hành (sub = user_id)."""
    payload = {
        "sub": user_id,
        "exp": int((datetime.now(timezone.utc) + timedelta(minutes=expires_in_minutes)).timestamp()),
    }
    return jwt.encode(
        payload,
        secret or settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )


def test_study_groups_t05() -> None:
    with TestClient(fastapi_app) as client:
        pool = fastapi_app.state.db_pool
        assert pool is not None, "Cần kết nối DB để chạy test T-05"

        # 1. Lấy danh sách khoa
        dept_res = client.get("/api/study-groups/departments")
        assert dept_res.status_code == 200
        departments = dept_res.json()["data"]
        assert len(departments) > 0
        dept_id = departments[0]["departmentId"]
        print("✓ GET /api/study-groups/departments passed")

        # Tạo user test Active trực tiếp và dọn sạch trong finally
        test_email = f"tv05_{uuid.uuid4().hex[:8]}@student.hcmus.edu.vn"
        user_id: str | None = None
        group_id: str | None = None
        extra_group_ids: list[str] = []

        try:
            with pool.connection() as conn:
                with conn.transaction():
                    row = conn.execute(
                        """
                        INSERT INTO users (email, password_hash, full_name, status)
                        VALUES (%s, 'test-hash', 'TV05 Smoke Tester', 'Active')
                        RETURNING user_id
                        """,
                        (test_email,),
                    ).fetchone()
                    user_id = str(row[0])

            auth = {"Authorization": f"Bearer {_make_token(user_id)}"}

            # 2. [NFR-SEC-02] Không có token / token giả / token hết hạn / header X-User-Id cũ -> 401
            unauth_res = client.post("/api/study-groups", json={})
            assert unauth_res.status_code == 401

            forged_res = client.post(
                "/api/study-groups",
                headers={"Authorization": f"Bearer {_make_token(user_id, secret='x' * 40)}"},
                json={},
            )
            assert forged_res.status_code == 401

            expired_res = client.post(
                "/api/study-groups",
                headers={"Authorization": f"Bearer {_make_token(user_id, expires_in_minutes=-5)}"},
                json={},
            )
            assert expired_res.status_code == 401

            legacy_res = client.post(
                "/api/study-groups",
                headers={"X-User-Id": user_id},
                json={},
            )
            assert legacy_res.status_code == 401
            print("✓ POST /api/study-groups requires valid JWT (401) passed")

            base_payload = {
                "name": "Nhom test tu dong T-05",
                "description": "Phong test nghiem thu T-05",
                "subject_name": "Nhap mon Cong nghe Phan mem",
                "group_type": "Đồ án",
                "department_id": dept_id,
                "major": "Kỹ thuật phần mềm",
                "purpose": "Xay dung do an mon hoc StudyConnect",
                "purpose_committed": False,
                "privacy": "Public",
                "max_members": 10,
                "waitlist_limit": 5,
                "require_approval": True,
            }

            # 3. Chưa cam kết mục đích -> 400
            no_commit_res = client.post(
                "/api/study-groups",
                headers=auth,
                json=base_payload,
            )
            assert no_commit_res.status_code == 400
            assert no_commit_res.json()["errorCode"] == "PURPOSE_COMMITMENT_REQUIRED"
            print("✓ Rejects missing purpose_committed (400) passed")

            # 4. Private thiếu invite_code -> 400
            private_bad = {**base_payload, "purpose_committed": True, "privacy": "Private"}
            priv_res = client.post(
                "/api/study-groups",
                headers=auth,
                json=private_bad,
            )
            assert priv_res.status_code == 400
            print("✓ Rejects Private group without invite_code (400) passed")

            # 5. Tạo phòng hợp lệ -> 201 & Pending Approval
            create_res = client.post(
                "/api/study-groups",
                headers=auth,
                json={**base_payload, "purpose_committed": True},
            )
            assert create_res.status_code == 201
            created_data = create_res.json()["data"]
            assert created_data["status"] == "Pending Approval"
            group_id = created_data["groupId"]
            print("✓ POST /api/study-groups creates Pending Approval passed")

            # 6. [AC-04] Phòng Pending Approval ẩn khỏi tìm kiếm, người ngoài không xem được chi tiết
            search_pending = client.get("/api/study-groups", params={"q": "T-05"})
            assert search_pending.status_code == 200
            assert all(item["groupId"] != group_id for item in search_pending.json()["data"]["items"])
            assert client.get(f"/api/study-groups/{group_id}").status_code == 403
            assert client.get(
                f"/api/study-groups/{group_id}",
                headers=auth,
            ).status_code == 200
            # Có gửi token nhưng token sai -> 401 (không âm thầm coi như khách)
            assert client.get(
                f"/api/study-groups/{group_id}",
                headers={"Authorization": f"Bearer {_make_token(user_id, secret='x' * 40)}"},
            ).status_code == 401
            print("✓ Pending Approval hidden from search & outsiders passed")

            # 7. Khi chuyển Active -> tìm kiếm thấy; khi Full -> ẩn tìm kiếm nhưng mở được chi tiết
            with pool.connection() as conn:
                with conn.transaction():
                    conn.execute(
                        "UPDATE study_groups SET status = 'Active' WHERE group_id = %s",
                        (group_id,),
                    )
            search_active = client.get("/api/study-groups", params={"q": "T-05"})
            assert any(item["groupId"] == group_id for item in search_active.json()["data"]["items"])

            with pool.connection() as conn:
                with conn.transaction():
                    conn.execute(
                        "UPDATE study_groups SET status = 'Full' WHERE group_id = %s",
                        (group_id,),
                    )
            search_full = client.get("/api/study-groups", params={"q": "T-05"})
            assert all(item["groupId"] != group_id for item in search_full.json()["data"]["items"])
            assert client.get(f"/api/study-groups/{group_id}").status_code == 200
            print("✓ Active visible / Full hidden in search & accessible by link passed")

            # 8. [P1-3] Chuỗi toàn khoảng trắng bị bỏ qua, không làm sai kết quả lọc
            baseline_total = client.get("/api/study-groups").json()["data"]["pagination"]["total"]
            for params in ({"group_type": "   "}, {"q": "   "}, {"subject_name": "  ", "major": "  "}):
                ws_res = client.get("/api/study-groups", params=params)
                assert ws_res.status_code == 200
                assert ws_res.json()["data"]["pagination"]["total"] == baseline_total
            print("✓ Whitespace-only search params ignored passed")

            # 9. [P1-2] invite_code tiếng Việt vượt 72 byte -> lỗi validate (4xx), không được 500
            long_vn_res = client.post(
                "/api/study-groups",
                headers=auth,
                json={
                    **base_payload,
                    "purpose_committed": True,
                    "privacy": "Private",
                    "invite_code": "ế" * 30,  # 30 ký tự x 3 byte = 90 byte > 72
                },
            )
            assert long_vn_res.status_code in (400, 422)
            print("✓ Rejects invite_code over 72 UTF-8 bytes (no 500) passed")

            # 10. [P1-4] Phòng Public gửi kèm invite_code -> không lưu invite_code_hash
            public_res = client.post(
                "/api/study-groups",
                headers=auth,
                json={
                    **base_payload,
                    "purpose_committed": True,
                    "privacy": "Public",
                    "invite_code": "abcd1234",
                },
            )
            assert public_res.status_code == 201
            public_id = public_res.json()["data"]["groupId"]
            extra_group_ids.append(public_id)
            with pool.connection() as conn:
                stored_hash = conn.execute(
                    "SELECT invite_code_hash FROM study_groups WHERE group_id = %s",
                    (public_id,),
                ).fetchone()[0]
            assert stored_hash is None
            print("✓ Public group does not store invite_code_hash passed")

            # 11. [P1-5, BR-03] Phòng Pending Approval tính vào giới hạn 10 nhóm
            # User đang có 2 phòng (1 Full + 1 Pending) -> tạo thêm 8 phòng, phòng thứ 11 phải bị chặn
            for _ in range(8):
                more_res = client.post(
                    "/api/study-groups",
                    headers=auth,
                    json={**base_payload, "purpose_committed": True},
                )
                assert more_res.status_code == 201
                extra_group_ids.append(more_res.json()["data"]["groupId"])

            over_limit_res = client.post(
                "/api/study-groups",
                headers=auth,
                json={**base_payload, "purpose_committed": True},
            )
            assert over_limit_res.status_code == 409
            assert over_limit_res.json()["errorCode"] == "MAX_GROUPS_REACHED"
            print("✓ Pending Approval counted in 10-group limit (409) passed")
        finally:
            with pool.connection() as conn:
                with conn.transaction():
                    for gid in [g for g in [group_id, *extra_group_ids] if g]:
                        conn.execute("DELETE FROM audit_logs WHERE entity_id = %s", (gid,))
                        conn.execute("DELETE FROM group_memberships WHERE group_id = %s", (gid,))
                        conn.execute("DELETE FROM study_groups WHERE group_id = %s", (gid,))
                    if user_id:
                        conn.execute("DELETE FROM users WHERE user_id = %s", (user_id,))


if __name__ == "__main__":
    test_study_groups_t05()
    print("\nALL TV-05 SPRINT 1 TESTS PASSED!")