import argparse
from dataclasses import dataclass
import json
import os
from typing import Any
from urllib.parse import urlparse
import uuid

import bcrypt
import psycopg
from psycopg import Connection

from app.config.env import settings
from app.modules.contributions.service import sync_member_contribution_in_tx
from scripts.seed_demo_accounts import seed_demo_accounts

_SEED_NS = uuid.UUID("7f3b9a60-39d4-4c5a-9e21-8c0000000039")


def _build_seed_uuid(key: str) -> str:
    return str(uuid.uuid5(_SEED_NS, key))


def _is_local_database_url(db_url: str) -> bool:
    try:
        host = (urlparse(db_url).hostname or "").strip().lower()
    except ValueError:
        return False
    return host in {"localhost", "127.0.0.1", "::1"}


def _hash_secret(raw_secret: str) -> str:
    return bcrypt.hashpw(
        raw_secret.encode("utf-8"),
        bcrypt.gensalt(rounds=settings.bcrypt_rounds),
    ).decode("utf-8")


EXTRA_DEMO_USERS: list[dict[str, Any]] = [
    {"email": "student4.demo@student.hcmus.edu.vn", "full_name": "Phạm Hoàng Nam (Demo)", "status": "Active", "dept_code": "CNTT", "student_code": "23120004", "major": "Hệ thống Thông tin", "cohort_year": 2023},
    {"email": "student5.demo@student.hcmus.edu.vn", "full_name": "Võ Ngọc Hân (Demo)", "status": "Active", "dept_code": "TOAN", "student_code": "24110005", "major": "Toán ứng dụng", "cohort_year": 2024},
    {"email": "student6.demo@student.hcmus.edu.vn", "full_name": "Đặng Minh Khôi (Demo)", "status": "Active", "dept_code": "CNTT", "student_code": "23120006", "major": "Mạng máy tính", "cohort_year": 2023},
    {"email": "student7.demo@student.hcmus.edu.vn", "full_name": "Bùi Gia Linh (Demo)", "status": "Active", "dept_code": "TOAN", "student_code": "24110007", "major": "Thống kê", "cohort_year": 2024},
    {"email": "student8.demo@student.hcmus.edu.vn", "full_name": "Hồ Tuấn Kiệt (Demo)", "status": "Active", "dept_code": "CNTT", "student_code": "23120008", "major": "Trí tuệ Nhân tạo", "cohort_year": 2023},
    {"email": "pending.demo@student.hcmus.edu.vn", "full_name": "Nguyễn Chờ Xác Thực (Demo)", "status": "Pending Verification", "dept_code": "CNTT", "student_code": "24120091", "major": "Kỹ thuật Phần mềm", "cohort_year": 2024},
    {"email": "suspended.demo@student.hcmus.edu.vn", "full_name": "Trần Tạm Khóa (Demo)", "status": "Temporarily Suspended", "dept_code": "TOAN", "student_code": "24110092", "major": "Khoa học Dữ liệu", "cohort_year": 2024},
    {"email": "disabled.demo@student.hcmus.edu.vn", "full_name": "Lê Vô Hiệu Hóa (Demo)", "status": "Disabled", "dept_code": "CNTT", "student_code": "24120093", "major": "Khoa học Máy tính", "cohort_year": 2024},
]


@dataclass(frozen=True)
class SeedRefs:
    users: dict[str, str]
    depts: dict[str, str]
    groups: dict[str, str]
    invite_hash: str


