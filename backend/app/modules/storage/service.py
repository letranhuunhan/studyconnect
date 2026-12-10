import io

import cloudinary.uploader

from app.config.cloudinary import configure_cloudinary, is_cloudinary_configured
from app.config.env import settings
from app.exceptions import AppError
from app.middlewares.upload_security import ValidatedUploadFile

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}


def upload_file_to_cloudinary(validated_file: ValidatedUploadFile) -> dict[str, object]:
    """
    Đẩy dữ liệu file đã kiểm tra bảo mật lên Cloudinary và trả về link HTTPS an toàn.
    """
    if not is_cloudinary_configured():
        raise AppError(
            503,
            "STORAGE_NOT_CONFIGURED",
            "Chưa cấu hình Cloudinary trong file .env (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET).",
        )

    configure_cloudinary()
    is_image = validated_file.file_extension in IMAGE_EXTENSIONS

    # Ảnh dùng resource_type="image"; tài liệu (.pdf, .docx) dùng "raw"
    # và giữ đuôi file trong public_id để trình duyệt tải về đúng định dạng.
    resource_type = "image" if is_image else "raw"
    public_id = (
        validated_file.random_id if is_image else validated_file.generated_file_name
    )

    try:
        result = cloudinary.uploader.upload(
            io.BytesIO(validated_file.content),
            folder=settings.cloudinary_folder,
            public_id=public_id,
            resource_type=resource_type,
            overwrite=False,
            use_filename=False,
        )
    except Exception as exc:
        raise AppError(
            502,
            "UPLOAD_FAILED",
            f"Không thể tải file lên Cloudinary: {exc}",
        ) from exc

    return {
        "url": result["secure_url"],
        "publicId": result["public_id"],
        "resourceType": result.get("resource_type", resource_type),
        "fileName": validated_file.generated_file_name,
        "originalName": validated_file.original_name,
        "mimeType": validated_file.mime_type,
        "size": validated_file.size,
    }
