import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api import disciplines, files, health, sessions
from app.api.errors import install_error_handlers
from app.config import settings
from app.db.session import SessionLocal
from app.services.cleanup import purge_expired_sessions
from app.services.health import DatabaseUnavailable

logger = logging.getLogger(__name__)

# Повідомлення застосунку рівня INFO (зокрема кількість видалених сесій) мають бути видимі в журналі Uvicorn.
_app_logger = logging.getLogger("app")
if not _app_logger.handlers:
    _app_logger.setLevel(logging.INFO)
    _app_logger.addHandler(logging.StreamHandler())


def _purge_once() -> None:
    with SessionLocal() as db:
        purge_expired_sessions(db)


async def _purge_safely() -> None:
    try:
        await run_in_threadpool(_purge_once)
    except Exception as exc:  # noqa: BLE001 — збій очищення не має валити застосунок; у журнал лише тип винятку.
        logger.error("Очищення прострочених сесій не вдалося (%s)", type(exc).__name__)


async def _cleanup_loop() -> None:
    # Перше очищення — одразу після запуску процесу, але поза lifespan: недоступна або «прокидається» БД (Neon)
    # не затримує прийом запитів і не сповільнює перезапуски `uvicorn --reload`.
    while True:
        await _purge_safely()
        await asyncio.sleep(settings.session_cleanup_interval_seconds)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Очищення прострочених сесій при запуску й періодично, поки процес працює (ADR-0005)."""
    task: asyncio.Task[None] | None = None
    if settings.session_cleanup_enabled:
        task = asyncio.create_task(_cleanup_loop())
    try:
        yield
    finally:
        if task is not None:
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task


app = FastAPI(title="GroupMatch API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_methods=["*"],
    allow_headers=["*", "X-Session-ID", "If-Match"],
    expose_headers=["ETag"],
)


@app.middleware("http")
async def no_store(request: Request, call_next) -> Response:
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    return response


install_error_handlers(app)


@app.exception_handler(DatabaseUnavailable)
async def database_unavailable_handler(_: Request, __: DatabaseUnavailable) -> JSONResponse:
    # Формат ErrorObject з docs/architecture/api.md §10; без деталей підключення.
    return JSONResponse(
        status_code=503,
        content={
            "error": {
                "code": "DATABASE_UNAVAILABLE",
                "message": "База даних тимчасово недоступна.",
                "details": [],
            }
        },
        headers={"Cache-Control": "no-store"},
    )


app.include_router(health.router, prefix="/api/v1")
app.include_router(sessions.router, prefix="/api/v1")
app.include_router(files.router, prefix="/api/v1")
app.include_router(disciplines.router, prefix="/api/v1")
