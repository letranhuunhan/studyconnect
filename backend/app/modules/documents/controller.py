from dataclasses import dataclass
from urllib.parse import quote
from uuid import UUID

from fastapi import APIRouter, Depends, File, Response, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from psycopg_pool import ConnectionPool

from app.config.db import get_db_pool
from app.middlewares.rbac import CurrentUser, get_current_user
from app.middlewares.upload_security import validate_uploaded_file
from app.modules.documents import service

router = APIRouter(tags=["Group Documents"])


@dataclass(frozen=True)
class Ctx:
    actor: CurrentUser
    pool: ConnectionPool


def get_ctx(
    actor: CurrentUser = Depends(get_current_user),
    pool: ConnectionPool = Depends(get_db_pool),
) -> Ctx:
    return Ctx(actor=actor, pool=pool)


def ascii_fallback(file_name: str) -> str:
    cleaned = "".join(c if c.isascii() and c not in '"\\;\r\n' else "_" for c in file_name)
    return cleaned or "file"


@router.get("/{group_id}/files", status_code=status.HTTP_200_OK)
def list_files(group_id: UUID, ctx: Ctx = Depends(get_ctx)) -> dict[str, object]:
    data = service.list_group_files(ctx.pool, str(group_id), ctx.actor.user_id)
    return {"success": True, "message": "Lấy danh sách tài liệu thành công.", "data": data}


@router.post("/{group_id}/files", status_code=status.HTTP_201_CREATED)
async def upload_file(
    group_id: UUID,
    ctx: Ctx = Depends(get_ctx),
    file: UploadFile = File(..., description="Tài liệu cần tải lên (tối đa 5MB)"),
) -> dict[str, object]:
    # Xác thực (get_ctx) + kiểm tra thành viên/trạng thái phòng TRƯỚC khi đọc/giải nén file.
    await run_in_threadpool(service.check_access, ctx.pool, str(group_id), ctx.actor.user_id)
    validated = await validate_uploaded_file(file)
    data = await run_in_threadpool(
        service.upload_group_file, ctx.pool, str(group_id), ctx.actor.user_id, validated
    )
    return {"success": True, "message": "Tải tài liệu lên thành công.", "data": data}


@router.get("/{group_id}/files/{file_id}/preview", status_code=status.HTTP_200_OK)
def preview_file(group_id: UUID, file_id: UUID, ctx: Ctx = Depends(get_ctx)) -> Response:
    content, mime_type, file_name = service.get_preview(
        ctx.pool, str(group_id), str(file_id), ctx.actor.user_id
    )
    return Response(
        content=content,
        media_type=mime_type,
        headers={
            "Content-Disposition": (
                f'inline; filename="{ascii_fallback(file_name)}"; '
                f"filename*=UTF-8''{quote(file_name)}"
            ),
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "sandbox",
        },
    )


@router.delete("/{group_id}/files/{file_id}", status_code=status.HTTP_200_OK)
def delete_file(group_id: UUID, file_id: UUID, ctx: Ctx = Depends(get_ctx)) -> dict[str, object]:
    service.delete_group_file(ctx.pool, str(group_id), str(file_id), ctx.actor.user_id)
    return {"success": True, "message": "Đã xóa tài liệu.", "data": None}
