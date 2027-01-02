from datetime import datetime
from uuid import UUID

from psycopg import errors as pg_errors
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from app.exceptions import AppError
from app.modules.students.schemas import (
    PrivacySettingsUpdateRequest,
    StudentProfileUpdateRequest,
)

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


def _derive_contribution_label(avg_score: float | None) -> str:
    if avg_score is None:
        return "Chưa có đánh giá"
    if avg_score >= 4.5:
        return "Xuất sắc"
    if avg_score >= 3.5:
        return "Tích cực"
    if avg_score >= 2.5:
        return "Đóng góp tốt"
    return "Cần cố gắng"


def _format_profile_row(
    *,
    user_id: object,
    email: str,
    full_name: str,
    avatar_url: str | None,
    student_code: str | None,
    department_id: object | None,
    department_name: str | None = None,
    major: str | None,
    cohort_year: int | None,
    bio: str | None,
    privacy_settings: object,
    updated_at: datetime | None,
    avg_contribution_score: float | None = None,
    is_owner_or_admin: bool = True,
) -> dict[str, object]:
    """Chuẩn hóa dữ liệu hồ sơ sinh viên trả về cho Frontend (T-08) kèm lọc quyền riêng tư (FR-PROFILE-03, NFR-SEC-04)."""
    merged_privacy = _merge_privacy_settings(privacy_settings)
    base: dict[str, object] = {
        "userId": str(user_id),
        "fullName": full_name,
        "avatarUrl": avatar_url,
        "departmentId": str(department_id) if department_id is not None else None,
        "departmentName": department_name,
        "major": major,
        "cohortYear": cohort_year,
        "contributionLabel": _derive_contribution_label(avg_contribution_score),
        "averageContributionScore": (
            round(float(avg_contribution_score), 2)
            if avg_contribution_score is not None
            else None
        ),
        "updatedAt": updated_at.isoformat() if updated_at is not None else None,
    }
    if is_owner_or_admin:
        base["email"] = email
        base["studentCode"] = student_code
        base["bio"] = bio
        base["privacySettings"] = _serialize_privacy_settings(merged_privacy)
        return base

    # [FR-PROFILE-03, NFR-SEC-04] Người xem khác: không lộ email cá nhân; ẩn MSSV / bio theo privacy_settings
    if merged_privacy["show_student_code"]:
        base["studentCode"] = student_code
    if merged_privacy["show_bio"]:
        base["bio"] = bio
    return base


def get_profile_by_id(
    pool: ConnectionPool,
    student_id: UUID,
    *,
    viewer_id: UUID | str | None = None,
    viewer_role: str | None = None,
) -> dict[str, object]:
    """
    [SRS/FR-PROFILE-01..04, OPEN-10, NFR-SEC-04] Lấy thông tin hồ sơ sinh viên từ PostgreSQL
    (kết hợp bảng users, student_profiles và departments), áp dụng lọc quyền riêng tư theo người xem.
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
                COALESCE(sp.updated_at, u.updated_at) AS updated_at,
                d.name AS department_name
            FROM users u
            LEFT JOIN student_profiles sp ON sp.user_id = u.user_id
            LEFT JOIN departments d ON d.department_id = sp.department_id
            WHERE u.user_id = %s
            """,
            (student_id,),
        ).fetchone()

        contrib_row = connection.execute(
            """
            SELECT AVG(final_score)::float
            FROM contribution_metrics
            WHERE user_id = %s
            """,
            (student_id,),
        ).fetchone()
        avg_score = (
            float(contrib_row[0])
            if contrib_row is not None and contrib_row[0] is not None
            else None
        )

    if row is None:
        raise AppError(
            404,
            "STUDENT_NOT_FOUND",
            "Không tìm thấy hồ sơ sinh viên.",
        )

    # [NFR-SEC-04] Fail-closed: khi không truyền viewer_id thì mặc định coi là người xem bên ngoài
    is_owner_or_admin = (
        (viewer_id is not None and str(viewer_id) == str(student_id))
        or viewer_role == "SchoolAdmin"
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
        department_name=row[11] if len(row) > 11 else None,
        avg_contribution_score=avg_score,
        is_owner_or_admin=is_owner_or_admin,
    )


def update_privacy_by_id(
    pool: ConnectionPool,
    student_id: UUID,
    payload: PrivacySettingsUpdateRequest,
) -> dict[str, bool]:
    """[SRS/FR-PROFILE-03..04] Cập nhật riêng thiết lập ẩn/hiện quyền riêng tư của sinh viên."""
    with pool.connection() as connection:
        with connection.transaction():
            user_row = connection.execute(
                "SELECT user_id FROM users WHERE user_id = %s FOR UPDATE",
                (student_id,),
            ).fetchone()
            if user_row is None:
                raise AppError(404, "STUDENT_NOT_FOUND", "Không tìm thấy hồ sơ sinh viên.")

            existing_profile = connection.execute(
                "SELECT privacy_settings FROM student_profiles WHERE user_id = %s FOR UPDATE",
                (student_id,),
            ).fetchone()
            next_privacy = _merge_privacy_settings(
                existing_profile[0] if existing_profile else None
            )

            if payload.privacy_settings is not None:
                ps_fields = payload.privacy_settings.model_fields_set
                if "show_student_code" in ps_fields:
                    next_privacy["show_student_code"] = payload.privacy_settings.show_student_code
                if "show_bio" in ps_fields:
                    next_privacy["show_bio"] = payload.privacy_settings.show_bio
            if payload.show_student_code is not None:
                next_privacy["show_student_code"] = payload.show_student_code
            if payload.show_bio is not None:
                next_privacy["show_bio"] = payload.show_bio

            connection.execute(
                """
                INSERT INTO student_profiles (user_id, privacy_settings, updated_at)
                VALUES (%s, %s, NOW())
                ON CONFLICT (user_id) DO UPDATE SET
                    privacy_settings = EXCLUDED.privacy_settings,
                    updated_at = NOW()
                """,
                (student_id, Jsonb(next_privacy)),
            )

    return _serialize_privacy_settings(next_privacy)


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
