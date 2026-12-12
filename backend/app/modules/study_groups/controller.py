from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query, status
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.exceptions import AppError
from app.modules.study_groups import service
from app.modules.study_groups.schemas import (
    CreateStudyGroupRequest,
    StudyGroupSearchParams,
)

router = APIRouter(tags=["Study Groups"])


# TODO(NFR-SEC-02): Header X-User-Id chưa được ký số nên người gọi có thể giả mạo.
# Thay thế bằng dependency xác thực JWT ngay khi ghép nhánh Auth/RBAC (TV-03 & TV-09).
def get_current_user_id(
    x_user_id: Annotated[UUID | None, Header(alias="X-User-Id")] = None,
) -> UUID:
    """Dependency tạm dùng header X-User-Id trong lúc chờ TV-03 hoàn thiện JWT Login."""
    if x_user_id is None:
        raise AppError(401, "UNAUTHORIZED", "Thiếu thông tin người dùng (header X-User-Id).")
    return x_user_id


# TODO(NFR-SEC-02): Thay bằng JWT tùy chọn (không bắt buộc đăng nhập) cùng lúc với hàm trên.
def get_optional_user_id(
    x_user_id: Annotated[UUID | None, Header(alias="X-User-Id")] = None,
) -> UUID | None:
    return x_user_id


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