def _upsert_extra_users(
    conn: Connection[Any],
    depts: dict[str, str],
    password_hash: str,
) -> dict[str, str]:
    for item in EXTRA_DEMO_USERS:
        row = conn.execute(
            """
            INSERT INTO users (email, password_hash, full_name, status, otp_locked_until)
            VALUES (%s, %s, %s, %s::account_status, NULL)
            ON CONFLICT (email) DO UPDATE
            SET password_hash = EXCLUDED.password_hash, full_name = EXCLUDED.full_name,
                status = EXCLUDED.status, updated_at = NOW()
            RETURNING user_id::text
            """,
            (item["email"], password_hash, item["full_name"], item["status"]),
        ).fetchone()
        user_id = str(row[0])
        conn.execute(
            """
            INSERT INTO user_role_assignments (user_id, role, department_id)
            SELECT %s::uuid, 'Student'::system_role_type, NULL::uuid
            WHERE NOT EXISTS (
                SELECT 1 FROM user_role_assignments
                WHERE user_id = %s::uuid AND role = 'Student'::system_role_type AND department_id IS NULL
            )
            """,
            (user_id, user_id),
        )
        conn.execute(
            """
            INSERT INTO student_profiles (user_id, student_code, department_id, major, cohort_year)
            VALUES (%s::uuid, %s, %s::uuid, %s, %s)
            ON CONFLICT (user_id) DO UPDATE
            SET department_id = COALESCE(student_profiles.department_id, EXCLUDED.department_id),
                major = COALESCE(student_profiles.major, EXCLUDED.major),
                cohort_year = COALESCE(student_profiles.cohort_year, EXCLUDED.cohort_year),
                updated_at = NOW()
            """,
            (user_id, item["student_code"], depts.get(item["dept_code"]), item["major"], item["cohort_year"]),
        )
    return {str(r[0]): str(r[1]) for r in conn.execute("SELECT email, user_id::text FROM users").fetchall()}


