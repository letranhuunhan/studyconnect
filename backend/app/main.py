from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from psycopg_pool import ConnectionPool
import socketio

from app.config.db import check_database_connection, create_pool
from app.config.env import settings
from app.middlewares.error_handler import register_error_handlers
from app.modules.admin_groups.controller import router as admin_groups_router
from app.modules.auth.routes import router as auth_router
from app.modules.chat.socket_service import sio
from app.modules.storage.routes import router as storage_router
from app.modules.students.routes import router as students_router

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    pool: ConnectionPool | None = None
    try:
        pool = create_pool()
        check_database_connection(pool)
        app.state.db_pool = pool
    except Exception as exc:
        if pool is not None:
            pool.close()
            pool = None

        if settings.db_optional_on_startup and settings.app_env != "production":
            logger.warning(
                "Không thể kết nối PostgreSQL khi khởi động (%s). "
                "Các API TV-07 (Upload, Chat, Hồ sơ sinh viên) vẫn hoạt động; "
                "API Auth sẽ báo 503 cho đến khi bật DB.",
                exc,
            )
            app.state.db_pool = None
        else:
            raise

    try:
        yield
    finally:
        if pool is not None:
            pool.close()


fastapi_app = FastAPI(title="StudyConnect API", lifespan=lifespan)

cors_origins = ["*"] if settings.cors_origin == "*" else [
    origin.strip() for origin in settings.cors_origin.split(",") if origin.strip()
]
fastapi_app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

register_error_handlers(fastapi_app)
fastapi_app.include_router(auth_router, prefix="/api/auth")
fastapi_app.include_router(admin_groups_router, prefix="/api/admin/study-groups")
fastapi_app.include_router(storage_router, prefix="/api/upload")
fastapi_app.include_router(students_router, prefix="/api/students")


@fastapi_app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


# Bọc FastAPI bên trong ASGIApp của Socket.IO để HTTP API và WebSocket chạy chung một cổng
app = socketio.ASGIApp(sio, other_asgi_app=fastapi_app)
