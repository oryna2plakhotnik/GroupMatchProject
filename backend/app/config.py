from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://groupmatch:groupmatch@localhost:5433/groupmatch"
    # Дозволені адреси frontend для CORS (через кому).
    cors_origins: str = "http://localhost:5173"
    # Ліміт очікування підключення до БД у health-check, секунди.
    db_health_timeout_seconds: int = 5
    # Очищення прострочених сесій (ADR-0005): при запуску backend і далі з цим інтервалом, поки процес працює.
    session_cleanup_enabled: bool = True
    session_cleanup_interval_seconds: int = Field(default=3600, ge=1)

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
