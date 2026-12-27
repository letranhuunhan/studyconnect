from typing import Literal
from uuid import UUID

from urllib.parse import quote

from fastapi import APIRouter, Depends, Response, status
from pydantic import BaseModel, Field

from app.modules.documents import download_service
from app.modules.documents.controller import Ctx, ascii_fallback, get_ctx

router = APIRouter(tags=["Group Documents - Download Requests"])


class CreateDownloadRequestBody(BaseModel):
    reason: str = Field(default="", max_length=500)


@router.post(
    "/{group_id}/files/{file_id}/download-requests", status_code=status.HTTP_201_CREATED
)
def create_download_request(
    group_id: UUID,
    file_id: UUID,
    payload: CreateDownloadRequestBody | None = None,
    ctx: Ctx = Depends(get_ctx),
) -> dict[str, object]:
    reason = (payload.reason if payload else "").strip()
    data = download_service.create_download_request(
        ctx.pool, str(group_id), str(file_id), ctx.actor.user_id, reason
    )
    return {
        "success": True,
        "message": "Đã gửi yêu cầu tải tài liệu tới chủ sở hữu.",
        "data": data,
    }


@router.get("/{group_id}/download-requests", status_code=status.HTTP_200_OK)
def list_download_requests(
    group_id: UUID,
    scope: Literal["owned", "requested"],
    ctx: Ctx = Depends(get_ctx),
) -> dict[str, object]:
    data = download_service.list_download_requests(
        ctx.pool, str(group_id), ctx.actor.user_id, scope
    )
    return {"success": True, "message": "Lấy danh sách yêu cầu tải thành công.", "data": data}


class DecideDownloadRequestBody(BaseModel):
    status: str


@router.patch("/{group_id}/download-requests/{download_req_id}", status_code=status.HTTP_200_OK)
def decide_download_request(
    group_id: UUID,
    download_req_id: UUID,
    payload: DecideDownloadRequestBody,
    ctx: Ctx = Depends(get_ctx),
) -> dict[str, object]:
    data = download_service.decide_download_request(
        ctx.pool, str(group_id), str(download_req_id), ctx.actor.user_id, payload.status
    )
    return {"success": True, "message": "Đã cập nhật yêu cầu tải.", "data": data}


@router.get("/{group_id}/files/{file_id}/download", status_code=status.HTTP_200_OK)
def download_file(group_id: UUID, file_id: UUID, ctx: Ctx = Depends(get_ctx)) -> Response:
    content, mime_type, file_name = download_service.get_original_file(
        ctx.pool, str(group_id), str(file_id), ctx.actor.user_id
    )
    return Response(
        content=content,
        media_type=mime_type,
        headers={
            "Content-Disposition": (
                f'attachment; filename="{ascii_fallback(file_name)}"; '
                f"filename*=UTF-8''{quote(file_name)}"
            ),
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )
