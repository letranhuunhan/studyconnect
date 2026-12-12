from datetime import datetime
from uuid import UUID

from psycopg import errors as pg_errors
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from app.exceptions import AppError
from app.modules.students.schemas import StudentProfileUpdateRequest

DEFAULT_PRIVACY_SETTINGS: dict[str, bool] = {
    "show_student_code": False,
    "show_bio": True,
}


def _merge_privacy_settings(raw: object) -> dict[str, bool]:
    merged = dict(DEFAULT_PRIVACY_SETTINGS)
    if isinstance(raw, dict):
        if "show_student_code" in raw:
            merged["show_student_code"] = bool(raw["show_student_code"])
        elif "showStudentCode" in raw:
            merged["show_student_code"] = bool(raw["showStudentCode"])
        if "show_bio" in raw:
            merged["show_bio"] = bool(raw["show_bio"])
        elif "showBio" in raw:
            merged["show_bio"] = bool(raw["showBio"])
    return merged


def _serialize_privacy_settings(raw: object) -> dict[str, bool]:
    """Chuyển key privacy_settings từ snake_case (DB) sang camelCase cho FE (T-08)."""
    merged = _merge_privacy_settings(raw)
    return {
        "showStudentCode": merged["show_student_code"],
        "showBio": merged["show_bio"],
    }


def _format_profile_row(
    *,
    user_id: object,
    email: str,
    full_name: str,
    avatar_url: str | None,
    student_code: str | None,
    department_id: object | None,
    major: str | None,
    cohort_year: int | None,
    bio: str | None,
    privacy_settings: object,
    updated_at: datetime | None,
) -> dict[str, object]:
    """Chuẩn hóa dữ liệu hồ sơ sinh viên trả về cho Frontend (T-08)."""
    return {
        "userId": str(user_id),
        "email": email,
        "fullName": full_name,
        "avatarUrl": avatar_url,
        "studentCode": student_code,
        "departmentId": str(department_id) if department_id is not None else None,
        "major": major,
        "cohortYear": cohort_year,
        "bio": bio,
        "privacySettings": _serialize_privacy_settings(privacy_settings),
        "updatedAt": updated_at.isoformat() if updated_at is not None else None,
    }


def get_profile_by_id(pool: ConnectionPool, student_id: UUID) -> dict[str, object]:
    """
    [SRS/FR-PROFILE-01..04, OPEN-10] Lấy thông tin hồ sơ sinh viên từ PostgreSQL
    (kết hợp bảng users và student_profiles).
    """
    with pool.connection() as connection:
        row = connection.execute(
            """
            SELECT
                u.user_id,
                u.email,
                u.full_name,
                u.avatar_url,
                sp.student_code,
                sp.department_id,
                sp.major,
                sp.cohort_year,
                sp.bio,
                sp.privacy_settings,
                COALESCE(sp.updated_at, u.updated_at) AS updated_at
            FROM users u
            LEFT JOIN student_profiles sp ON sp.user_id = u.user_id
            WHERE u.user_id = %s
            """,
            (student_id,),
        ).fetchone()

    if row is None:
        raise AppError(
            404,
            "STUDENT_NOT_FOUND",
            "Không tìm thấy hồ sơ sinh viên.",
        )

    return _format_profile_row(
        user_id=row[0],
        email=row[1],
        full_name=row[2],
        avatar_url=row[3],
        student_code=row[4],
        department_id=row[5],
        major=row[6],
        cohort_year=row[7],
        bio=row[8],
        privacy_settings=row[9],
        updated_at=row[10],
    )


