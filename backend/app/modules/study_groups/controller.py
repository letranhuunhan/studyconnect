from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.modules.auth.dependencies import get_current_user
from app.modules.study_groups import service
from app.modules.study_groups.schemas import (
    CreateStudyGroupRequest,
    JoinStudyGroupRequest,
    StudyGroupSearchParams,
)

router = APIRouter(tags=["Study Groups"])

_optional_bearer = HTTPBearer(auto_error=False)


def get_current_user_id(
    current_user: dict = Depends(get_current_user),
) -> UUID:
    """Bắt buộc đăng nhập: lấy user_id từ JWT đã được xác thực (NFR-SEC-02)."""
    return UUID(current_user["id"])


def get_optional_user_id(
    credentials: HTTPAuthorizationCredentials | None = Depends(_optional_bearer),
    pool: ConnectionPool = Depends(get_db_pool),
) -> UUID | None:
    """Không bắt buộc đăng nhập: không có token thì trả None, có token thì phải hợp lệ."""
    if credentials is None:
        return None
    return UUID(get_current_user(credentials, pool)["id"])


@router.get("/departments", status_code=status.HTTP_200_OK)
def get_departments(
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    return {
        "success": True,
        "message": "Lấy danh sách khoa thành công.",
        "data": service.list_departments(pool),
    }


@router.post("", status_code=status.HTTP_201_CREATED)
def create_study_group(
    payload: CreateStudyGroupRequest,
    user_id: UUID = Depends(get_current_user_id),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    created = service.create_study_group(pool, user_id, payload)
    return {
        "success": True,
        "message": "Tạo yêu cầu mở phòng thành công. Phòng đang chờ phê duyệt.",
        "data": created,
    }


@router.get("", status_code=status.HTTP_200_OK)
def search_study_groups(
    q: str | None = Query(default=None),
    subject_name: str | None = Query(default=None),
    department_id: UUID | None = Query(default=None),
    major: str | None = Query(default=None),
    group_type: str | None = Query(default=None),
    privacy: Literal["Public", "Private"] | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=12, ge=1, le=50),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    filters = StudyGroupSearchParams(
        q=q,
        subject_name=subject_name,
        department_id=department_id,
        major=major,
        group_type=group_type,
        privacy=privacy,
        page=page,
        limit=limit,
    )
    result = service.search_study_groups(pool, filters)
    return {
        "success": True,
        "message": "Tìm kiếm phòng học thành công.",
        "data": result,
    }


@router.get("/{group_id}", status_code=status.HTTP_200_OK)
def get_study_group_detail(
    group_id: UUID,
    viewer_id: UUID | None = Depends(get_optional_user_id),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    detail = service.get_study_group_by_id(pool, group_id, viewer_id)
    return {
        "success": True,
        "message": "Lấy thông tin phòng học thành công.",
        "data": detail,
    }


@router.post("/{group_id}/join", status_code=status.HTTP_201_CREATED)
def join_study_group(
    group_id: UUID,
    payload: JoinStudyGroupRequest | None = None,
    user_id: UUID = Depends(get_current_user_id),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    result = service.join_study_group(
        pool,
        user_id,
        group_id,
        payload or JoinStudyGroupRequest(),
    )
    messages = {
        "Joined": "Tham gia phòng học thành công.",
        "Pending": "Đã gửi yêu cầu tham gia. Vui lòng chờ Trưởng nhóm duyệt.",
        "Waitlisted": f"Phòng đã đầy. Bạn đã được thêm vào danh sách chờ (vị trí {result['waitlistPosition']}).",
    }
    return {
        "success": True,
        "message": messages[str(result["result"])],
        "data": result,
    }