def _seed_study_groups(conn: Connection[Any], refs: SeedRefs) -> None:
    u, d = refs.users, refs.depts
    groups_spec = [
        ("grp_pending_cntt", "Nhóm Ôn Thi CTDL (Chờ duyệt CNTT)", "Cấu trúc dữ liệu", "Ôn thi", d["CNTT"], "Khoa học Máy tính", "Hệ thống cây và đồ thị.", "Public", None, 10, True, "Pending Approval", None, u["student1.demo@student.hcmus.edu.vn"], None, 0, None, None),
        ("grp_pending_toan", "Nhóm Giải Tích Số (Chờ duyệt Toán)", "Giải tích số", "Bài tập", d["TOAN"], "Toán ứng dụng", "Ôn thi cuối kỳ Giải tích số.", "Public", None, 8, True, "Pending Approval", None, u["student3.demo@student.hcmus.edu.vn"], None, 0, None, None),
        ("grp_active_public", "Nhóm Ôn Thi CSDL HK1", "Cơ sở dữ liệu", "Ôn thi", d["CNTT"], "Kỹ thuật Phần mềm", "Luyện SQL, tối ưu chỉ mục và chuẩn hóa.", "Public", None, 10, False, "Active", None, u["student1.demo@student.hcmus.edu.vn"], u["deptadmin.cntt.demo@hcmus.edu.vn"], 1, None, None),
        ("grp_active_private", "Nhóm Nghiên Cứu AI (Riêng tư)", "Trí tuệ Nhân tạo", "Nghiên cứu", d["CNTT"], "Trí tuệ Nhân tạo", "Đọc paper và thực nghiệm mô hình.", "Private", refs.invite_hash, 8, True, "Active", None, u["student2.demo@student.hcmus.edu.vn"], u["deptadmin.cntt.demo@hcmus.edu.vn"], 2, None, None),
        ("grp_active_stale", "Nhóm Học Nhóm Ít Tương Tác (15 ngày)", "Xác suất thống kê", "Ôn tập", d["TOAN"], "Khoa học Dữ liệu", "Kiểm thử cảnh báo không hoạt động 14 ngày.", "Public", None, 8, False, "Active", None, u["student3.demo@student.hcmus.edu.vn"], u["deptadmin.toan.demo@hcmus.edu.vn"], 15, None, None),
        # [OPEN-02] Phòng Full 6/6 suất: 5 active + 1 offer đang giữ chỗ 24h + 1 người chờ vị trí #2
        ("grp_full_waitlist", "Nhóm Đồ Án Web (Đầy - Waitlist)", "Lập trình Web", "Đồ án", d["CNTT"], "Kỹ thuật Phần mềm", "Xây dựng đồ án cuối kỳ React + FastAPI.", "Public", None, 6, False, "Full", None, u["student1.demo@student.hcmus.edu.vn"], u["schooladmin.demo@hcmus.edu.vn"], 1, None, None),
        ("grp_locked", "Nhóm Ôn Thi Đang Khóa", "Mạng máy tính", "Ôn thi", d["CNTT"], "Mạng máy tính", "Tạm khóa chờ xác minh báo cáo chia sẻ đề.", "Public", None, 10, True, "Locked", None, u["student2.demo@student.hcmus.edu.vn"], u["deptadmin.cntt.demo@hcmus.edu.vn"], 4, None, None),
        ("grp_archived", "Nhóm Ôn Thi Đã Lưu Trữ (90 ngày)", "Đại số tuyến tính", "Ôn thi", d["TOAN"], "Toán ứng dụng", "Kiểm thử lưu trữ và khôi phục OPEN-12.", "Public", None, 10, True, "Archived", None, u["student3.demo@student.hcmus.edu.vn"], u["deptadmin.toan.demo@hcmus.edu.vn"], 25, 18, 10),
        ("grp_rejected", "Nhóm Trùng Lặp (Bị từ chối)", "Cơ sở dữ liệu", "Ôn tập", d["CNTT"], "Hệ thống Thông tin", "Mục tiêu chưa rõ ràng.", "Public", None, 10, True, "Rejected", "Mục tiêu phòng trùng lặp với nhóm CSDL hiện có.", u["student4.demo@student.hcmus.edu.vn"], u["deptadmin.cntt.demo@hcmus.edu.vn"], 3, None, None),
    ]
    for spec in groups_spec:
        (key, name, subj, gtype, dept_id, major, purpose, privacy, inv_hash, max_m, req_app, status, rej, creator, approver, stale_days, warn_days, arch_days) = spec
        conn.execute(
            """
            INSERT INTO study_groups (
                group_id, name, description, subject_name, group_type, department_id, major, purpose, purpose_committed,
                privacy, invite_code_hash, max_members, waitlist_limit, require_approval, status, rejection_reason,
                created_by, approved_by, last_activity_at, inactivity_warned_at, archived_at
            )
            VALUES (
                %s::uuid, %s, %s, %s, %s, %s::uuid, %s, %s, TRUE, %s::group_privacy_type, %s, %s, 5, %s,
                %s::group_status, %s, %s::uuid, %s::uuid, NOW() - make_interval(days => %s),
                CASE WHEN %s::int IS NULL THEN NULL ELSE NOW() - make_interval(days => %s) END,
                CASE WHEN %s::int IS NULL THEN NULL ELSE NOW() - make_interval(days => %s) END
            )
            ON CONFLICT (group_id) DO UPDATE
            SET major = EXCLUDED.major, privacy = EXCLUDED.privacy, invite_code_hash = EXCLUDED.invite_code_hash,
                require_approval = EXCLUDED.require_approval, status = EXCLUDED.status, max_members = EXCLUDED.max_members,
                rejection_reason = EXCLUDED.rejection_reason, last_activity_at = EXCLUDED.last_activity_at,
                inactivity_warned_at = EXCLUDED.inactivity_warned_at, archived_at = EXCLUDED.archived_at, updated_at = NOW()
            """,
            (
                refs.groups[key], name, purpose, subj, gtype, dept_id, major, purpose, privacy, inv_hash, max_m,
                req_app, status, rej, creator, approver, stale_days, warn_days, warn_days, arch_days, arch_days,
            ),
        )


