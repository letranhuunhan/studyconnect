from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.modules.auth.dependencies import get_current_user
from app.modules.study_groups import membership_service, service
from app.modules.study_groups.schemas import (
    CreateStudyGroupRequest,
    JoinStudyGroupRequest,
    RejectJoinRequestPayload,
    StudyGroupSearchParams,
    UpdateStudyGroupRequest,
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


@router.get("/me", status_code=status.HTTP_200_OK)
def get_my_study_groups(
    user_id: UUID = Depends(get_current_user_id),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    return {
        "success": True,
        "message": "Lấy danh sách nhóm của bạn thành công.",
        "data": service.get_my_study_groups(pool, user_id),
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
    viewer_id: UUID | None = Depends(get_optional_user_id),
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
    return {
        "success": True,
        "message": "Tìm kiếm phòng học thành công.",
        "data": service.search_study_groups(pool, filters, viewer_id=viewer_id),
    }


@router.get("/{group_id}", status_code=status.HTTP_200_OK)
def get_study_group_detail(
    group_id: UUID,
    viewer_id: UUID | None = Depends(get_optional_user_id),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    return {
        "success": True,
        "message": "Lấy thông tin phòng học thành công.",
        "data": service.get_study_group_by_id(pool, group_id, viewer_id),
    }


@router.patch("/{group_id}", status_code=status.HTTP_200_OK)
def update_study_group_settings(
    group_id: UUID,
    payload: UpdateStudyGroupRequest,
    user_id: UUID = Depends(get_current_user_id),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    return {
        "success": True,
        "message": "Cập nhật cấu hình phòng thành công.",
        "data": service.update_study_group_settings(pool, user_id, group_id, payload),
    }


@router.post("/{group_id}/join-requests")
def create_join_request(
    group_id: UUID,
    response: Response,
    payload: JoinStudyGroupRequest | None = None,
    user_id: UUID = Depends(get_current_user_id),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    result = membership_service.create_join_request(
        pool, user_id, group_id, payload or JoinStudyGroupRequest()
    )
    is_joined = result["joinOutcome"] == "JOINED_IMMEDIATELY"
    response.status_code = status.HTTP_200_OK if is_joined else status.HTTP_201_CREATED
    msg = (
        "Tham gia phòng học thành công."
        if is_joined
        else "Đã gửi yêu cầu tham gia. Vui lòng chờ Trưởng nhóm duyệt."
    )
    return {"success": True, "message": msg, "data": result}


@router.post("/{group_id}/join", status_code=status.HTTP_201_CREATED)
def join_study_group(
    group_id: UUID,
    payload: JoinStudyGroupRequest | None = None,
    user_id: UUID = Depends(get_current_user_id),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    result = membership_service.join_study_group(
        pool, user_id, group_id, payload or JoinStudyGroupRequest()
    )
    messages = {
        "Joined": "Tham gia phòng học thành công.",
        "Pending": "Đã gửi yêu cầu tham gia. Vui lòng chờ Trưởng nhóm duyệt.",
        "Waitlisted": f"Phòng đã đầy. Bạn đã được thêm vào danh sách chờ (vị trí {result['waitlistPosition']}).",
    }
    return {"success": True, "message": messages[str(result["result"])], "data": result}


@router.get("/{group_id}/join-requests", status_code=status.HTTP_200_OK)
def list_join_requests(
    group_id: UUID,
    user_id: UUID = Depends(get_current_user_id),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    return {
        "success": True,
        "message": "Lấy danh sách yêu cầu tham gia thành công.",
        "data": membership_service.list_join_requests(pool, user_id, group_id),
    }


@router.delete("/{group_id}/join-requests/me", status_code=status.HTTP_200_OK)
def cancel_my_join_request(
    group_id: UUID,
    user_id: UUID = Depends(get_current_user_id),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    return {
        "success": True,
        "message": "Đã hủy yêu cầu thành công.",
        "data": membership_service.cancel_my_join_request(pool, user_id, group_id),
    }


@router.post("/{group_id}/join-requests/{request_id}/approve", status_code=status.HTTP_200_OK)
def approve_join_request(
    group_id: UUID,
    request_id: UUID,
    user_id: UUID = Depends(get_current_user_id),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    return {
        "success": True,
        "message": "Phê duyệt thành viên thành công.",
        "data": membership_service.approve_join_request(pool, user_id, group_id, request_id),
    }


@router.post("/{group_id}/join-requests/{request_id}/reject", status_code=status.HTTP_200_OK)
def reject_join_request(
    group_id: UUID,
    request_id: UUID,
    payload: RejectJoinRequestPayload | None = None,
    user_id: UUID = Depends(get_current_user_id),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    return {
        "success": True,
        "message": "Đã từ chối yêu cầu tham gia.",
        "data": membership_service.reject_join_request(
            pool, user_id, group_id, request_id, payload.reason if payload else None
        ),
    }


@router.post("/{group_id}/waitlist", status_code=status.HTTP_201_CREATED)
def register_waitlist(
    group_id: UUID,
    payload: JoinStudyGroupRequest | None = None,
    user_id: UUID = Depends(get_current_user_id),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    return {
        "success": True,
        "message": "Đăng ký vào danh sách chờ thành công.",
        "data": membership_service.join_waitlist(
            pool, user_id, group_id, payload or JoinStudyGroupRequest()
        ),
    }


@router.get("/{group_id}/waitlist", status_code=status.HTTP_200_OK)
def get_waitlist(
    group_id: UUID,
    user_id: UUID = Depends(get_current_user_id),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    return {
        "success": True,
        "message": "Lấy danh sách chờ thành công.",
        "data": membership_service.get_waitlist(pool, user_id, group_id),
    }


@router.post("/{group_id}/waitlist/accept", status_code=status.HTTP_200_OK)
def accept_waitlist_offer(
    group_id: UUID,
    user_id: UUID = Depends(get_current_user_id),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    return {
        "success": True,
        "message": "Xác nhận tham gia phòng từ danh sách chờ thành công.",
        "data": membership_service.accept_waitlist_offer(pool, user_id, group_id),
    }


@router.post("/{group_id}/waitlist/decline", status_code=status.HTTP_200_OK)
def decline_waitlist_offer(
    group_id: UUID,
    user_id: UUID = Depends(get_current_user_id),
    pool: ConnectionPool = Depends(get_db_pool),
) -> dict[str, object]:
    return {
        "success": True,
        "message": "Đã từ chối lời mời giữ chỗ.",
        "data": membership_service.decline_waitlist_offer(pool, user_id, group_id),
    }