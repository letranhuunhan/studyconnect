import base64
from collections.abc import AsyncIterator, Iterator
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import time
from typing import Any
import uuid

from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg import Connection
import pytest

from app.config.db import check_database_connection, create_pool
from app.config.env import settings
from app.middlewares.error_handler import register_error_handlers


def _build_schedule_test_app() -> FastAPI:
    from contextlib import asynccontextmanager

    from app.modules.contributions.routes import router as contributions_router
    from app.modules.schedule.controller import router as schedule_router

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        pool = create_pool()
        check_database_connection(pool)
        app.state.db_pool = pool
        try:
            yield
        finally:
            pool.close()

    app = FastAPI(title="StudyConnect T-29 Test", lifespan=lifespan)
    register_error_handlers(app)
    app.include_router(contributions_router, prefix="/api/study-groups")
    app.include_router(schedule_router, prefix="/api/study-groups")
    return app


@dataclass(frozen=True)
class ScheduleSeed:
    dept_id: str
    leader_id: str
    vice_leader_id: str
    member_id: str
    outsider_id: str
    left_member_id: str
    group_active_id: str
    group_full_id: str
    group_solo_id: str
    group_locked_id: str
    group_other_id: str
    old_activity_at: datetime

    @property
    def all_user_ids(self) -> list[str]:
        return [
            self.leader_id,
            self.vice_leader_id,
            self.member_id,
            self.outsider_id,
            self.left_member_id,
        ]

    @property
    def all_group_ids(self) -> list[str]:
        return [
            self.group_active_id,
            self.group_full_id,
            self.group_solo_id,
            self.group_locked_id,
            self.group_other_id,
        ]


def _make_seed() -> ScheduleSeed:
    old_dt = datetime.now(timezone.utc) - timedelta(days=15)
    return ScheduleSeed(
        dept_id=str(uuid.uuid4()),
        leader_id=str(uuid.uuid4()),
        vice_leader_id=str(uuid.uuid4()),
        member_id=str(uuid.uuid4()),
        outsider_id=str(uuid.uuid4()),
        left_member_id=str(uuid.uuid4()),
        group_active_id=str(uuid.uuid4()),
        group_full_id=str(uuid.uuid4()),
        group_solo_id=str(uuid.uuid4()),
        group_locked_id=str(uuid.uuid4()),
        group_other_id=str(uuid.uuid4()),
        old_activity_at=old_dt,
    )


def _insert_seed(conn: Connection[Any], seed: ScheduleSeed) -> None:
    tag = uuid.uuid4().hex[:8]
    with conn.cursor() as cur:
        cur.execute(
            "INSERT INTO departments (department_id, code, name) VALUES (%s, %s, %s)",
            (seed.dept_id, f"T29_{tag}", f"Khoa Test T29 {tag}"),
        )
        cur.executemany(
            """
            INSERT INTO users (user_id, email, password_hash, full_name, status)
            VALUES (%s, %s, %s, %s, 'Active')
            """,
            [
                (seed.leader_id, f"t29_leader_{tag}@student.hcmus.edu.vn", "hash", "An Trưởng Nhóm"),
                (seed.vice_leader_id, f"t29_vice_{tag}@student.hcmus.edu.vn", "hash", "Bình Phó Nhóm"),
                (seed.member_id, f"t29_mem_{tag}@student.hcmus.edu.vn", "hash", "Chi Thành Viên"),
                (seed.outsider_id, f"t29_out_{tag}@student.hcmus.edu.vn", "hash", "Dũng Người Ngoài"),
                (seed.left_member_id, f"t29_left_{tag}@student.hcmus.edu.vn", "hash", "Em Đã Rời"),
            ],
        )
        cur.executemany(
            """
            INSERT INTO study_groups (
                group_id, name, subject_name, group_type, department_id,
                purpose, purpose_committed, privacy, max_members, status,
                created_by, last_activity_at, inactivity_warned_at
            ) VALUES (%s, %s, 'CTDL', 'On thi', %s, 'On tap', TRUE, 'Public', 10, %s, %s, %s, %s)
            """,
            [
                (seed.group_active_id, f"Active {tag}", seed.dept_id, "Active", seed.leader_id, seed.old_activity_at, seed.old_activity_at),
                (seed.group_full_id, f"Full {tag}", seed.dept_id, "Full", seed.leader_id, seed.old_activity_at, None),
                (seed.group_solo_id, f"Solo {tag}", seed.dept_id, "Active", seed.leader_id, seed.old_activity_at, None),
                (seed.group_locked_id, f"Locked {tag}", seed.dept_id, "Locked", seed.leader_id, seed.old_activity_at, None),
                (seed.group_other_id, f"Other {tag}", seed.dept_id, "Active", seed.outsider_id, seed.old_activity_at, None),
            ],
        )
        cur.executemany(
            """
            INSERT INTO group_memberships (group_id, user_id, group_role, is_active)
            VALUES (%s, %s, %s, %s)
            """,
            [
                (seed.group_active_id, seed.leader_id, "Leader", True),
                (seed.group_active_id, seed.vice_leader_id, "ViceLeader", True),
                (seed.group_active_id, seed.member_id, "Member", True),
                (seed.group_active_id, seed.left_member_id, "Member", False),
                (seed.group_full_id, seed.leader_id, "Leader", True),
                (seed.group_solo_id, seed.leader_id, "Leader", True),
                (seed.group_locked_id, seed.leader_id, "Leader", True),
                (seed.group_other_id, seed.outsider_id, "Leader", True),
            ],
        )


