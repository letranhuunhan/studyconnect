from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, status
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.exceptions import AppError
from app.modules.auth.dependencies import get_current_user
from app.modules.students import service
from app.modules.students.schemas import (
    PrivacySettingsUpdateRequest,
    StudentProfileUpdateRequest,
)

router = APIRouter(tags=["Student Profiles"])


@router.get("/profile/me", status_code=status.HTTP_200_OK)
def get_my_student_profile(
    current_user: dict[str, Any] = Depends(get_current_user),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    """[FR-PROFILE-01] Lấy đầy đủ hồ sơ cá nhân của sinh viên đang đăng nhập."""
    student_id = UUID(str(current_user["id"]))
    profile = service.get_profile_by_id(
        pool,
        student_id,
        viewer_id=student_id,
        viewer_role=str(current_user.get("role") or ""),
    )
    return {
        "success": True,
        "message": "Lấy thông tin hồ sơ cá nhân thành công.",
        "data": profile,
    }


@router.put("/profile/me", status_code=status.HTTP_200_OK)
def update_my_student_profile(
    payload: StudentProfileUpdateRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    """[FR-PROFILE-02] Cập nhật hồ sơ cá nhân của chính sinh viên đang đăng nhập."""
    student_id = UUID(str(current_user["id"]))
    updated = service.update_profile_by_id(pool, student_id, payload)
    return {
        "success": True,
        "message": "Cập nhật hồ sơ sinh viên thành công.",
        "data": updated,
    }


@router.patch("/profile/me/privacy", status_code=status.HTTP_200_OK)
def update_my_student_privacy(
    payload: PrivacySettingsUpdateRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    """[FR-PROFILE-03..04] Cập nhật cài đặt ẩn/hiện quyền riêng tư của sinh viên."""
    student_id = UUID(str(current_user["id"]))
    updated_privacy = service.update_privacy_by_id(pool, student_id, payload)
    return {
        "success": True,
        "message": "Cập nhật cài đặt quyền riêng tư thành công.",
        "data": updated_privacy,
    }


@router.get("/profile/{student_id}", status_code=status.HTTP_200_OK)
def get_student_profile(
    student_id: UUID,
    current_user: dict[str, Any] = Depends(get_current_user),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    """[FR-PROFILE-03, NFR-SEC-02, NFR-SEC-04] Xem hồ sơ sinh viên (lọc theo quyền riêng tư)."""
    profile = service.get_profile_by_id(
        pool,
        student_id,
        viewer_id=str(current_user["id"]),
        viewer_role=str(current_user.get("role") or ""),
    )
    return {
        "success": True,
        "message": "Lấy thông tin hồ sơ sinh viên thành công.",
        "data": profile,
    }


@router.put("/profile/{student_id}", status_code=status.HTTP_200_OK)
def update_student_profile(
    student_id: UUID,
    payload: StudentProfileUpdateRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    """[FR-PROFILE-02, NFR-SEC-02] Chỉ chính chủ hoặc SchoolAdmin mới được sửa hồ sơ."""
    actor_id = str(current_user["id"])
    actor_role = str(current_user.get("role") or "")
    if actor_id != str(student_id) and actor_role != "SchoolAdmin":
        raise AppError(
            403,
            "PROFILE_UPDATE_FORBIDDEN",
            "Bạn chỉ có quyền chỉnh sửa hồ sơ cá nhân của chính mình.",
        )
    updated = service.update_profile_by_id(pool, student_id, payload)
    return {
        "success": True,
        "message": "Cập nhật hồ sơ sinh viên thành công.",
        "data": updated,
    }
