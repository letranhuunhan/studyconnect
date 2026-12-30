from collections.abc import Iterator
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from urllib.parse import urlparse, urlunparse
import uuid

import bcrypt
import psycopg
import pytest

from app.config.env import settings

BACKEND_DIR = Path(__file__).resolve().parents[1]
MIGRATIONS_DIR = BACKEND_DIR / "migrations"
MIGRATION_004 = MIGRATIONS_DIR / "004_performance_indexes.sql"

EXPECTED_INDEXES = {
    "idx_availability_group_user",
    "idx_availability_group_day_time",
    "idx_meetings_group_active",
    "idx_group_files_group_active",
    "idx_group_files_group_owner",
    "idx_download_requests_file_req",
    "idx_join_requests_waitlist_expiring",
    "idx_member_reviews_group_reviewee",
    "idx_group_messages_group_sender_time",
    "idx_notifications_user_created",
    "idx_reports_reporter_created",
    "idx_audit_logs_created_at",
    "idx_audit_logs_entity",
    "idx_moderation_actions_report",
}


def _replace_db_name(db_url: str, new_db_name: str) -> str:
    parsed = urlparse(db_url.strip())
    scheme = "postgresql" if parsed.scheme.lower().startswith("postgres") else parsed.scheme
    return urlunparse(parsed._replace(scheme=scheme, path=f"/{new_db_name}"))


def _snapshot_table_counts(db_url: str) -> dict[str, int]:
    with psycopg.connect(db_url) as conn:
        tables = [
            row[0]
            for row in conn.execute(
                """
                SELECT table_name
                FROM information_schema.tables
                WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
                ORDER BY table_name
                """
            ).fetchall()
        ]
        return {
            table: int(conn.execute(f"SELECT COUNT(*) FROM public.{table}").fetchone()[0])
            for table in tables
        }


def _apply_base_schema(db_url: str) -> None:
    with psycopg.connect(db_url) as conn:
        with conn.transaction():
            for name in ("001_init_schema.sql", "002_seed_departments.sql", "003_add_otp_lockout.sql"):
                conn.execute((MIGRATIONS_DIR / name).read_text(encoding="utf-8"))


@pytest.fixture
def isolated_db_url(monkeypatch: pytest.MonkeyPatch) -> Iterator[str]:
    """Tạo DB tạm sạch từ migration 001..003 để test T-39 không bao giờ đụng DB local .env."""
    host = (urlparse(settings.database_url).hostname or "").lower()
    if host not in {"localhost", "127.0.0.1", "::1"}:
        pytest.skip("Bỏ qua test seed/backup phá hủy dữ liệu khi DATABASE_URL trỏ tới DB từ xa.")
    temp_db = f"studyconnect_t39_{uuid.uuid4().hex[:8]}"
    admin_url = _replace_db_name(settings.database_url, "postgres")
    temp_url = _replace_db_name(settings.database_url, temp_db)
    with psycopg.connect(admin_url, autocommit=True) as admin_conn:
        admin_conn.execute(f'CREATE DATABASE "{temp_db}"')
    try:
        _apply_base_schema(temp_url)
        monkeypatch.setattr(settings, "database_url", temp_url)
        yield temp_url
    finally:
        with psycopg.connect(admin_url, autocommit=True) as admin_conn:
            admin_conn.execute(f'DROP DATABASE IF EXISTS "{temp_db}" WITH (FORCE)')


