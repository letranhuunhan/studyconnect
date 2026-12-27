import asyncio
from collections.abc import Callable
from contextlib import suppress
import logging

from psycopg_pool import ConnectionPool

from app.config.db import check_database_connection, create_pool
from app.modules.room_lifecycle import repository
from app.modules.room_lifecycle.service import process_inactive_groups

logger = logging.getLogger(__name__)


def run_lifecycle_cron_once(
    pool: ConnectionPool,
    should_stop: Callable[[], bool] | None = None,
) -> dict[str, int]:
    """Chạy một lượt quét vòng đời phòng, có advisory lock cho đa worker."""
    with pool.connection() as lock_conn:
        acquired = repository.try_acquire_lifecycle_cron_lock(lock_conn)
        lock_conn.commit()
        if not acquired:
            return {
                "warnedGroupsCount": 0,
                "archivedGroupsCount": 0,
                "failedGroupCount": 0,
                "skippedLock": 1,
            }
        try:
            return process_inactive_groups(pool, should_stop=should_stop)
        finally:
            try:
                repository.release_lifecycle_cron_lock(lock_conn)
                lock_conn.commit()
            except Exception:
                logger.warning("Không thể giải phóng advisory lock room lifecycle.", exc_info=True)
                # Đóng hẳn connection lỗi để PostgreSQL tự thu hồi advisory lock mức phiên
                with suppress(Exception):
                    lock_conn.close()


async def run_lifecycle_cron_loop(
    pool: ConnectionPool,
    interval_seconds: int,
    stop_event: asyncio.Event,
) -> None:
    """Vòng lặp nền quét phòng không hoạt động trong FastAPI lifespan."""
    while not stop_event.is_set():
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=interval_seconds)
            break
        except asyncio.TimeoutError:
            pass

        try:
            summary = await asyncio.to_thread(
                run_lifecycle_cron_once,
                pool,
                stop_event.is_set,
            )
            if any(v for k, v in summary.items() if k != "skippedLock"):
                logger.info("Room lifecycle cron processed: %s", summary)
        except Exception:
            logger.exception("Lỗi khi chạy cron vòng đời phòng học.")


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    pool = create_pool()
    try:
        check_database_connection(pool)
        summary = run_lifecycle_cron_once(pool)
        logger.info("Room lifecycle cron finished: %s", summary)
    finally:
        pool.close()


if __name__ == "__main__":
    main()
