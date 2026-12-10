from fastapi import APIRouter

from app.modules.auth.controller import router as auth_controller

router = APIRouter()
router.include_router(auth_controller)
