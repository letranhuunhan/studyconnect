from dataclasses import dataclass
import io
from pathlib import Path
import uuid
import zipfile

from fastapi import File, UploadFile

from app.exceptions import AppError

# [SRS/BR-14] Giới hạn dung lượng tối đa: 5MB (tính theo byte)
MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024

# Danh sách định dạng ảnh và tài liệu hợp lệ (khớp cả đuôi file và MIME type)
ALLOWED_MIME_BY_EXT: dict[str, set[str]] = {
    ".jpg": {"image/jpeg"},
    ".jpeg": {"image/jpeg"},
    ".png": {"image/png"},
    ".webp": {"image/webp"},
    ".pdf": {"application/pdf"},
    ".docx": {
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    },
}

PNG_MAGIC_BYTES = b"\x89PNG\r\n\x1a\n"


@dataclass(frozen=True)
class ValidatedUploadFile:
    content: bytes
    original_name: str
    mime_type: str
    size: int
    random_id: str
    file_extension: str
    generated_file_name: str


def _is_valid_docx_archive(data: bytes) -> bool:
    """Kiểm tra file .docx thực sự chứa cấu trúc OOXML hợp lệ (tránh file .zip đổi đuôi)."""
    if data[:4] != b"PK\x03\x04":
        return False
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            names = set(archive.namelist())
            return "[Content_Types].xml" in names and "word/document.xml" in names
    except zipfile.BadZipFile:
        return False


def has_valid_magic_bytes(data: bytes, ext: str) -> bool:
    """
    Kiểm tra chữ ký byte đầu file (Magic Bytes) để chống giả mạo đuôi file
    (ví dụ: đổi tên file .exe hoặc .zip thành .jpg/.docx).
    """
    if len(data) < 4:
        return False

    if ext in {".jpg", ".jpeg"}:
        return data[:3] == b"\xff\xd8\xff"
    if ext == ".png":
        return len(data) >= 8 and data[:8] == PNG_MAGIC_BYTES
    if ext == ".webp":
        return len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    if ext == ".pdf":
        return data[:4] == b"%PDF"
    if ext == ".docx":
        return _is_valid_docx_archive(data)

    return False


async def validate_uploaded_file(
    file: UploadFile = File(..., description="File ảnh hoặc tài liệu cần upload (tối đa 5MB)"),
) -> ValidatedUploadFile:
    """
    Dependency kiểm tra bảo mật file upload:
    1. Chỉ cho phép ảnh (jpg, jpeg, png, webp) và tài liệu (pdf, docx).
    2. Giới hạn dung lượng tối đa 5MB.
    3. Kiểm tra magic bytes / cấu trúc file khớp với đuôi file.
    4. Đổi tên file ngẫu nhiên bằng UUID để tránh trùng lặp và path traversal.
    """
    original_name = Path(file.filename or "").name
    ext = Path(original_name).suffix.lower()
    allowed_mimes = ALLOWED_MIME_BY_EXT.get(ext)
    # Tách bỏ tham số kiểu "; charset=utf-8" nếu client gửi kèm trong Content-Type
    content_type = (file.content_type or "").split(";")[0].strip().lower()

    if not allowed_mimes or content_type not in allowed_mimes:
        raise AppError(
            400,
            "INVALID_FILE_TYPE",
            "Định dạng file không hợp lệ. Chỉ chấp nhận ảnh (jpg, jpeg, png, webp) và tài liệu (pdf, docx).",
        )

    # Đọc tối đa MAX_FILE_SIZE_BYTES + 1 byte để chặn sớm nếu vượt quá 5MB
    content = await file.read(MAX_FILE_SIZE_BYTES + 1)
    if len(content) > MAX_FILE_SIZE_BYTES:
        raise AppError(
            413,
            "FILE_TOO_LARGE",
            "File vượt quá dung lượng tối đa cho phép (5MB).",
        )

    if not has_valid_magic_bytes(content, ext):
        raise AppError(
            400,
            "INVALID_FILE_SIGNATURE",
            "Nội dung file không khớp với định dạng khai báo (nghi ngờ giả mạo đuôi file).",
        )

    random_id = str(uuid.uuid4())
    return ValidatedUploadFile(
        content=content,
        original_name=original_name,
        mime_type=content_type,
        size=len(content),
        random_id=random_id,
        file_extension=ext,
        generated_file_name=f"{random_id}{ext}",
    )
