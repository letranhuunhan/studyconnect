import uuid

from fastapi.testclient import TestClient

from app.main import fastapi_app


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

            # 2. Thiếu X-User-Id -> 401
            unauth_res = client.post("/api/study-groups", json={})
            assert unauth_res.status_code == 401
            print("✓ POST /api/study-groups requires X-User-Id (401) passed")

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
                headers={"X-User-Id": user_id},
                json=base_payload,
            )
            assert no_commit_res.status_code == 400
            assert no_commit_res.json()["errorCode"] == "PURPOSE_COMMITMENT_REQUIRED"
            print("✓ Rejects missing purpose_committed (400) passed")

            # 4. Private thiếu invite_code -> 400
            private_bad = {**base_payload, "purpose_committed": True, "privacy": "Private"}
            priv_res = client.post(
                "/api/study-groups",
                headers={"X-User-Id": user_id},
                json=private_bad,
            )
            assert priv_res.status_code == 400
            print("✓ Rejects Private group without invite_code (400) passed")

            # 5. Tạo phòng hợp lệ -> 201 & Pending Approval
            create_res = client.post(
                "/api/study-groups",
                headers={"X-User-Id": user_id},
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
                headers={"X-User-Id": user_id},
            ).status_code == 200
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
        finally:
            with pool.connection() as conn:
                with conn.transaction():
                    if group_id:
                        conn.execute("DELETE FROM audit_logs WHERE entity_id = %s", (group_id,))
                        conn.execute("DELETE FROM study_groups WHERE group_id = %s", (group_id,))
                    if user_id:
                        conn.execute("DELETE FROM users WHERE user_id = %s", (user_id,))


if __name__ == "__main__":
    test_study_groups_t05()
    print("\nALL TV-05 SPRINT 1 TESTS PASSED!")