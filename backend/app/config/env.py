from typing import Literal

from pydantic import AliasChoices, Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: Literal["development", "test", "production"] = "development"
    port: int = Field(default=8000, ge=1, le=65535)
    database_url: str = Field(min_length=1)
    db_optional_on_startup: bool = False
    allowed_email_domains_fallback: str | None = None
    jwt_secret: str | None = Field(default=None)
    allow_dev_user_header: bool | None = None
    otp_ttl_minutes: int = Field(default=2, ge=1, le=60)
    otp_max_attempts: int = Field(default=5, ge=1, le=10)
    otp_lockout_minutes: int = Field(default=5, ge=1, le=60)
    otp_resend_max_per_hour: int = Field(default=5, ge=1, le=20)
    otp_resend_cooldown_seconds: int = Field(default=60, ge=0, le=3600)
    bcrypt_rounds: int = Field(default=12, ge=10, le=14)
    otp_delivery: Literal["console", "smtp"] | None = None
    smtp_host: str | None = None
    smtp_port: int = Field(default=587, gt=0)
    smtp_secure: bool = False
    smtp_user: str | None = None
    smtp_password: str | None = None
    smtp_from: str | None = None

    # Cấu hình JWT (FR-AUTH-04)
    jwt_secret_key: str = Field(min_length=32)
    jwt_algorithm: Literal["HS256", "HS384", "HS512"] = "HS256"
    jwt_expire_minutes: int = Field(default=60, ge=1, le=43200)

    # Cấu hình TV-07: CORS và Cloudinary
    cors_origin: str = "http://localhost:5173,http://127.0.0.1:5173"
    cloudinary_cloud_name: str = ""
    cloudinary_api_key: str = ""
    cloudinary_api_secret: str = ""
    cloudinary_folder: str = "studyconnect/uploads"

    # Cấu hình TV-09 (T-19): Cron job quét Waitlist quá hạn 24h
    waitlist_cron_enabled: bool = True
    waitlist_cron_interval_seconds: int = Field(default=60, ge=5, le=86400)


    # Cấu hình TV-05 (T-35): Cron vòng đời phòng (cảnh báo 14 ngày, Archived sau +7 ngày)
    room_lifecycle_cron_enabled: bool = True
    room_lifecycle_cron_interval_seconds: int = Field(default=3600, ge=5, le=86400)

    # Cấu hình TV-03 (T-23 & T-33): Đánh giá đóng góp 50/50, chống trả đũa & giới hạn gửi báo cáo
    review_cooldown_days: int = Field(default=7, ge=1, le=90)
    review_min_membership_hours: int = Field(default=0, ge=0, le=720)
    review_max_per_minute: int = Field(default=5, ge=1, le=60)
    review_min_count_to_show_feedback: int = Field(default=1, ge=1, le=10)
    review_unreviewed_uses_system_score: bool = False
    report_max_per_minute: int = Field(default=5, ge=1, le=60)

    @model_validator(mode="after")
    def validate_runtime_settings(self) -> "Settings":
        if self.jwt_secret is not None:
            self.jwt_secret = self.jwt_secret.strip() or None

        # [NFR-SEC-02] Tắt tuyệt đối fallback header X-User-Id ở development & production
        # để chống giả mạo Admin; chỉ cho phép khi APP_ENV=test phục vụ unit test.
        if self.allow_dev_user_header is None:
            self.allow_dev_user_header = self.app_env == "test"

        if self.app_env != "test" and self.allow_dev_user_header:
            raise ValueError(
                "ALLOW_DEV_USER_HEADER is only allowed when APP_ENV=test"
            )

        if self.app_env == "production" and "jwt_secret" in self.model_fields_set:
            if not self.jwt_secret or len(self.jwt_secret.encode("utf-8")) < 32:
                raise ValueError("JWT_SECRET (>= 32 bytes) is required in production")

        if self.otp_delivery is None:
            self.otp_delivery = "smtp" if self.app_env == "production" else "console"

        if self.app_env == "production" and self.otp_delivery == "console":
            raise ValueError("OTP_DELIVERY=console is not allowed in production")

        if self.otp_delivery == "smtp" and (not self.smtp_host or not self.smtp_from):
            raise ValueError("SMTP_HOST and SMTP_FROM are required when OTP_DELIVERY=smtp")

        if self.otp_delivery == "smtp" and bool(self.smtp_user) != bool(self.smtp_password):
            raise ValueError("SMTP_USER and SMTP_PASSWORD must either both be set or both be empty")

        cors_items = [origin.strip() for origin in self.cors_origin.split(",") if origin.strip()]
        if self.app_env == "production" and "*" in cors_items:
            raise ValueError("CORS_ORIGIN containing '*' is not allowed in production")

        cleaned_secret = self.jwt_secret_key.strip()
        if len(cleaned_secret) < 32 or cleaned_secret.startswith("replace-with-"):
            raise ValueError(
                "JWT_SECRET_KEY must be at least 32 non-whitespace characters and not a placeholder"
            )

        return self

    def get_cors_origins(self) -> list[str]:
        """Chuẩn hóa danh sách origin cho FastAPI CORS và Socket.IO."""
        origins = [origin.strip() for origin in self.cors_origin.strip().split(",") if origin.strip()]
        if "*" in origins:
            return ["*"]
        return origins or ["http://localhost:5173"]


settings = Settings()