def _seed_memberships(conn: Connection[Any], refs: SeedRefs) -> None:
    u, g = refs.users, refs.groups
    memberships = [
        # [BR-03] Người tạo phòng Pending Approval có sẵn bản ghi Leader khớp study_groups/service.py
        (g["grp_pending_cntt"], u["student1.demo@student.hcmus.edu.vn"], "Leader", True),
        (g["grp_pending_toan"], u["student3.demo@student.hcmus.edu.vn"], "Leader", True),
        (g["grp_active_public"], u["student1.demo@student.hcmus.edu.vn"], "Leader", True),
        (g["grp_active_public"], u["student2.demo@student.hcmus.edu.vn"], "ViceLeader", True),
        (g["grp_active_public"], u["student3.demo@student.hcmus.edu.vn"], "Member", True),
        (g["grp_active_public"], u["student4.demo@student.hcmus.edu.vn"], "Member", True),
        (g["grp_active_public"], u["student8.demo@student.hcmus.edu.vn"], "Member", False),
        (g["grp_active_private"], u["student2.demo@student.hcmus.edu.vn"], "Leader", True),
        (g["grp_active_private"], u["student4.demo@student.hcmus.edu.vn"], "Member", True),
        (g["grp_active_stale"], u["student3.demo@student.hcmus.edu.vn"], "Leader", True),
        (g["grp_full_waitlist"], u["student1.demo@student.hcmus.edu.vn"], "Leader", True),
        (g["grp_full_waitlist"], u["student2.demo@student.hcmus.edu.vn"], "ViceLeader", True),
        (g["grp_full_waitlist"], u["student3.demo@student.hcmus.edu.vn"], "Member", True),
        (g["grp_full_waitlist"], u["student4.demo@student.hcmus.edu.vn"], "Member", True),
        (g["grp_full_waitlist"], u["student5.demo@student.hcmus.edu.vn"], "Member", True),
        (g["grp_locked"], u["student2.demo@student.hcmus.edu.vn"], "Leader", True),
        (g["grp_archived"], u["student3.demo@student.hcmus.edu.vn"], "Leader", True),
    ]
    with conn.cursor() as cur:
        cur.executemany(
            """
            INSERT INTO group_memberships (group_id, user_id, group_role, is_active, left_at)
            VALUES (%s::uuid, %s::uuid, %s::member_group_role, %s, CASE WHEN %s THEN NULL ELSE NOW() - INTERVAL '2 days' END)
            ON CONFLICT (group_id, user_id) DO UPDATE
            SET group_role = EXCLUDED.group_role, is_active = EXCLUDED.is_active, left_at = EXCLUDED.left_at
            """,
            [(gid, uid, role, act, act) for gid, uid, role, act in memberships],
        )


def _seed_join_requests(conn: Connection[Any], refs: SeedRefs) -> None:
    u, g = refs.users, refs.groups
    reqs = [
        (_build_seed_uuid("jr_pending"), g["grp_active_private"], u["student5.demo@student.hcmus.edu.vn"], "Pending", None, False, None, None),
        (_build_seed_uuid("jr_approved"), g["grp_active_public"], u["student2.demo@student.hcmus.edu.vn"], "Approved", None, False, None, u["student1.demo@student.hcmus.edu.vn"]),
        (_build_seed_uuid("jr_wl_offered"), g["grp_full_waitlist"], u["student6.demo@student.hcmus.edu.vn"], "Waitlisted", 1, True, 23, None),
        (_build_seed_uuid("jr_wl_queued"), g["grp_full_waitlist"], u["student7.demo@student.hcmus.edu.vn"], "Waitlisted", 2, False, None, None),
    ]
    for req_id, gid, uid, st, pos, has_offer, exp_hrs, reviewer in reqs:
        conn.execute(
            """
            INSERT INTO join_requests (request_id, group_id, user_id, status, waitlist_position, slot_offered_at, offer_expires_at, reviewed_by)
            VALUES (
                %s::uuid, %s::uuid, %s::uuid, %s::join_request_status, %s,
                CASE WHEN %s THEN NOW() - INTERVAL '1 hour' ELSE NULL END,
                CASE WHEN %s::int IS NULL THEN NULL ELSE NOW() + make_interval(hours => %s) END,
                %s::uuid
            )
            ON CONFLICT (request_id) DO UPDATE
            SET status = EXCLUDED.status, waitlist_position = EXCLUDED.waitlist_position,
                slot_offered_at = EXCLUDED.slot_offered_at, offer_expires_at = EXCLUDED.offer_expires_at
            """,
            (req_id, gid, uid, st, pos, has_offer, exp_hrs, exp_hrs, reviewer),
        )