def test_migration_004_indexes_idempotent_and_valid(isolated_db_url: str) -> None:
    assert MIGRATION_004.exists()
    sql_text = MIGRATION_004.read_text(encoding="utf-8")

    with psycopg.connect(isolated_db_url) as conn:
        with conn.transaction():
            conn.execute(sql_text)
            conn.execute(sql_text)

        rows = conn.execute(
            """
            SELECT c.relname, i.indisvalid
            FROM pg_index i
            JOIN pg_class c ON c.oid = i.indexrelid
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public' AND c.relname = ANY(%s)
            """,
            (sorted(EXPECTED_INDEXES),),
        ).fetchall()
        found = {name: bool(valid) for name, valid in rows}
        assert set(found.keys()) == EXPECTED_INDEXES
        assert all(found.values())

        with conn.transaction(force_rollback=True):
            tmp_dept, tmp_user, tmp_grp = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
            conn.execute("INSERT INTO departments (department_id, code, name) VALUES (%s, %s, 'Tmp')", (tmp_dept, f"EX_{tmp_dept[:6]}"))
            conn.execute("INSERT INTO users (user_id, email, password_hash, full_name, status) VALUES (%s, %s, 'h', 'Tmp', 'Active')", (tmp_user, f"ex_{tmp_user[:6]}@student.hcmus.edu.vn"))
            conn.execute("INSERT INTO study_groups (group_id, name, subject_name, group_type, department_id, purpose, purpose_committed, privacy, max_members, status, created_by) VALUES (%s, 'Tmp', 'S', 'T', %s, 'P', TRUE, 'Public', 10, 'Full', %s)", (tmp_grp, tmp_dept, tmp_user))
            with conn.cursor() as cur:
                cur.executemany(
                    "INSERT INTO join_requests (group_id, user_id, status, offer_expires_at) VALUES (%s, %s, %s, %s)",
                    [(tmp_grp, tmp_user, "Approved", None)] * 300
                    + [(tmp_grp, tmp_user, "Waitlisted", None)] * 200
                    + [(tmp_grp, tmp_user, "Waitlisted", "2020-01-01T00:00:00Z")],
                )
            conn.execute("ANALYZE join_requests")
            plan_waitlist = "\n".join(
                r[0]
                for r in conn.execute(
                    "EXPLAIN SELECT group_id FROM join_requests WHERE status = 'Waitlisted' AND offer_expires_at IS NOT NULL AND offer_expires_at <= NOW()"
                ).fetchall()
            )
            assert "idx_join_requests_waitlist_expiring" in plan_waitlist

            conn.execute("SET LOCAL enable_seqscan = off")
            plan_meeting = "\n".join(
                r[0]
                for r in conn.execute(
                    "EXPLAIN SELECT meeting_id FROM simulated_meetings WHERE group_id = %s::uuid AND status = 'In Progress'::meeting_status ORDER BY started_at DESC, meeting_id DESC LIMIT 1",
                    (str(uuid.uuid4()),),
                ).fetchall()
            )
            assert "idx_meetings_group_active" in plan_meeting