def _cleanup_seed(conn: Connection[Any], seed: ScheduleSeed) -> None:
    conn.execute("DELETE FROM simulated_meetings WHERE group_id = ANY(%s::uuid[])", (seed.all_group_ids,))
    conn.execute("DELETE FROM availability_slots WHERE group_id = ANY(%s::uuid[])", (seed.all_group_ids,))
    conn.execute("DELETE FROM contribution_metrics WHERE group_id = ANY(%s::uuid[])", (seed.all_group_ids,))
    conn.execute("DELETE FROM group_memberships WHERE group_id = ANY(%s::uuid[])", (seed.all_group_ids,))
    conn.execute("DELETE FROM study_groups WHERE group_id = ANY(%s::uuid[])", (seed.all_group_ids,))
    conn.execute("DELETE FROM users WHERE user_id = ANY(%s::uuid[])", (seed.all_user_ids,))
    conn.execute("DELETE FROM departments WHERE department_id = %s::uuid", (seed.dept_id,))


@pytest.fixture
def schedule_env() -> Iterator[tuple[TestClient, ScheduleSeed]]:
    with TestClient(_build_schedule_test_app()) as client:
        seed = _make_seed()
        pool = client.app.state.db_pool
        with pool.connection() as conn:
            with conn.transaction():
                _insert_seed(conn, seed)
        try:
            yield client, seed
        finally:
            with pool.connection() as conn:
                with conn.transaction():
                    _cleanup_seed(conn, seed)


def _b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _make_bearer_token(user_id: str) -> str:
    secret = (
        settings.jwt_secret
        if settings.jwt_secret is not None
        else settings.jwt_secret_key
    ).strip()
    now = int(time.time())
    header = _b64url(json.dumps({"alg": "HS256", "typ": "JWT"}).encode("utf-8"))
    payload = _b64url(
        json.dumps({"sub": user_id, "iat": now, "exp": now + 3600}).encode("utf-8")
    )
    sig = _b64url(
        hmac.new(secret.encode("utf-8"), f"{header}.{payload}".encode("ascii"), hashlib.sha256).digest()
    )
    return f"{header}.{payload}.{sig}"