def _seed_messages_and_files(conn: Connection[Any], refs: SeedRefs) -> None:
    u, gid = refs.users, refs.groups["grp_active_public"]
    msgs = [
        (_build_seed_uuid("msg_1"), gid, u["student1.demo@student.hcmus.edu.vn"], "Tối thứ 3 mọi người ôn phần chuẩn hóa 3NF và BCNF nhé!", False, 30),
        (_build_seed_uuid("msg_2"), gid, u["student2.demo@student.hcmus.edu.vn"], "Mình đã gửi slide giải bài tập index B-Tree rồi.", False, 20),
        (_build_seed_uuid("msg_3"), gid, u["student3.demo@student.hcmus.edu.vn"], "Cảm ơn cả nhóm, tối mai 19h mình vào họp demo.", False, 10),
        # [FR-CHAT-05] Giữ nội dung gốc phục vụ Moderator/Admin tra cứu khi có báo cáo
        (_build_seed_uuid("msg_deleted"), gid, u["student4.demo@student.hcmus.edu.vn"], "Nội dung gốc đã thu hồi để kiểm thử đối soát kiểm duyệt.", True, 5),
    ]
    for mid, grp_id, sid, content, is_del, mins_ago in msgs:
        conn.execute(
            """
            INSERT INTO group_messages (message_id, group_id, sender_id, content, is_deleted, deleted_at, created_at)
            VALUES (%s::uuid, %s::uuid, %s::uuid, %s, %s, CASE WHEN %s THEN NOW() - INTERVAL '2 minutes' ELSE NULL END, NOW() - make_interval(mins => %s))
            ON CONFLICT (message_id) DO NOTHING
            """,
            (mid, grp_id, sid, content, is_del, is_del, mins_ago),
        )
    file_id = _build_seed_uuid("file_sql_1")
    conn.execute(
        """
        INSERT INTO group_files (file_id, group_id, owner_id, file_name, mime_type, file_size_bytes, storage_key)
        VALUES (%s::uuid, %s::uuid, %s::uuid, 'De_Cuong_CSDL_HK1.pdf', 'application/pdf', 1245600, 'raw:seed/de_cuong_csdl_hk1.pdf')
        ON CONFLICT (file_id) DO UPDATE SET storage_key = EXCLUDED.storage_key
        """,
        (file_id, gid, u["student1.demo@student.hcmus.edu.vn"]),
    )
    conn.execute(
        """
        INSERT INTO file_download_requests (download_req_id, file_id, requester_id, status, decided_by)
        VALUES
            (%s::uuid, %s::uuid, %s::uuid, 'Approved'::download_request_status, %s::uuid),
            (%s::uuid, %s::uuid, %s::uuid, 'Pending'::download_request_status, NULL),
            (%s::uuid, %s::uuid, %s::uuid, 'Revoked'::download_request_status, %s::uuid)
        ON CONFLICT (download_req_id) DO NOTHING
        """,
        (
            _build_seed_uuid("dl_app"), file_id, u["student2.demo@student.hcmus.edu.vn"], u["student1.demo@student.hcmus.edu.vn"],
            _build_seed_uuid("dl_pen"), file_id, u["student3.demo@student.hcmus.edu.vn"],
            _build_seed_uuid("dl_rev"), file_id, u["student8.demo@student.hcmus.edu.vn"], u["student1.demo@student.hcmus.edu.vn"],
        ),
    )


def _seed_schedule_and_meetings(conn: Connection[Any], refs: SeedRefs) -> None:
    u, gid = refs.users, refs.groups["grp_active_public"]
    slots = [
        (_build_seed_uuid("slot_u1_t3"), gid, u["student1.demo@student.hcmus.edu.vn"], 2, "19:00", "21:00"),
        (_build_seed_uuid("slot_u2_t3"), gid, u["student2.demo@student.hcmus.edu.vn"], 2, "19:00", "21:00"),
        (_build_seed_uuid("slot_u3_t3"), gid, u["student3.demo@student.hcmus.edu.vn"], 2, "19:30", "21:30"),
        (_build_seed_uuid("slot_u1_t5"), gid, u["student1.demo@student.hcmus.edu.vn"], 4, "19:00", "21:00"),
    ]
    for slot_id, grp_id, uid, dow, start_t, end_t in slots:
        conn.execute(
            """
            INSERT INTO availability_slots (slot_id, group_id, user_id, day_of_week, start_time, end_time)
            VALUES (%s::uuid, %s::uuid, %s::uuid, %s, %s::time, %s::time)
            ON CONFLICT (slot_id) DO UPDATE
            SET day_of_week = EXCLUDED.day_of_week, start_time = EXCLUDED.start_time, end_time = EXCLUDED.end_time
            """,
            (slot_id, grp_id, uid, dow, start_t, end_t),
        )
    conn.execute(
        """
        INSERT INTO simulated_meetings (meeting_id, group_id, title, created_by, status, started_at, ended_at)
        VALUES
            (%s::uuid, %s::uuid, 'Họp nhóm giải đề giữa kỳ CSDL', %s::uuid, 'Ended'::meeting_status, NOW() - INTERVAL '2 days', NOW() - INTERVAL '2 days' + INTERVAL '45 minutes'),
            (%s::uuid, %s::uuid, 'Họp nhóm ôn thi cuối kỳ (Demo Live)', %s::uuid, 'In Progress'::meeting_status, NOW() - INTERVAL '10 minutes', NULL)
        ON CONFLICT (meeting_id) DO NOTHING
        """,
        (_build_seed_uuid("meet_ended"), gid, u["student1.demo@student.hcmus.edu.vn"], _build_seed_uuid("meet_live"), gid, u["student2.demo@student.hcmus.edu.vn"]),
    )


