from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api import health
from app.config import settings
from app.services.health import DatabaseUnavailable

app = FastAPI(title="GroupMatch API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_methods=["*"],
    allow_headers=["*", "X-Session-ID", "If-Match"],
)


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
