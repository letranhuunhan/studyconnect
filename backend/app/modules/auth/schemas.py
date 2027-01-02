from typing import Annotated
from uuid import UUID

from pydantic import AliasChoices, BaseModel, EmailStr, Field, field_validator


class RegisterRequest(BaseModel):
    email: EmailStr
    full_name: Annotated[
        str,
        Field(
            min_length=1,
            max_length=150,
            validation_alias=AliasChoices("full_name", "fullName"),
        ),
    ]
    password: Annotated[str, Field(min_length=8, max_length=72)]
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
    major: Annotated[str | None, Field(default=None, max_length=150)]

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value

    @field_validator("full_name", mode="before")
    @classmethod
    def trim_full_name(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @field_validator("student_code", "major", mode="before")
    @classmethod
    def normalize_optional_text(cls, value: object) -> object:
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

    @field_validator("password")
    @classmethod
    def limit_password_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must not exceed 72 UTF-8 bytes")
        return value


class VerifyEmailRequest(BaseModel):
    email: EmailStr
    otp: Annotated[
        str,
        Field(
            pattern=r"^[0-9]{6}$",
            validation_alias=AliasChoices("otp", "otp_code"),
        ),
    ]

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value


class ResendOtpRequest(BaseModel):
    email: EmailStr

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=256)

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value


class ForgotPasswordRequest(BaseModel):
    email: EmailStr

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value


class ResetPasswordRequest(BaseModel):
    email: EmailStr
    otp: Annotated[
        str,
        Field(
            pattern=r"^[0-9]{6}$",
            validation_alias=AliasChoices("otp", "otp_code"),
        ),
    ]
    new_password: Annotated[
        str,
        Field(
            min_length=8,
            max_length=72,
            validation_alias=AliasChoices("new_password", "newPassword", "password"),
        ),
    ]

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value

    @field_validator("new_password")
    @classmethod
    def limit_new_password_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must not exceed 72 UTF-8 bytes")
        return value


class ChangePasswordRequest(BaseModel):
    current_password: Annotated[
        str,
        Field(
            min_length=1,
            max_length=256,
            validation_alias=AliasChoices("current_password", "currentPassword"),
        ),
    ]
    new_password: Annotated[
        str,
        Field(
            min_length=8,
            max_length=72,
            validation_alias=AliasChoices("new_password", "newPassword"),
        ),
    ]

    @field_validator("new_password")
    @classmethod
    def limit_changed_password_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must not exceed 72 UTF-8 bytes")
        return value
