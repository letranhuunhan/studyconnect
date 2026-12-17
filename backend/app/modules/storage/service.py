import io
import logging

import cloudinary.uploader

from app.config.cloudinary import configure_cloudinary, is_cloudinary_configured
from app.config.env import settings
from app.exceptions import AppError
from app.middlewares.upload_security import ValidatedUploadFile

logger = logging.getLogger(__name__)

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
CLOUDINARY_UPLOAD_TIMEOUT_SECONDS = 15


def upload_file_to_cloudinary(validated_file: ValidatedUploadFile) -> dict[str, object]:
    """
    [SRS/FR-FILE] Đẩy dữ liệu file đã kiểm tra bảo mật lên Cloudinary
    với timeout rõ ràng và trả về đường dẫn HTTPS an toàn.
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
            timeout=CLOUDINARY_UPLOAD_TIMEOUT_SECONDS,
        )
        secure_url = result.get("secure_url") if isinstance(result, dict) else None
        returned_public_id = result.get("public_id") if isinstance(result, dict) else None
        if not secure_url or not returned_public_id:
            raise ValueError("Cloudinary response missing secure_url or public_id")
    except Exception as exc:
        # Không trả chi tiết lỗi nội bộ ra HTTP 502; ghi log ở server để debug
        logger.exception("Lỗi khi upload file lên Cloudinary")
        raise AppError(
            502,
            "UPLOAD_FAILED",
            "Không thể tải file lên hệ thống lưu trữ. Vui lòng thử lại sau.",
        ) from exc

    return {
        "url": secure_url,
        "publicId": returned_public_id,
        "resourceType": result.get("resource_type", resource_type),
        "fileName": validated_file.generated_file_name,
        "originalName": validated_file.original_name,
        "mimeType": validated_file.mime_type,
        "size": validated_file.size,
    }
