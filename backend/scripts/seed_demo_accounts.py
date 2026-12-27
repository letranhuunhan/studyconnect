import argparse
import os
from pathlib import Path
from urllib.parse import urlparse

import bcrypt
import psycopg

from app.config.env import settings

DEMO_USERS = [
    {
        "email": "schooladmin.demo@hcmus.edu.vn",
        "full_name": "Admin Trường Demo",
        "role": "SchoolAdmin",
        "dept_code": None,
        "student_code": None,
        "major": None,
        "cohort_year": None,
    },
    {
        "email": "deptadmin.cntt.demo@hcmus.edu.vn",
        "full_name": "Admin Khoa CNTT Demo",
        "role": "DepartmentAdmin",
        "dept_code": "CNTT",
        "student_code": None,
        "major": None,
        "cohort_year": None,
    },
    {
        "email": "deptadmin.toan.demo@hcmus.edu.vn",
        "full_name": "Admin Khoa Toán Demo",
        "role": "DepartmentAdmin",
        "dept_code": "TOAN",
        "student_code": None,
        "major": None,
        "cohort_year": None,
    },
    {
        "email": "moderator.demo@hcmus.edu.vn",
        "full_name": "Kiểm Duyệt Viên Demo",
        "role": "Moderator",
        "dept_code": None,
        "assigned_category": None,
        "student_code": None,
        "major": None,
        "cohort_year": None,
    },
    {
        "email": "moderator.cntt.demo@hcmus.edu.vn",
        "full_name": "Kiểm Duyệt Viên Khoa CNTT Demo",
        "role": "Moderator",
        "dept_code": "CNTT",
        "assigned_category": None,
        "student_code": None,
        "major": None,
        "cohort_year": None,
    },
    {
        "email": "student1.demo@student.hcmus.edu.vn",
        "full_name": "Nguyễn Minh Anh (Demo)",
        "role": "Student",
        "dept_code": "CNTT",
        "student_code": "23120001",
        "major": "Kỹ thuật Phần mềm",
        "cohort_year": 2023,
    },
    {
        "email": "student2.demo@student.hcmus.edu.vn",
        "full_name": "Trần Quốc Bảo (Demo)",
        "role": "Student",
        "dept_code": "CNTT",
        "student_code": "23120002",
        "major": "Khoa học Máy tính",
        "cohort_year": 2023,
    },
    {
        "email": "student3.demo@student.hcmus.edu.vn",
        "full_name": "Lê Thảo Vy (Demo)",
        "role": "Student",
        "dept_code": "TOAN",
        "student_code": "24110003",
        "major": "Khoa học Dữ liệu",
        "cohort_year": 2024,
    },
]


def _is_local_database_url(db_url: str) -> bool:
    try:
        host = (urlparse(db_url).hostname or "").strip().lower()
    except ValueError:
        return False
    return host in {"localhost", "127.0.0.1", "::1"}


