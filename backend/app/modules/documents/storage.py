"""
[T-25 / FR-FILE-01, FR-FILE-03, NFR-SEC-03]
Lưu trữ tài liệu nhóm ở chế độ PRIVATE trên Cloudinary (type="authenticated").

- Khi đã cấu hình Cloudinary trong .env: upload private lên Cloudinary như bình thường.
- Khi chưa cấu hình Cloudinary (môi trường demo/local): tự động lưu tạm vào thư mục
  private_uploads/group-files (KHÔNG mount static public, vẫn chỉ stream qua API có phân quyền).
- DB chỉ lưu `storage_key` dạng "<resource_type>:<id>", không lưu/không trả URL.
"""
import io
import logging
import time
import urllib.request
from pathlib import Path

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

LOCAL_STORAGE_DIR = (
    Path(__file__).resolve().parents[3] / "private_uploads" / "group-files"
)


def _resolve_local_path(file_name: str) -> Path:
    safe_name = Path(file_name).name
    if not safe_name or safe_name != file_name or safe_name in (".", ".."):
        raise AppError(500, "STORAGE_KEY_INVALID", "Khóa lưu trữ không hợp lệ.")
    LOCAL_STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    target = (LOCAL_STORAGE_DIR / safe_name).resolve()
    if LOCAL_STORAGE_DIR.resolve() not in target.parents:
        raise AppError(500, "STORAGE_KEY_INVALID", "Khóa lưu trữ không hợp lệ.")
    return target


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
    if resource_type not in ("image", "raw", "local") or not public_id:
        raise AppError(500, "STORAGE_KEY_INVALID", "Khóa lưu trữ không hợp lệ.")
    return resource_type, public_id


def upload_private_file(validated: ValidatedUploadFile) -> str:
    """Upload file riêng tư, trả về storage_key (KHÔNG phải URL)."""
    if not is_cloudinary_configured():
        safe_name = validated.generated_file_name
        target = _resolve_local_path(safe_name)
        try:
            target.write_bytes(validated.content)
        except Exception as exc:
            logger.exception("Lỗi lưu tài liệu riêng tư cục bộ")
            raise AppError(
                500,
                "UPLOAD_FAILED",
                "Không thể lưu file lên hệ thống. Vui lòng thử lại sau.",
            ) from exc
        logger.warning(
            "Cloudinary chưa được cấu hình; đã lưu file tạm cục bộ: %s", safe_name
        )
        return f"local:{safe_name}"

    configure_cloudinary()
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
    """Dọn file (best-effort): dùng khi DB lỗi sau khi đã upload."""
    try:
        resource_type, public_id = _split_key(storage_key)
        if resource_type == "local":
            target = _resolve_local_path(public_id)
            if target.exists():
                target.unlink()
            return

        _require_configured()
        cloudinary.uploader.destroy(
            public_id,
            resource_type=resource_type,
            type="authenticated",
            invalidate=True,
            timeout=UPLOAD_TIMEOUT_SECONDS,
        )
    except Exception:
        logger.exception("Không dọn được file mồ côi: %s", storage_key)


def fetch_private_file(storage_key: str, file_extension: str) -> bytes:
    """
    Tải bytes file riêng tư ở phía server.
    - Nếu là file cục bộ (`local:`): đọc trực tiếp từ private_uploads/group-files.
    - Nếu là Cloudinary: dùng URL tải có chữ ký + hết hạn sau SIGNED_URL_TTL_SECONDS giây.
    """
    resource_type, public_id = _split_key(storage_key)
    if resource_type == "local":
        target = _resolve_local_path(public_id)
        if not target.exists():
            raise AppError(404, "STORAGE_FILE_NOT_FOUND", "Không tìm thấy tệp tin trên máy chủ.")
        try:
            return target.read_bytes()
        except Exception as exc:
            logger.exception("Lỗi đọc tài liệu riêng tư cục bộ")
            raise AppError(
                500, "STORAGE_FETCH_FAILED", "Không thể đọc file từ hệ thống lưu trữ."
            ) from exc

    _require_configured()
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
