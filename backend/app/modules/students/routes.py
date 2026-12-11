from fastapi import APIRouter

from app.modules.students.controller import router as students_controller

router = APIRouter()
router.include_router(students_controller)
