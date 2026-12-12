from typing import Literal

from pydantic import Field, model_validator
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
    otp_ttl_minutes: int = Field(default=5, ge=1, le=60)
    otp_max_attempts: int = Field(default=5, ge=1, le=10)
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

    # Cấu hình TV-07: CORS và Cloudinary
    cors_origin: str = "http://localhost:5173,http://127.0.0.1:5173"
    cloudinary_cloud_name: str = ""
    cloudinary_api_key: str = ""
    cloudinary_api_secret: str = ""
    cloudinary_folder: str = "studyconnect/uploads"

    @model_validator(mode="after")
    def validate_email_delivery(self) -> "Settings":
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

        return self

    def get_cors_origins(self) -> list[str]:
        """Chuẩn hóa danh sách origin cho FastAPI CORS và Socket.IO."""
        origins = [origin.strip() for origin in self.cors_origin.strip().split(",") if origin.strip()]
        if "*" in origins:
            return ["*"]
        return origins or ["http://localhost:5173"]


settings = Settings()
