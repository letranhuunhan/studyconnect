from uuid import UUID

from fastapi import APIRouter, Depends, status
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.modules.students import service
from app.modules.students.schemas import StudentProfileUpdateRequest

router = APIRouter()


@router.get("/profile/{student_id}", status_code=status.HTTP_200_OK)
def get_student_profile(
    student_id: UUID,
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    """API GET /api/students/profile/{student_id}: xem thông tin hồ sơ sinh viên."""
    profile = service.get_profile_by_id(pool, student_id)
    return {
        "success": True,
        "message": "Lấy thông tin hồ sơ sinh viên thành công.",
        "data": profile,
    }


@router.put("/profile/{student_id}", status_code=status.HTTP_200_OK)
def update_student_profile(
    student_id: UUID,
    payload: StudentProfileUpdateRequest,
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    """API PUT /api/students/profile/{student_id}: cập nhật hồ sơ sinh viên."""
    updated = service.update_profile_by_id(pool, student_id, payload)
    return {
        "success": True,
        "message": "Cập nhật hồ sơ sinh viên thành công.",
        "data": updated,
    }