def _seed_reviews_and_metrics(conn: Connection[Any], refs: SeedRefs) -> str:
    u, gid = refs.users, refs.groups["grp_active_public"]
    reviews = [
        (gid, u["student1.demo@student.hcmus.edu.vn"], u["student2.demo@student.hcmus.edu.vn"], 5, {"participation": 5, "sharing": 5, "punctuality": 4}, "Tổng hợp tài liệu rất kỹ."),
        (gid, u["student2.demo@student.hcmus.edu.vn"], u["student1.demo@student.hcmus.edu.vn"], 4, {"participation": 4, "sharing": 5, "punctuality": 4}, "Điều phối nhóm rõ ràng."),
        (gid, u["student3.demo@student.hcmus.edu.vn"], u["student1.demo@student.hcmus.edu.vn"], 5, {"participation": 5, "sharing": 4, "punctuality": 5}, "Nhiệt tình hỗ trợ giải đáp."),
    ]
    sample_review_id = ""
    for grp_id, r_er, r_ee, score, detail, comment in reviews:
        row = conn.execute(
            """
            INSERT INTO member_reviews (group_id, reviewer_id, reviewee_id, score, criteria_detail, comment)
            VALUES (%s::uuid, %s::uuid, %s::uuid, %s, %s::jsonb, %s)
            ON CONFLICT (group_id, reviewer_id, reviewee_id) DO UPDATE
            SET score = EXCLUDED.score, criteria_detail = EXCLUDED.criteria_detail, comment = EXCLUDED.comment
            RETURNING review_id::text
            """,
            (grp_id, r_er, r_ee, score, json.dumps(detail), comment),
        ).fetchone()
        if not sample_review_id and row is not None:
            sample_review_id = str(row[0])
    for email in ("student1.demo@student.hcmus.edu.vn", "student2.demo@student.hcmus.edu.vn", "student3.demo@student.hcmus.edu.vn"):
        sync_member_contribution_in_tx(conn, gid, u[email])
    return sample_review_id


