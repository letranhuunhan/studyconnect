import cloudinary

from app.config.env import settings


def is_cloudinary_configured() -> bool:
    """Kiểm tra xem đã điền đủ thông tin Cloudinary thật trong file .env chưa."""
    cloud_name = settings.cloudinary_cloud_name.strip()
    api_key = settings.cloudinary_api_key.strip()
    api_secret = settings.cloudinary_api_secret.strip()

    return bool(
        cloud_name
        and api_key
        and api_secret
        and not cloud_name.startswith("your_")
        and not api_key.startswith("your_")
        and not api_secret.startswith("your_")
    )


def configure_cloudinary() -> None:
    """Khởi tạo cấu hình SDK Cloudinary từ biến môi trường (luôn bật HTTPS)."""
    cloudinary.config(
        cloud_name=settings.cloudinary_cloud_name.strip(),
        api_key=settings.cloudinary_api_key.strip(),
        api_secret=settings.cloudinary_api_secret.strip(),
        secure=True,
    )


configure_cloudinary()
