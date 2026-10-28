from fastapi import APIRouter, Depends
from sqlalchemy.engine import Engine

from app.db.session import engine as default_engine
from app.schemas.errors import ErrorResponse
from app.schemas.health import HealthDTO
from app.services.health import check_health

router = APIRouter()


def get_engine() -> Engine:
    return default_engine


@router.get(
    "/health",
    response_model=HealthDTO,
    responses={503: {"model": ErrorResponse, "description": "БД недоступна"}},
    summary="Перевірка API та з'єднання з БД",
)
def health(engine: Engine = Depends(get_engine)) -> HealthDTO:
    return check_health(engine)