def test_seed_full_data_idempotent_and_covers_all_states(
    isolated_db_url: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from scripts.seed_full_data import seed_full_data

    monkeypatch.setattr(settings, "review_unreviewed_uses_system_score", False)
    # Guard production & remote DB
    monkeypatch.setattr(settings, "app_env", "production")
    with pytest.raises(RuntimeError, match="production"):
        seed_full_data("StrongDemo@2026")
    monkeypatch.setattr(settings, "app_env", "development")

    monkeypatch.setattr(settings, "database_url", "postgresql://u:p@db.example.com:5432/app")
    with pytest.raises(RuntimeError, match="remote"):
        seed_full_data("StrongDemo@2026", allow_remote_db=False)
    monkeypatch.setattr(settings, "database_url", isolated_db_url)

    summary1 = seed_full_data("StrongDemo@2026", private_invite_code="CODE_ONE")
    counts1 = _snapshot_table_counts(isolated_db_url)
    summary2 = seed_full_data("StrongDemo@2026", private_invite_code="CODE_TWO")
    counts2 = _snapshot_table_counts(isolated_db_url)

    assert counts1 == counts2
    assert summary1["groups"] == summary2["groups"]

    with psycopg.connect(isolated_db_url) as conn:
        # Đảm bảo re-seed với --invite-code mới cập nhật thật invite_code_hash
        inv_hash = conn.execute("SELECT invite_code_hash FROM study_groups WHERE privacy = 'Private'").fetchone()[0]
        assert bcrypt.checkpw(b"CODE_TWO", inv_hash.encode("utf-8"))

        assert {"SchoolAdmin", "DepartmentAdmin", "Moderator", "Student"} <= {
            r[0] for r in conn.execute("SELECT DISTINCT role::text FROM user_role_assignments").fetchall()
        }
        assert {"Active", "Pending Verification", "Temporarily Suspended", "Disabled"} <= {
            r[0] for r in conn.execute("SELECT DISTINCT status::text FROM users").fetchall()
        }
        assert {"Pending Approval", "Active", "Full", "Locked", "Archived", "Rejected"} <= {
            r[0] for r in conn.execute("SELECT DISTINCT status::text FROM study_groups").fetchall()
        }
        # Mọi phòng đều có major phục vụ lọc ?major=
        assert conn.execute("SELECT COUNT(*) FROM study_groups WHERE major IS NULL").fetchone()[0] == 0

        # Phòng Full không vượt sức chứa (active_members + active_offers == max_members)
        for max_m, active_m, offers_m in conn.execute(
            """
            SELECT sg.max_members,
                (SELECT COUNT(*) FROM group_memberships gm WHERE gm.group_id = sg.group_id AND gm.is_active = TRUE),
                (SELECT COUNT(*) FROM join_requests jr WHERE jr.group_id = sg.group_id AND jr.status = 'Waitlisted' AND jr.slot_offered_at IS NOT NULL AND jr.offer_expires_at > NOW())
            FROM study_groups sg WHERE sg.status = 'Full'
            """
        ).fetchall():
            assert active_m + offers_m == max_m

        assert {"New", "In Review", "Escalated", "Resolved", "Rejected"} <= {
            r[0] for r in conn.execute("SELECT DISTINCT status::text FROM reports").fetchall()
        }
        assert {"CLAIM", "ESCALATE", "RESOLVE", "REJECT"} <= {
            r[0] for r in conn.execute("SELECT DISTINCT action_type FROM moderation_actions").fetchall()
        }
        assert conn.execute("SELECT COUNT(*) FROM group_messages WHERE is_deleted = TRUE AND LENGTH(content) > 0").fetchone()[0] >= 1

        # Kiểm chứng 50/50 Decimal ROUND_HALF_UP
        metric_rows = conn.execute("SELECT system_score, peer_score, final_score FROM contribution_metrics").fetchall()
        assert len(metric_rows) >= 3
        for sys_score, peer_score, final_score in metric_rows:
            expected_final = (Decimal("0.5") * Decimal(str(sys_score)) + Decimal("0.5") * Decimal(str(peer_score))).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            assert Decimal(str(final_score)) == expected_final

        # Vai trò nhóm & thành viên rời nhóm & BR-03 Leader cho phòng Pending Approval
        assert {"Leader", "ViceLeader", "Member"} <= {
            r[0] for r in conn.execute("SELECT DISTINCT group_role::text FROM group_memberships").fetchall()
        }
        assert conn.execute("SELECT COUNT(*) FROM group_memberships WHERE is_active = FALSE").fetchone()[0] >= 1
        assert conn.execute("SELECT COUNT(*) FROM study_groups sg LEFT JOIN group_memberships gm ON gm.group_id = sg.group_id AND gm.group_role = 'Leader' AND gm.is_active = TRUE WHERE sg.status = 'Pending Approval' AND gm.user_id IS NULL").fetchone()[0] == 0

        # Không có Review report mồ côi & notification link dùng /groups/ & không trùng NULL role
        assert conn.execute("SELECT COUNT(*) FROM reports r LEFT JOIN member_reviews mr ON mr.review_id = r.target_id WHERE r.target_type = 'Review' AND mr.review_id IS NULL").fetchone()[0] == 0
        assert conn.execute("SELECT COUNT(*) FROM notifications WHERE link_url IS NOT NULL AND link_url NOT LIKE '/groups/%'").fetchone()[0] == 0
        assert conn.execute("SELECT user_id, role, COUNT(*) FROM user_role_assignments WHERE department_id IS NULL GROUP BY user_id, role HAVING COUNT(*) > 1").fetchall() == []


def test_backup_checksum_and_restore_to_temp_db(
    isolated_db_url: str,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from scripts.db_backup_restore import (
        BackupOptions,
        RestoreOptions,
        backup_database,
        build_clean_libpq_dsn,
        restore_database,
    )
    from scripts.seed_full_data import seed_full_data

    seed_full_data("StrongDemo@2026")
    clean_dsn, pw = build_clean_libpq_dsn(
        "postgresql+psycopg://app_user:p%40ss%23word@localhost:5432/mydb?sslmode=require&connect_timeout=5"
    )
    assert pw == "p@ss#word" and "p%40ss" not in clean_dsn and "sslmode=require" in clean_dsn

    dump_file = tmp_path / "studyconnect_test.dump"
    backup_info = backup_database(isolated_db_url, dump_file, BackupOptions(schema="public"))
    original_bytes = dump_file.read_bytes()
    checksum_file = Path(backup_info["checksumFile"])

    # Nếu pg_dump lỗi không được xóa trắng bản backup hợp lệ cũ
    with pytest.raises(RuntimeError):
        backup_database(_replace_db_name(isolated_db_url, "nonexistent_db_t39_xyz"), dump_file)
    assert dump_file.read_bytes() == original_bytes

    # Guards cho restore
    with pytest.raises(ValueError, match="confirm_overwrite"):
        restore_database(isolated_db_url, dump_file, RestoreOptions(confirm_overwrite=False))
    with pytest.raises(RuntimeError, match="remote"):
        restore_database("postgresql://u:p@db.example.com:5432/app", dump_file, RestoreOptions(confirm_overwrite=True))
    monkeypatch.setattr(settings, "app_env", "production")
    with pytest.raises(RuntimeError, match="production"):
        restore_database(isolated_db_url, dump_file, RestoreOptions(confirm_overwrite=True))
    monkeypatch.setattr(settings, "app_env", "development")

    temp_db = f"studyconnect_restore_t39_{uuid.uuid4().hex[:8]}"
    admin_url = _replace_db_name(isolated_db_url, "postgres")
    temp_url = _replace_db_name(isolated_db_url, temp_db)
    with psycopg.connect(admin_url, autocommit=True) as admin_conn:
        admin_conn.execute(f'CREATE DATABASE "{temp_db}"')
    try:
        opts = RestoreOptions(confirm_overwrite=True, schema="public")
        # Restore vào DB trống hoàn toàn
        restore_database(temp_url, dump_file, opts)
        src_counts = _snapshot_table_counts(isolated_db_url)
        assert len(src_counts) >= 20
        assert _snapshot_table_counts(temp_url) == src_counts

        # Sửa dữ liệu rồi restore đè (--clean --if-exists --single-transaction)
        with psycopg.connect(temp_url) as tconn:
            with tconn.transaction():
                tconn.execute("DELETE FROM notifications")
        assert _snapshot_table_counts(temp_url)["notifications"] == 0
        restore_database(temp_url, dump_file, opts)
        assert _snapshot_table_counts(temp_url) == src_counts

        # Checksum hỏng / rỗng bị từ chối
        checksum_file.write_text("0" * 64 + "  studyconnect_test.dump\n", encoding="utf-8")
        with pytest.raises(ValueError, match="SHA-256"):
            restore_database(temp_url, dump_file, opts)
        checksum_file.write_text("   \n", encoding="utf-8")
        with pytest.raises(ValueError, match="SHA-256"):
            restore_database(temp_url, dump_file, opts)
    finally:
        with psycopg.connect(admin_url, autocommit=True) as admin_conn:
            admin_conn.execute(f'DROP DATABASE IF EXISTS "{temp_db}" WITH (FORCE)')