def _headers(user_id: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {_make_bearer_token(user_id)}"}


def _fetch_group_activity(client: TestClient, group_id: str) -> tuple[datetime, datetime | None]:
    pool = client.app.state.db_pool
    with pool.connection() as conn:
        row = conn.execute(
            "SELECT last_activity_at, inactivity_warned_at FROM study_groups WHERE group_id = %s::uuid",
            (group_id,),
        ).fetchone()
    assert row is not None
    return row[0], row[1]


def _fetch_schedule_metric(client: TestClient, group_id: str, user_id: str) -> int:
    pool = client.app.state.db_pool
    with pool.connection() as conn:
        row = conn.execute(
            """
            SELECT schedule_updates_cnt
            FROM contribution_metrics
            WHERE group_id = %s::uuid AND user_id = %s::uuid
            """,
            (group_id, user_id),
        ).fetchone()
    return int(row[0]) if row else 0


def test_availability_auth_and_access_guards(
    schedule_env: tuple[TestClient, ScheduleSeed],
) -> None:
    client, seed = schedule_env

    # Chưa xác thực -> 401
    res = client.get(f"/api/study-groups/{seed.group_active_id}/availability")
    assert res.status_code == 401

    # Người ngoài -> 403 NOT_GROUP_MEMBER
    res = client.get(
        f"/api/study-groups/{seed.group_active_id}/availability",
        headers=_headers(seed.outsider_id),
    )
    assert res.status_code == 403
    assert res.json()["errorCode"] == "NOT_GROUP_MEMBER"

    # Thành viên đã rời -> 403 NOT_GROUP_MEMBER (OPEN-05)
    res = client.put(
        f"/api/study-groups/{seed.group_active_id}/availability/me",
        headers=_headers(seed.left_member_id),
        json={"slots": [{"dayOfWeek": 1, "startTime": "19:00", "endTime": "21:00"}]},
    )
    assert res.status_code == 403
    assert res.json()["errorCode"] == "NOT_GROUP_MEMBER"

    # Phòng Locked -> 403 GROUP_NOT_ACCESSIBLE
    res = client.get(
        f"/api/study-groups/{seed.group_locked_id}/availability",
        headers=_headers(seed.leader_id),
    )
    assert res.status_code == 403
    assert res.json()["errorCode"] == "GROUP_NOT_ACCESSIBLE"

    # Phòng Full vẫn truy cập được
    res = client.get(
        f"/api/study-groups/{seed.group_full_id}/availability",
        headers=_headers(seed.leader_id),
    )
    assert res.status_code == 200
    assert res.json()["success"] is True


@pytest.mark.parametrize(
    "bad_slot",
    [
        {"dayOfWeek": -1, "startTime": "19:00", "endTime": "21:00"},
        {"dayOfWeek": 7, "startTime": "19:00", "endTime": "21:00"},
        {"dayOfWeek": 1, "startTime": "19:00", "endTime": "24:00"},
        {"dayOfWeek": 1, "startTime": "19:00:30", "endTime": "20:00"},
        {"dayOfWeek": 1, "startTime": "20:00", "endTime": "20:00"},
        {"dayOfWeek": 1, "startTime": "21:00", "endTime": "19:00"},
        {"dayOfWeek": 1, "startTime": "23:59", "endTime": "23:59"},
        {"dayOfWeek": True, "startTime": "19:00", "endTime": "20:00"},
        {"dayOfWeek": False, "startTime": "19:00", "endTime": "20:00"},
        {"dayOfWeek": "2", "startTime": "19:00", "endTime": "20:00"},
        {"dayOfWeek": 2.0, "startTime": "19:00", "endTime": "20:00"},
    ],
)
def test_availability_rejects_invalid_slots(
    schedule_env: tuple[TestClient, ScheduleSeed],
    bad_slot: dict[str, object],
) -> None:
    client, seed = schedule_env
    res = client.put(
        f"/api/study-groups/{seed.group_active_id}/availability/me",
        headers=_headers(seed.member_id),
        json={"slots": [bad_slot]},
    )
    assert res.status_code == 400
    assert res.json()["success"] is False


def test_availability_rejects_too_many_slots(
    schedule_env: tuple[TestClient, ScheduleSeed],
) -> None:
    client, seed = schedule_env
    too_many = [{"dayOfWeek": 1, "startTime": "08:00", "endTime": "09:00"} for _ in range(337)]
    res = client.put(
        f"/api/study-groups/{seed.group_active_id}/availability/me",
        headers=_headers(seed.member_id),
        json={"slots": too_many},
    )
    assert res.status_code == 400


def test_availability_merge_open11_and_no_double_count(
    schedule_env: tuple[TestClient, ScheduleSeed],
) -> None:
    client, seed = schedule_env
    gid = seed.group_active_id
    uid = seed.member_id

    # Lần 1: gộp các đoạn giao & liền kề, chấp nhận alias snake_case + phút lẻ + 23:59
    res1 = client.put(
        f"/api/study-groups/{gid}/availability/me",
        headers=_headers(uid),
        json={
            "slots": [
                {"day_of_week": 2, "start_time": "19:00", "end_time": "20:00"},
                {"dayOfWeek": 2, "startTime": "20:00", "endTime": "21:00"},
                {"dayOfWeek": 2, "startTime": "19:30", "endTime": "20:30"},
                {"dayOfWeek": 0, "startTime": "22:30", "endTime": "23:59"},
            ]
        },
    )
    assert res1.status_code == 200
    body1 = res1.json()
    assert body1["success"] is True
    data1 = body1["data"]
    assert data1["hasChanged"] is True
    assert data1["activityRecorded"] is True
    assert len(data1["mySlots"]) == 2
    assert [(s["dayOfWeek"], s["startTime"], s["endTime"]) for s in data1["mySlots"]] == [
        (2, "19:00", "21:00"),
        (0, "22:30", "23:59"),
    ]
    # Kiểm chứng KHÔNG bị bẫy cộng đôi 0 -> 2 (cả SQL lẫn endpoint thật của T-23)
    assert _fetch_schedule_metric(client, gid, uid) == 1
    contrib1 = client.get(f"/api/study-groups/{gid}/contributions/me", headers=_headers(uid))
    assert contrib1.status_code == 200
    assert contrib1.json()["data"]["scheduleUpdatesCnt"] == 1
    assert contrib1.json()["data"]["systemScore"] == 0.5
    activity_after_1, warned_after_1 = _fetch_group_activity(client, gid)
    assert activity_after_1 > seed.old_activity_at
    assert warned_after_1 is None

    # Lần 2: gửi lại tập tương đương (dù tách thành 2 đoạn) -> không đổi, không cộng điểm, không touch activity
    pool = client.app.state.db_pool
    with pool.connection() as conn:
        with conn.transaction():
            conn.execute(
                "UPDATE study_groups SET last_activity_at = %s, inactivity_warned_at = %s WHERE group_id = %s::uuid",
                (seed.old_activity_at, seed.old_activity_at, gid),
            )
    res2 = client.put(
        f"/api/study-groups/{gid}/availability/me",
        headers=_headers(uid),
        json={
            "slots": [
                {"dayOfWeek": 2, "startTime": "19:00", "endTime": "20:15"},
                {"dayOfWeek": 2, "startTime": "20:15", "endTime": "21:00"},
                {"dayOfWeek": 0, "startTime": "22:30", "endTime": "23:59"},
            ]
        },
    )
    assert res2.status_code == 200
    data2 = res2.json()["data"]
    assert data2["hasChanged"] is False
    assert data2["activityRecorded"] is False
    assert _fetch_schedule_metric(client, gid, uid) == 1
    activity_after_2, warned_after_2 = _fetch_group_activity(client, gid)
    assert activity_after_2 == seed.old_activity_at
    assert warned_after_2 == seed.old_activity_at

    # Lần 3: thay đổi thực chất -> cộng lên 2 và reset mốc 14 ngày
    res3 = client.put(
        f"/api/study-groups/{gid}/availability/me",
        headers=_headers(uid),
        json={"slots": [{"dayOfWeek": 2, "startTime": "19:00", "endTime": "22:00"}]},
    )
    assert res3.status_code == 200
    assert res3.json()["data"]["hasChanged"] is True
    assert res3.json()["data"]["activityRecorded"] is True
    assert _fetch_schedule_metric(client, gid, uid) == 2
    contrib3 = client.get(f"/api/study-groups/{gid}/contributions/me", headers=_headers(uid))
    assert contrib3.status_code == 200
    assert contrib3.json()["data"]["scheduleUpdatesCnt"] == 2
    assert contrib3.json()["data"]["systemScore"] == 1.0
    activity_after_3, warned_after_3 = _fetch_group_activity(client, gid)
    assert activity_after_3 > seed.old_activity_at
    assert warned_after_3 is None

    # Lần 4: xóa sạch lịch rảnh -> lưu DB nhưng KHÔNG cộng điểm và KHÔNG reset mốc 14 ngày
    with pool.connection() as conn:
        with conn.transaction():
            conn.execute(
                "UPDATE study_groups SET last_activity_at = %s, inactivity_warned_at = %s WHERE group_id = %s::uuid",
                (seed.old_activity_at, seed.old_activity_at, gid),
            )
    res4 = client.put(
        f"/api/study-groups/{gid}/availability/me",
        headers=_headers(uid),
        json={"slots": []},
    )
    assert res4.status_code == 200
    data4 = res4.json()["data"]
    assert data4["hasChanged"] is True
    assert data4["activityRecorded"] is False
    assert data4["mySlots"] == []
    assert _fetch_schedule_metric(client, gid, uid) == 2
    contrib4 = client.get(f"/api/study-groups/{gid}/contributions/me", headers=_headers(uid))
    assert contrib4.status_code == 200
    assert contrib4.json()["data"]["scheduleUpdatesCnt"] == 2
    activity_after_4, warned_after_4 = _fetch_group_activity(client, gid)
    assert activity_after_4 == seed.old_activity_at
    assert warned_after_4 == seed.old_activity_at


def test_availability_seeded_slot_does_not_double_count_to_two(
    schedule_env: tuple[TestClient, ScheduleSeed],
) -> None:
    """Seed tay sẵn availability_slots (chưa có contribution_metrics) -> PUT đổi slot phải ra 1, không ra 2."""
    client, seed = schedule_env
    gid = seed.group_active_id
    uid = seed.vice_leader_id
    pool = client.app.state.db_pool
    with pool.connection() as conn:
        with conn.transaction():
            conn.execute(
                """
                INSERT INTO availability_slots (group_id, user_id, day_of_week, start_time, end_time)
                VALUES (%s::uuid, %s::uuid, 3, '18:00', '19:00')
                """,
                (gid, uid),
            )

    res = client.put(
        f"/api/study-groups/{gid}/availability/me",
        headers=_headers(uid),
        json={"slots": [{"dayOfWeek": 3, "startTime": "18:00", "endTime": "20:00"}]},
    )
    assert res.status_code == 200
    assert res.json()["data"]["activityRecorded"] is True
    assert _fetch_schedule_metric(client, gid, uid) == 1


def test_availability_sweep_line_and_recommended_slots(
    schedule_env: tuple[TestClient, ScheduleSeed],
) -> None:
    client, seed = schedule_env
    gid = seed.group_active_id
    pool = client.app.state.db_pool

    # Seed thêm 1 slot của thành viên đã rời nhóm (phải bị loại) và 2 slot chồng lấn của leader (không đếm đúp)
    with pool.connection() as conn:
        with conn.transaction():
            conn.execute(
                """
                INSERT INTO availability_slots (group_id, user_id, day_of_week, start_time, end_time)
                VALUES
                    (%s::uuid, %s::uuid, 1, '19:00', '21:00'),
                    (%s::uuid, %s::uuid, 1, '19:00', '21:00'),
                    (%s::uuid, %s::uuid, 1, '19:30', '20:30'),
                    (%s::uuid, %s::uuid, 0, '09:00', '11:00')
                """,
                (
                    gid, seed.left_member_id,
                    gid, seed.leader_id,
                    gid, seed.leader_id,
                    gid, seed.leader_id,
                ),
            )

    # Khi nhóm có >= 2 active members mà mới chỉ có 1 người rảnh -> recommendedSlots rỗng
    res_one = client.get(f"/api/study-groups/{gid}/availability", headers=_headers(seed.leader_id))
    assert res_one.status_code == 200
    data_one = res_one.json()["data"]
    assert data_one["totalActiveMembers"] == 3
    assert all(slot["userId"] != seed.left_member_id for slot in data_one["memberSlots"])
    assert data_one["recommendedSlots"] == []

    # Thêm ViceLeader và Member -> tạo 2 khung đồng hạng max=3 ở Thứ 2 (19:30-20:30) và CN (09:00-10:00)
    assert client.put(
        f"/api/study-groups/{gid}/availability/me",
        headers=_headers(seed.vice_leader_id),
        json={
            "slots": [
                {"dayOfWeek": 1, "startTime": "19:30", "endTime": "22:00"},
                {"dayOfWeek": 0, "startTime": "09:00", "endTime": "10:00"},
            ]
        },
    ).status_code == 200
    assert client.put(
        f"/api/study-groups/{gid}/availability/me",
        headers=_headers(seed.member_id),
        json={
            "slots": [
                {"dayOfWeek": 1, "startTime": "19:30", "endTime": "20:30"},
                {"dayOfWeek": 0, "startTime": "08:00", "endTime": "10:00"},
            ]
        },
    ).status_code == 200

    res = client.get(f"/api/study-groups/{gid}/availability", headers=_headers(seed.member_id))
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["totalActiveMembers"] == 3
    assert data["recommendedSlots"] == [
        {
            "dayOfWeek": 1,
            "startTime": "19:30",
            "endTime": "20:30",
            "availableCount": 3,
            "availableMembers": ["An Trưởng Nhóm", "Bình Phó Nhóm", "Chi Thành Viên"],
        },
        {
            "dayOfWeek": 0,
            "startTime": "09:00",
            "endTime": "10:00",
            "availableCount": 3,
            "availableMembers": ["An Trưởng Nhóm", "Bình Phó Nhóm", "Chi Thành Viên"],
        },
    ]

    # Nhóm chỉ có 1 active member -> 1/1 vẫn là tối ưu
    client.put(
        f"/api/study-groups/{seed.group_solo_id}/availability/me",
        headers=_headers(seed.leader_id),
        json={"slots": [{"dayOfWeek": 4, "startTime": "14:00", "endTime": "16:00"}]},
    )
    res_solo = client.get(
        f"/api/study-groups/{seed.group_solo_id}/availability",
        headers=_headers(seed.leader_id),
    )
    assert res_solo.status_code == 200
    solo_rec = res_solo.json()["data"]["recommendedSlots"]
    assert len(solo_rec) == 1
    assert solo_rec[0]["availableCount"] == 1


def test_simulated_meetings_lifecycle_and_permissions(
    schedule_env: tuple[TestClient, ScheduleSeed],
) -> None:
    client, seed = schedule_env
    gid = seed.group_active_id

    # Chưa có phiên họp -> data: null
    res_empty = client.get(f"/api/study-groups/{gid}/meetings/active", headers=_headers(seed.member_id))
    assert res_empty.status_code == 200
    assert res_empty.json()["data"] is None

    # Validate title rỗng / quá 200 ký tự -> 400
    assert client.post(
        f"/api/study-groups/{gid}/meetings",
        headers=_headers(seed.member_id),
        json={"title": "   "},
    ).status_code == 400
    assert client.post(
        f"/api/study-groups/{gid}/meetings",
        headers=_headers(seed.member_id),
        json={"title": "a" * 201},
    ).status_code == 400

    # Thành viên thường tạo phiên họp -> 201, strip title, KHÔNG đổi last_activity_at (OPEN-11)
    res_create = client.post(
        f"/api/study-groups/{gid}/meetings",
        headers=_headers(seed.member_id),
        json={"title": "  Họp nhóm giải đề giữa kỳ  "},
    )
    assert res_create.status_code == 201
    meeting = res_create.json()["data"]
    meeting_id = meeting["meetingId"]
    assert meeting["title"] == "Họp nhóm giải đề giữa kỳ"
    assert meeting["status"] == "In Progress"
    assert meeting["createdBy"] == seed.member_id
    assert meeting["createdByName"] == "Chi Thành Viên"
    assert meeting["endedAt"] is None
    activity_after_create, _ = _fetch_group_activity(client, gid)
    assert activity_after_create == seed.old_activity_at

    # GET active trả đúng phiên đang chạy
    res_active = client.get(f"/api/study-groups/{gid}/meetings/active", headers=_headers(seed.vice_leader_id))
    assert res_active.status_code == 200
    assert res_active.json()["data"]["meetingId"] == meeting_id

    # Không cho mở song song 2 phiên họp -> 409 MEETING_ALREADY_ACTIVE
    res_dup = client.post(
        f"/api/study-groups/{gid}/meetings",
        headers=_headers(seed.leader_id),
        json={"title": "Phiên họp trùng"},
    )
    assert res_dup.status_code == 409
    assert res_dup.json()["errorCode"] == "MEETING_ALREADY_ACTIVE"

    # IDOR chéo nhóm -> 404 MEETING_NOT_FOUND
    res_idor = client.post(
        f"/api/study-groups/{seed.group_other_id}/meetings/{meeting_id}/end",
        headers=_headers(seed.outsider_id),
    )
    assert res_idor.status_code == 404
    assert res_idor.json()["errorCode"] == "MEETING_NOT_FOUND"

    # ViceLeader không phải creator hay Leader -> 403 GROUP_ROLE_FORBIDDEN
    res_vice_end = client.post(
        f"/api/study-groups/{gid}/meetings/{meeting_id}/end",
        headers=_headers(seed.vice_leader_id),
    )
    assert res_vice_end.status_code == 403
    assert res_vice_end.json()["errorCode"] == "GROUP_ROLE_FORBIDDEN"

    # Creator rời nhóm -> bị chặn 403 NOT_GROUP_MEMBER, Leader vẫn kết thúc được phiên họp
    pool = client.app.state.db_pool
    with pool.connection() as conn:
        with conn.transaction():
            conn.execute(
                "UPDATE group_memberships SET is_active = FALSE WHERE group_id = %s::uuid AND user_id = %s::uuid",
                (gid, seed.member_id),
            )
    assert client.post(
        f"/api/study-groups/{gid}/meetings/{meeting_id}/end",
        headers=_headers(seed.member_id),
    ).json()["errorCode"] == "NOT_GROUP_MEMBER"

    res_end = client.post(
        f"/api/study-groups/{gid}/meetings/{meeting_id}/end",
        headers=_headers(seed.leader_id),
    )
    assert res_end.status_code == 200
    ended = res_end.json()["data"]
    assert ended["status"] == "Ended"
    assert ended["endedAt"] is not None
    activity_after_end, _ = _fetch_group_activity(client, gid)
    assert activity_after_end == seed.old_activity_at

    # Kết thúc lại -> 409 MEETING_ALREADY_ENDED
    res_end_again = client.post(
        f"/api/study-groups/{gid}/meetings/{meeting_id}/end",
        headers=_headers(seed.leader_id),
    )
    assert res_end_again.status_code == 409
    assert res_end_again.json()["errorCode"] == "MEETING_ALREADY_ENDED"

    # Sau khi kết thúc -> active = null và cho phép mở phiên họp mới
    assert client.get(
        f"/api/study-groups/{gid}/meetings/active",
        headers=_headers(seed.leader_id),
    ).json()["data"] is None

    # Phiên họp trạng thái 'Scheduled' không phải 'In Progress' -> 409 MEETING_NOT_IN_PROGRESS
    scheduled_id = str(uuid.uuid4())
    with pool.connection() as conn:
        with conn.transaction():
            conn.execute(
                """
                INSERT INTO simulated_meetings (meeting_id, group_id, title, created_by, status)
                VALUES (%s::uuid, %s::uuid, 'Phiên dự kiến', %s::uuid, 'Scheduled'::meeting_status)
                """,
                (scheduled_id, gid, seed.leader_id),
            )
    res_sched = client.post(
        f"/api/study-groups/{gid}/meetings/{scheduled_id}/end",
        headers=_headers(seed.leader_id),
    )
    assert res_sched.status_code == 409
    assert res_sched.json()["errorCode"] == "MEETING_NOT_IN_PROGRESS"

    res_next = client.post(
        f"/api/study-groups/{gid}/meetings",
        headers=_headers(seed.leader_id),
        json={"title": "Phiên họp tuần 2"},
    )
    assert res_next.status_code == 201
    next_id = res_next.json()["data"]["meetingId"]
    assert client.post(
        f"/api/study-groups/{gid}/meetings/{next_id}/end",
        headers=_headers(seed.leader_id),
    ).status_code == 200

    # Happy-path: thành viên thường (ViceLeader) tạo phiên họp và tự kết thúc khi vẫn active
    res_self = client.post(
        f"/api/study-groups/{gid}/meetings",
        headers=_headers(seed.vice_leader_id),
        json={"title": "Phiên tự học của Phó nhóm"},
    )
    assert res_self.status_code == 201
    self_id = res_self.json()["data"]["meetingId"]
    res_self_end = client.post(
        f"/api/study-groups/{gid}/meetings/{self_id}/end",
        headers=_headers(seed.vice_leader_id),
    )
    assert res_self_end.status_code == 200
    assert res_self_end.json()["data"]["status"] == "Ended"


def test_t29_routes_mounted_on_main_fastapi_app() -> None:
    """Xác nhận cả 5 endpoint T-29 đã gắn đúng lên app.main.fastapi_app không bị route khác che."""
    from app.main import fastapi_app

    paths = fastapi_app.openapi()["paths"]
    expected = {
        "/api/study-groups/{group_id}/availability": "get",
        "/api/study-groups/{group_id}/availability/me": "put",
        "/api/study-groups/{group_id}/meetings": "post",
        "/api/study-groups/{group_id}/meetings/active": "get",
        "/api/study-groups/{group_id}/meetings/{meeting_id}/end": "post",
    }
    for path, method in expected.items():
        assert path in paths, f"Thiếu route {path} trên fastapi_app"
        assert method in paths[path], f"Thiếu method {method.upper()} trên {path}"
