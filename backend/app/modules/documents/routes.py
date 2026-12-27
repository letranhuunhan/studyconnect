from fastapi import APIRouter

from app.modules.documents.controller import router as files_router
from app.modules.documents.download_controller import router as download_router

router = APIRouter()
router.include_router(files_router)
router.include_router(download_router)

__all__ = ["router"]
