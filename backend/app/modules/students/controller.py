from fastapi import APIRouter, status

from app.modules.students import service
from app.modules.students.schemas import StudentProfileUpdateRequest

router = APIRouter()


@router.get("/profile/{student_id}", status_code=status.HTTP_200_OK)
def get_student_profile(student_id: str) -> dict[str, object]:
    """API GET /api/students/profile/{student_id}: xem thông tin hồ sơ sinh viên."""
    profile = service.get_profile_by_id(student_id)
    return {
        "success": True,
        "data": profile,
    }


@router.put("/profile/{student_id}", status_code=status.HTTP_200_OK)
def update_student_profile(
    student_id: str,
    payload: StudentProfileUpdateRequest,
) -> dict[str, object]:
    """API PUT /api/students/profile/{student_id}: cập nhật hồ sơ sinh viên."""
    updated = service.update_profile_by_id(student_id, payload)
    return {
        "success": True,
        "message": "Cập nhật hồ sơ sinh viên thành công.",
        "data": updated,
    }
