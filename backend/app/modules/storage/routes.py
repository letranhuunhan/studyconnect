from fastapi import APIRouter

from app.modules.storage.controller import router as storage_controller

router = APIRouter()
router.include_router(storage_controller)