def _seed_reports_and_actions(conn: Connection[Any], refs: SeedRefs, sample_review_id: str) -> None:
    u, d, g = refs.users, refs.depts, refs.groups
    reports = [
        (_build_seed_uuid("rep_new"), u["student3.demo@student.hcmus.edu.vn"], "Message", _build_seed_uuid("msg_deleted"), d["CNTT"], "Tin nhắn không phù hợp", "Cần kiểm tra nội dung gốc đã thu hồi.", "New", None, None),
        (_build_seed_uuid("rep_in_rev"), u["student2.demo@student.hcmus.edu.vn"], "File", _build_seed_uuid("file_sql_1"), d["CNTT"], "Kiểm tra bản quyền", "Đang rà soát nguồn tài liệu.", "In Review", u["moderator.cntt.demo@hcmus.edu.vn"], None),
        # Khớp reports/repository.py: khi Escalated thì assigned_to = NULL để Admin tiếp nhận
        (_build_seed_uuid("rep_esc"), u["student4.demo@student.hcmus.edu.vn"], "Group", g["grp_locked"], d["CNTT"], "Chia sẻ đề thi nội bộ", "Chuyển cấp lên Admin khoa CNTT.", "Escalated", None, None),
        (_build_seed_uuid("rep_res"), u["student1.demo@student.hcmus.edu.vn"], "User", u["suspended.demo@student.hcmus.edu.vn"], d["TOAN"], "Spam lặp lại", "Đã tạm khóa tài khoản 7 ngày.", "Resolved", u["schooladmin.demo@hcmus.edu.vn"], "Đã xử lý theo quy chế."),
        (_build_seed_uuid("rep_rej"), u["student2.demo@student.hcmus.edu.vn"], "Review", sample_review_id, d["CNTT"], "Khiếu nại điểm đóng góp", "Chưa đủ bằng chứng sai phạm.", "Rejected", u["moderator.demo@hcmus.edu.vn"], "Không phát hiện vi phạm."),
    ]
    for rid, r_er, ttype, tid, dept_id, reason, desc, st, assigned, note in reports:
        conn.execute(
            """
            INSERT INTO reports (report_id, reporter_id, target_type, target_id, department_id, reason, description, status, assigned_to, resolution_note)
            VALUES (%s::uuid, %s::uuid, %s::report_target_type, %s::uuid, %s::uuid, %s, %s, %s::report_status, %s::uuid, %s)
            ON CONFLICT (report_id) DO UPDATE
            SET target_id = EXCLUDED.target_id, assigned_to = EXCLUDED.assigned_to,
                status = EXCLUDED.status, resolution_note = EXCLUDED.resolution_note
            """,
            (rid, r_er, ttype, tid, dept_id, reason, desc, st, assigned, note),
        )
    conn.execute(
        """
        INSERT INTO moderation_actions (action_id, report_id, actor_id, action_type, note)
        VALUES
            (%s::uuid, %s::uuid, %s::uuid, 'CLAIM', 'Tiếp nhận rà soát tài liệu.'),
            (%s::uuid, %s::uuid, %s::uuid, 'ESCALATE', '[DepartmentAdmin] Vượt thẩm quyền, chuyển DepartmentAdmin khoa CNTT.'),
            (%s::uuid, %s::uuid, %s::uuid, 'RESOLVE', 'Đã tạm khóa tài khoản vi phạm theo quy chế.'),
            (%s::uuid, %s::uuid, %s::uuid, 'REJECT', 'Chưa phát hiện sai phạm điểm đóng góp.')
        ON CONFLICT (action_id) DO UPDATE SET note = EXCLUDED.note
        """,
        (
            _build_seed_uuid("mod_claim"), _build_seed_uuid("rep_in_rev"), u["moderator.cntt.demo@hcmus.edu.vn"],
            _build_seed_uuid("mod_esc"), _build_seed_uuid("rep_esc"), u["moderator.cntt.demo@hcmus.edu.vn"],
            _build_seed_uuid("mod_res"), _build_seed_uuid("rep_res"), u["schooladmin.demo@hcmus.edu.vn"],
            _build_seed_uuid("mod_rej"), _build_seed_uuid("rep_rej"), u["moderator.demo@hcmus.edu.vn"],
        ),
    )


def _seed_notifications_and_audits(conn: Connection[Any], refs: SeedRefs) -> None:
    u, g = refs.users, refs.groups
    gid = g["grp_active_public"]
    # Đồng bộ prefix /groups/{id} khớp admin_groups, waitlist và group_members hiện hành trên develop
    conn.execute(
        """
        INSERT INTO notifications (notification_id, user_id, title, body, link_url, is_read)
        VALUES
            (%s::uuid, %s::uuid, 'Phòng học đã được duyệt', 'Nhóm Ôn Thi CSDL HK1 đã sẵn sàng hoạt động.', '/groups/' || %s, TRUE),
            (%s::uuid, %s::uuid, 'Có suất Waitlist trống trong 24h', 'Bạn đang được giữ chỗ tại Nhóm Đồ Án Web.', '/groups/' || %s, FALSE),
            (%s::uuid, %s::uuid, 'Cảnh báo phòng không hoạt động', 'Phòng Xác suất thống kê chưa có tương tác 15 ngày.', '/groups/' || %s, FALSE)
        ON CONFLICT (notification_id) DO UPDATE SET link_url = EXCLUDED.link_url
        """,
        (
            _build_seed_uuid("notif_1"), u["student1.demo@student.hcmus.edu.vn"], gid,
            _build_seed_uuid("notif_2"), u["student6.demo@student.hcmus.edu.vn"], g["grp_full_waitlist"],
            _build_seed_uuid("notif_3"), u["student3.demo@student.hcmus.edu.vn"], g["grp_active_stale"],
        ),
    )
    conn.execute(
        """
        INSERT INTO audit_logs (log_id, actor_id, action, entity_type, entity_id, reason, metadata)
        VALUES
            (%s::uuid, %s::uuid, 'APPROVE_GROUP', 'study_groups', %s::uuid, 'Đủ điều kiện mở nhóm.', '{}'::jsonb),
            (%s::uuid, %s::uuid, 'LOCK_GROUP', 'study_groups', %s::uuid, 'Tạm khóa xác minh báo cáo.', '{}'::jsonb)
        ON CONFLICT (log_id) DO NOTHING
        """,
        (
            _build_seed_uuid("audit_approve"), u["deptadmin.cntt.demo@hcmus.edu.vn"], gid,
            _build_seed_uuid("audit_lock"), u["deptadmin.cntt.demo@hcmus.edu.vn"], g["grp_locked"],
        ),
    )


