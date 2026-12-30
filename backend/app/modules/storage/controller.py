from typing import Any

from fastapi import APIRouter, Depends, status

from app.middlewares.upload_security import ValidatedUploadFile, validate_uploaded_file
from app.modules.auth.dependencies import get_current_user
from app.modules.storage import service

router = APIRouter(tags=["Storage Upload"])


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(get_current_user)],
)
def upload_file(
    validated_file: ValidatedUploadFile = Depends(validate_uploaded_file),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, object]:
    """
    [NFR-SEC-02, AC-02] API POST /api/upload: bắt buộc xác thực JWT Active trước khi đọc file,
    kiểm tra bảo mật rồi đẩy lên Cloudinary và trả về đường dẫn HTTPS an toàn.
    """
    _ = current_user
    uploaded_data = service.upload_file_to_cloudinary(validated_file)
    return {
        "success": True,
        "message": "Upload file thành công.",
        "data": uploaded_data,
    }
