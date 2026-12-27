"""
[T-25 / FR-FILE-01, FR-FILE-03, NFR-SEC-03]
Lưu trữ tài liệu nhóm ở chế độ PRIVATE trên Cloudinary (type="authenticated").

- File upload lên KHÔNG có URL công khai; chỉ truy cập được khi có chữ ký của server.
- DB chỉ lưu `storage_key` dạng "<resource_type>:<public_id>", không lưu/không trả URL.
- Xem trước: backend tự tải bytes bằng URL tải có chữ ký + hết hạn sau
  SIGNED_URL_TTL_SECONDS rồi stream cho client, nên trình duyệt không thấy URL Cloudinary.
"""
import io
import logging
import time
import urllib.request

import cloudinary.uploader
import cloudinary.utils

from app.config.cloudinary import configure_cloudinary, is_cloudinary_configured
from app.config.env import settings
from app.exceptions import AppError
from app.middlewares.upload_security import ValidatedUploadFile

logger = logging.getLogger(__name__)

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
UPLOAD_TIMEOUT_SECONDS = 15
FETCH_TIMEOUT_SECONDS = 15
SIGNED_URL_TTL_SECONDS = 60


def _require_configured() -> None:
    if not is_cloudinary_configured():
        raise AppError(
            503,
            "STORAGE_NOT_CONFIGURED",
            "Chưa cấu hình Cloudinary trong file .env.",
        )
    configure_cloudinary()


def _split_key(storage_key: str) -> tuple[str, str]:
    resource_type, _, public_id = storage_key.partition(":")
    if resource_type not in ("image", "raw") or not public_id:
        raise AppError(500, "STORAGE_KEY_INVALID", "Khóa lưu trữ không hợp lệ.")
    return resource_type, public_id


def upload_private_file(validated: ValidatedUploadFile) -> str:
    """Upload file riêng tư, trả về storage_key (KHÔNG phải URL)."""
    _require_configured()
    is_image = validated.file_extension in IMAGE_EXTENSIONS
    resource_type = "image" if is_image else "raw"
    # raw giữ đuôi file trong public_id; image thì không
    public_id = validated.random_id if is_image else validated.generated_file_name
    try:
        result = cloudinary.uploader.upload(
            io.BytesIO(validated.content),
            folder=f"{settings.cloudinary_folder}/group-files",
            public_id=public_id,
            resource_type=resource_type,
            type="authenticated",
            overwrite=False,
            use_filename=False,
            timeout=UPLOAD_TIMEOUT_SECONDS,
        )
        returned_id = result.get("public_id") if isinstance(result, dict) else None
        if not returned_id:
            raise ValueError("Cloudinary response missing public_id")
    except Exception as exc:
        logger.exception("Lỗi upload tài liệu riêng tư lên Cloudinary")
        raise AppError(
            502,
            "UPLOAD_FAILED",
            "Không thể tải file lên hệ thống lưu trữ. Vui lòng thử lại sau.",
        ) from exc
    return f"{resource_type}:{returned_id}"


def delete_private_file(storage_key: str) -> None:
    """Dọn file trên Cloudinary (best-effort): dùng khi DB lỗi sau khi đã upload."""
    try:
        _require_configured()
        resource_type, public_id = _split_key(storage_key)
        cloudinary.uploader.destroy(
            public_id,
            resource_type=resource_type,
            type="authenticated",
            invalidate=True,
            timeout=UPLOAD_TIMEOUT_SECONDS,
        )
    except Exception:
        logger.exception("Không dọn được file mồ côi trên Cloudinary: %s", storage_key)


def fetch_private_file(storage_key: str, file_extension: str) -> bytes:
    """
    Tải bytes file riêng tư ở phía server. URL tải có chữ ký và tự hết hạn sau
    SIGNED_URL_TTL_SECONDS giây (expires_at) và không bao giờ trả ra ngoài.
    `file_extension` dạng ".png" (cần cho image vì public_id không có đuôi).
    """
    _require_configured()
    resource_type, public_id = _split_key(storage_key)
    fmt = file_extension.lstrip(".").lower() if resource_type == "image" else None
    url = cloudinary.utils.private_download_url(
        public_id,
        fmt,
        resource_type=resource_type,
        type="authenticated",
        expires_at=int(time.time()) + SIGNED_URL_TTL_SECONDS,
    )
    try:
        with urllib.request.urlopen(url, timeout=FETCH_TIMEOUT_SECONDS) as resp:  # noqa: S310
            return resp.read()
    except Exception as exc:
        logger.exception("Lỗi tải tài liệu riêng tư từ Cloudinary")
        raise AppError(
            502, "STORAGE_FETCH_FAILED", "Không thể đọc file từ hệ thống lưu trữ."
        ) from exc