def seed_full_data(
    raw_password: str,
    *,
    allow_remote_db: bool = False,
    private_invite_code: str = "DEMOAI26",
) -> dict[str, int]:
    """[T-39] Seed dữ liệu demo toàn diện & idempotent (tái sử dụng seed_demo_accounts)."""
    if settings.app_env == "production":
        raise RuntimeError("Refusing to seed full demo data when APP_ENV=production.")
    if not allow_remote_db and not _is_local_database_url(settings.database_url):
        raise RuntimeError("DATABASE_URL points to a remote host. Pass --allow-remote-db to confirm.")
    if len(raw_password.encode("utf-8")) < 8 or len(raw_password.encode("utf-8")) > 72:
        raise ValueError("Demo password must be 8..72 UTF-8 bytes.")

    seed_demo_accounts(raw_password, allow_remote_db=allow_remote_db)
    group_keys = (
        "grp_pending_cntt", "grp_pending_toan", "grp_active_public", "grp_active_private",
        "grp_active_stale", "grp_full_waitlist", "grp_locked", "grp_archived", "grp_rejected",
    )
    with psycopg.connect(settings.database_url) as conn:
        with conn.transaction():
            depts = {str(r[0]): str(r[1]) for r in conn.execute("SELECT code, department_id::text FROM departments").fetchall()}
            users = _upsert_extra_users(conn, depts, _hash_secret(raw_password))
            refs = SeedRefs(users=users, depts=depts, groups={k: _build_seed_uuid(k) for k in group_keys}, invite_hash=_hash_secret(private_invite_code))
            _seed_study_groups(conn, refs)
            _seed_memberships(conn, refs)
            _seed_join_requests(conn, refs)
            _seed_messages_and_files(conn, refs)
            _seed_schedule_and_meetings(conn, refs)
            sample_review_id = _seed_reviews_and_metrics(conn, refs)
            _seed_reports_and_actions(conn, refs, sample_review_id)
            _seed_notifications_and_audits(conn, refs)
            return {
                "users": int(conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]),
                "groups": int(conn.execute("SELECT COUNT(*) FROM study_groups").fetchone()[0]),
                "reports": int(conn.execute("SELECT COUNT(*) FROM reports").fetchone()[0]),
            }


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed full StudyConnect demo data (T-39).")
    parser.add_argument("--password", default=os.environ.get("DEMO_ACCOUNT_PASSWORD", ""))
    parser.add_argument("--invite-code", default=os.environ.get("DEMO_INVITE_CODE", "DEMOAI26"))
    parser.add_argument("--allow-remote-db", action="store_true", default=os.environ.get("ALLOW_REMOTE_DEMO_SEED", "").strip() == "1")
    args = parser.parse_args()
    if not args.password:
        raise SystemExit("Pass --password '<DemoPassword>' or set DEMO_ACCOUNT_PASSWORD env var.")
    summary = seed_full_data(args.password, allow_remote_db=bool(args.allow_remote_db), private_invite_code=args.invite_code)
    print(f"Seeded full data: users={summary['users']} groups={summary['groups']} reports={summary['reports']}")


if __name__ == "__main__":
    main()