def update_profile_by_id(
    pool: ConnectionPool,
    student_id: UUID,
    payload: StudentProfileUpdateRequest,
) -> dict[str, object]:
    """
    [SRS/FR-PROFILE-01..04, OPEN-10] Cập nhật hồ sơ sinh viên trong PostgreSQL
    (users + student_profiles), bắt lỗi trùng MSSV (409) và sai department_id (400).
    """
    fields_set = payload.model_fields_set

    try:
        with pool.connection() as connection:
            with connection.transaction():
                user_row = connection.execute(
                    """
                    SELECT user_id, email, avatar_url
                    FROM users
                    WHERE user_id = %s
                    FOR UPDATE
                    """,
                    (student_id,),
                ).fetchone()

                if user_row is None:
                    raise AppError(
                        404,
                        "STUDENT_NOT_FOUND",
                        "Không tìm thấy hồ sơ sinh viên.",
                    )

                existing_profile = connection.execute(
                    """
                    SELECT student_code, department_id, major, cohort_year, bio, privacy_settings
                    FROM student_profiles
                    WHERE user_id = %s
                    FOR UPDATE
                    """,
                    (student_id,),
                ).fetchone()

                next_avatar_url = (
                    payload.avatar_url
                    if "avatar_url" in fields_set
                    else user_row[2]
                )
                next_student_code = (
                    payload.student_code
                    if "student_code" in fields_set
                    else (existing_profile[0] if existing_profile else None)
                )
                next_department_id = (
                    payload.department_id
                    if "department_id" in fields_set
                    else (existing_profile[1] if existing_profile else None)
                )
                next_major = (
                    payload.major
                    if "major" in fields_set
                    else (existing_profile[2] if existing_profile else None)
                )
                next_cohort_year = (
                    payload.cohort_year
                    if "cohort_year" in fields_set
                    else (existing_profile[3] if existing_profile else None)
                )
                next_bio = (
                    payload.bio
                    if "bio" in fields_set
                    else (existing_profile[4] if existing_profile else None)
                )
                next_privacy = _merge_privacy_settings(
                    existing_profile[5] if existing_profile else None
                )
                if "privacy_settings" in fields_set and payload.privacy_settings is not None:
                    privacy_fields_set = payload.privacy_settings.model_fields_set
                    if "show_student_code" in privacy_fields_set:
                        next_privacy["show_student_code"] = (
                            payload.privacy_settings.show_student_code
                        )
                    if "show_bio" in privacy_fields_set:
                        next_privacy["show_bio"] = payload.privacy_settings.show_bio

                connection.execute(
                    """
                    UPDATE users
                    SET full_name = %s,
                        avatar_url = %s,
                        updated_at = NOW()
                    WHERE user_id = %s
                    """,
                    (payload.full_name, next_avatar_url, student_id),
                )

                upserted = connection.execute(
                    """
                    INSERT INTO student_profiles (
                        user_id,
                        student_code,
                        department_id,
                        major,
                        cohort_year,
                        bio,
                        privacy_settings,
                        updated_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, NOW())
                    ON CONFLICT (user_id) DO UPDATE SET
                        student_code = EXCLUDED.student_code,
                        department_id = EXCLUDED.department_id,
                        major = EXCLUDED.major,
                        cohort_year = EXCLUDED.cohort_year,
                        bio = EXCLUDED.bio,
                        privacy_settings = EXCLUDED.privacy_settings,
                        updated_at = NOW()
                    RETURNING updated_at
                    """,
                    (
                        student_id,
                        next_student_code,
                        next_department_id,
                        next_major,
                        next_cohort_year,
                        next_bio,
                        Jsonb(next_privacy),
                    ),
                ).fetchone()

    except pg_errors.UniqueViolation as exc:
        raise AppError(
            409,
            "STUDENT_CODE_ALREADY_EXISTS",
            "Mã số sinh viên đã tồn tại.",
        ) from exc
    except pg_errors.ForeignKeyViolation as exc:
        raise AppError(
            400,
            "INVALID_DEPARTMENT",
            "Khoa/Bộ môn (department_id) không tồn tại.",
        ) from exc

    return _format_profile_row(
        user_id=user_row[0],
        email=user_row[1],
        full_name=payload.full_name,
        avatar_url=next_avatar_url,
        student_code=next_student_code,
        department_id=next_department_id,
        major=next_major,
        cohort_year=next_cohort_year,
        bio=next_bio,
        privacy_settings=next_privacy,
        updated_at=upserted[0] if upserted is not None else None,
    )
