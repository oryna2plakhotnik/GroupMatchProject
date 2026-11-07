from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api import disciplines, files, health, sessions
from app.api.errors import install_error_handlers
from app.config import settings
from app.services.health import DatabaseUnavailable

app = FastAPI(title="GroupMatch API", version="0.1.0")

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
