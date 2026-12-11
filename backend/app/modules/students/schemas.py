from typing import Annotated
from urllib.parse import urlparse

from pydantic import BaseModel, Field, field_validator


class StudentProfileUpdateRequest(BaseModel):
    fullName: Annotated[str, Field(min_length=1, max_length=150)]
    studentCode: str | None = None
    major: str | None = None
    academicYear: str | int | None = None
    bio: str | None = None
    avatarUrl: str | None = None
    skills: list[str] | None = None

    @field_validator("fullName", mode="before")
    @classmethod
    def validate_full_name(cls, value: object) -> str:
        """Không cho phép để trống họ tên sinh viên."""
        if not isinstance(value, str) or not value.strip():
            raise ValueError("Họ và tên (fullName) không được để trống.")
        return value.strip()

    @field_validator("studentCode", "major", "bio", mode="before")
    @classmethod
    def trim_optional_strings(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @field_validator("academicYear", mode="before")
    @classmethod
    def normalize_academic_year(cls, value: object) -> str | None:
        if value is None:
            return None
        if isinstance(value, (str, int)) and not isinstance(value, bool):
            return str(value).strip()
        raise ValueError("Khóa học (academicYear) phải là chuỗi hoặc số.")

    @field_validator("avatarUrl", mode="before")
    @classmethod
    def validate_avatar_url(cls, value: object) -> str | None:
        """Kiểm tra định dạng URL http/https hợp lệ nếu người dùng có truyền avatarUrl."""
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("Đường dẫn ảnh đại diện (avatarUrl) phải là chuỗi.")
        cleaned = value.strip()
        if not cleaned:
            return ""
        parsed = urlparse(cleaned)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError(
                "Đường dẫn ảnh đại diện (avatarUrl) phải là URL http/https hợp lệ."
            )
        return cleaned

    @field_validator("skills")
    @classmethod
    def validate_skills(cls, value: list[str] | None) -> list[str] | None:
        """Đảm bảo danh sách kỹ năng không chứa phần tử rỗng."""
        if value is None:
            return None
        cleaned_skills: list[str] = []
        for item in value:
            trimmed = item.strip()
            if not trimmed:
                raise ValueError("Mỗi kỹ năng trong skills phải là chuỗi không rỗng.")
            cleaned_skills.append(trimmed)
        return cleaned_skills
