from fastapi import APIRouter, Depends, status

from app.middlewares.upload_security import ValidatedUploadFile, validate_uploaded_file
from app.modules.storage import service

router = APIRouter()


@router.post("", status_code=status.HTTP_201_CREATED)
def upload_file(
    validated_file: ValidatedUploadFile = Depends(validate_uploaded_file),
) -> dict[str, object]:
    """
    API POST /api/upload: nhận file đã qua bước kiểm tra bảo mật,
    đẩy lên Cloudinary và trả về đường dẫn HTTPS an toàn.
    """
    uploaded_data = service.upload_file_to_cloudinary(validated_file)
    return {
        "success": True,
        "message": "Upload file thành công.",
        "data": uploaded_data,
    }
