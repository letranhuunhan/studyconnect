from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from psycopg_pool import ConnectionPool

from app.config.db import check_database_connection, create_pool
from app.middlewares.error_handler import register_error_handlers
from app.modules.admin_groups.controller import router as admin_groups_router
from app.modules.auth.routes import router as auth_router


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    pool: ConnectionPool = create_pool()
    try:
        check_database_connection(pool)
        app.state.db_pool = pool
        yield
    finally:
        pool.close()


app = FastAPI(title="StudyConnect API", lifespan=lifespan)
register_error_handlers(app)
app.include_router(auth_router, prefix="/api/auth")
app.include_router(admin_groups_router, prefix="/api/admin/study-groups")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
