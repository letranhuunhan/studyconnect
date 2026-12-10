from fastapi import Request
from psycopg_pool import ConnectionPool

from app.config.env import settings
from app.exceptions import AppError


def create_pool() -> ConnectionPool:
    pool = ConnectionPool(
        conninfo=settings.database_url,
        min_size=1,
        max_size=10,
        open=False,
    )
    pool.open(wait=True)
    return pool


def check_database_connection(pool: ConnectionPool) -> None:
    with pool.connection() as connection:
        connection.execute("SELECT NOW()")


def get_db_pool(request: Request) -> ConnectionPool:
    pool: ConnectionPool | None = getattr(request.app.state, "db_pool", None)
    if pool is None:
        raise AppError(503, "DATABASE_UNAVAILABLE", "Cơ sở dữ liệu hiện không khả dụng.")
    return pool
