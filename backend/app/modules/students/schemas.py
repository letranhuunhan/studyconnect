from typing import Annotated
from urllib.parse import urlparse
from uuid import UUID

from pydantic import AliasChoices, BaseModel, Field, field_validator


class PrivacySettingsSchema(BaseModel):
    """[SRS/FR-PROFILE-04] Thiết lập ẩn/hiện thông tin trên hồ sơ sinh viên."""

    show_student_code: bool = Field(
        default=False,
        validation_alias=AliasChoices("show_student_code", "showStudentCode"),
    )
    show_bio: bool = Field(
        default=True,
        validation_alias=AliasChoices("show_bio", "showBio"),
    )


class PrivacySettingsUpdateRequest(BaseModel):
    """[SRS/FR-PROFILE-03..04] Schema cập nhật riêng phần quyền riêng tư hồ sơ."""

    privacy_settings: PrivacySettingsSchema | None = Field(
        default=None,
        validation_alias=AliasChoices("privacy_settings", "privacySettings"),
    )
    show_student_code: bool | None = Field(
        default=None,
        validation_alias=AliasChoices("show_student_code", "showStudentCode"),
    )
    show_bio: bool | None = Field(
        default=None,
        validation_alias=AliasChoices("show_bio", "showBio"),
    )


class StudentProfileUpdateRequest(BaseModel):
    """[SRS/FR-PROFILE-01..04, OPEN-10] Schema cập nhật hồ sơ sinh viên khớp bảng users + student_profiles."""

    full_name: Annotated[
        str,
        Field(
            min_length=1,
            max_length=150,
            validation_alias=AliasChoices("full_name", "fullName"),
        ),
    ]
    student_code: Annotated[
        str | None,
        Field(
            default=None,
            max_length=30,
            validation_alias=AliasChoices("student_code", "studentCode"),
        ),
    ]
    department_id: Annotated[
        UUID | None,
        Field(
            default=None,
            validation_alias=AliasChoices("department_id", "departmentId"),
        ),
    ]
    major: Annotated[
        str | None,
        Field(
            default=None,
            max_length=150,
            validation_alias=AliasChoices("major",),
        ),
    ]
    cohort_year: Annotated[
        int | None,
        Field(
            default=None,
            ge=1990,
            le=2100,
            validation_alias=AliasChoices(
                "cohort_year",
                "cohortYear",
                "academic_year",
                "academicYear",
            ),
        ),
    ]
    bio: Annotated[
        str | None,
        Field(
            default=None,
            max_length=2000,
            validation_alias=AliasChoices("bio",),
        ),
    ]
    avatar_url: Annotated[
        str | None,
        Field(
            default=None,
            max_length=2048,
            validation_alias=AliasChoices("avatar_url", "avatarUrl"),
        ),
    ]
    privacy_settings: Annotated[
        PrivacySettingsSchema | None,
        Field(
            default=None,
            validation_alias=AliasChoices("privacy_settings", "privacySettings"),
        ),
    ]

    @field_validator("full_name", mode="before")
    @classmethod
    def validate_full_name(cls, value: object) -> str:
        """Không cho phép để trống họ tên sinh viên."""
        if not isinstance(value, str) or not value.strip():
            raise ValueError("Họ và tên (full_name) không được để trống.")
        return value.strip()

    @field_validator("student_code", "major", "bio", mode="before")
    @classmethod
    def normalize_optional_strings(cls, value: object) -> object:
        """Chuẩn hóa chuỗi rỗng/khoảng trắng về None để tránh đụng ràng buộc UNIQUE trong DB."""
        if value is None:
            return None
        if isinstance(value, str):
            cleaned = value.strip()
            return cleaned if cleaned else None
        return value

    @field_validator("department_id", mode="before")
    @classmethod
    def normalize_department_id(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @field_validator("cohort_year", mode="before")
    @classmethod
    def normalize_cohort_year(cls, value: object) -> object:
        if isinstance(value, bool):
            raise ValueError("Khóa học (cohort_year) phải là số nguyên.")
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @field_validator("avatar_url", mode="before")
    @classmethod
    def validate_avatar_url(cls, value: object) -> object:
        """Kiểm tra định dạng URL http/https hợp lệ nếu người dùng có truyền avatar_url."""
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("Đường dẫn ảnh đại diện (avatar_url) phải là chuỗi.")
        cleaned = value.strip()
        if not cleaned:
            return None
        parsed = urlparse(cleaned)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError(
                "Đường dẫn ảnh đại diện (avatar_url) phải là URL http/https hợp lệ."
            )
        return cleaned