def seed_demo_accounts(
    raw_password: str,
    *,
    allow_remote_db: bool = False,
) -> list[tuple[str, str, str]]:
    if settings.app_env == "production":
        raise RuntimeError("Refusing to seed demo accounts when APP_ENV=production.")
    if not allow_remote_db and not _is_local_database_url(settings.database_url):
        raise RuntimeError(
            "DATABASE_URL points to a remote database. Pass --allow-remote-db (and use a strong unique password) to confirm seeding demo accounts."
        )
    if len(raw_password.encode("utf-8")) < 8 or len(raw_password.encode("utf-8")) > 72:
        raise ValueError("Demo password must be 8..72 UTF-8 bytes.")

    password_hash = bcrypt.hashpw(
        raw_password.encode("utf-8"),
        bcrypt.gensalt(rounds=settings.bcrypt_rounds),
    ).decode("utf-8")

    seed_dept_sql = (
        Path(__file__).resolve().parents[1] / "migrations" / "002_seed_departments.sql"
    ).read_text(encoding="utf-8")

    results: list[tuple[str, str, str]] = []
    with psycopg.connect(settings.database_url) as conn:
        with conn.transaction():
            conn.execute(seed_dept_sql)
            dept_rows = conn.execute(
                "SELECT code, department_id::text FROM departments"
            ).fetchall()
            dept_map = {row[0]: row[1] for row in dept_rows}

            for item in DEMO_USERS:
                dept_id = dept_map.get(item["dept_code"]) if item["dept_code"] else None
                user_row = conn.execute(
                    """
                    INSERT INTO users (email, password_hash, full_name, status, otp_locked_until)
                    VALUES (%s, %s, %s, 'Active'::account_status, NULL)
                    ON CONFLICT (email) DO UPDATE
                    SET password_hash = EXCLUDED.password_hash,
                        full_name = EXCLUDED.full_name,
                        status = 'Active'::account_status,
                        otp_locked_until = NULL,
                        updated_at = NOW()
                    RETURNING user_id::text
                    """,
                    (item["email"], password_hash, item["full_name"]),
                ).fetchone()
                user_id = str(user_row[0])

                role = item["role"]
                role_dept = (
                    dept_id if role in ("DepartmentAdmin", "Moderator") else None
                )
                assigned_category = (
                    item.get("assigned_category") if role == "Moderator" else None
                )
                conn.execute(
                    """
                    INSERT INTO user_role_assignments (
                        user_id, role, department_id, assigned_category
                    )
                    SELECT %s::uuid, %s::system_role_type, %s::uuid, %s
                    WHERE NOT EXISTS (
                        SELECT 1
                        FROM user_role_assignments
                        WHERE user_id = %s::uuid
                          AND role = %s::system_role_type
                          AND department_id IS NOT DISTINCT FROM %s::uuid
                          AND assigned_category IS NOT DISTINCT FROM %s
                    )
                    """,
                    (
                        user_id,
                        role,
                        role_dept,
                        assigned_category,
                        user_id,
                        role,
                        role_dept,
                        assigned_category,
                    ),
                )

                if role == "Student":
                    conn.execute(
                        """
                        INSERT INTO student_profiles (
                            user_id, student_code, department_id, major, cohort_year
                        )
                        VALUES (%s::uuid, %s, %s::uuid, %s, %s)
                        ON CONFLICT (user_id) DO UPDATE
                        SET department_id = COALESCE(student_profiles.department_id, EXCLUDED.department_id),
                            major = COALESCE(student_profiles.major, EXCLUDED.major),
                            cohort_year = COALESCE(student_profiles.cohort_year, EXCLUDED.cohort_year),
                            updated_at = NOW()
                        """,
                        (
                            user_id,
                            item["student_code"],
                            dept_id,
                            item["major"],
                            item["cohort_year"],
                        ),
                    )

                results.append((item["email"], role, item["dept_code"] or "ALL"))

    return results


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed demo accounts for StudyConnect.")
    parser.add_argument(
        "--password",
        default=os.environ.get("DEMO_ACCOUNT_PASSWORD", ""),
        help="Password for all seeded demo accounts (or set DEMO_ACCOUNT_PASSWORD).",
    )
    parser.add_argument(
        "--allow-remote-db",
        action="store_true",
        default=os.environ.get("ALLOW_REMOTE_DEMO_SEED", "").strip() == "1",
        help="Confirm seeding demo accounts when DATABASE_URL points to a remote host.",
    )
    args = parser.parse_args()
    if not args.password:
        raise SystemExit(
            "Please pass --password '<DemoPassword>' or set DEMO_ACCOUNT_PASSWORD env var."
        )

    created = seed_demo_accounts(
        args.password,
        allow_remote_db=bool(args.allow_remote_db),
    )
    for email, role, scope in created:
        print(f"Seeded {email} | role={role} | scope={scope}")


if __name__ == "__main__":
    main()

