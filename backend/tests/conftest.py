"""Спільні фікстури тестів.

Тести БД працюють лише з TEST_DATABASE_URL, яка проходить захист `db_guard`. Якщо захист не пройдено,
DATABASE_URL у процесі тестів підміняється недосяжною адресою: жоден тест не звернеться до БД розробки,
а тести БД завершуються явною помилкою з поясненням (без skip).
"""
import os
import uuid
from dataclasses import dataclass
from pathlib import Path

from db_guard import UnsafeTestDatabaseError, check_test_database_url

_DEV_DATABASE_URL = os.environ.get("DATABASE_URL")
_TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")
try:
    check_test_database_url(_TEST_DATABASE_URL, _DEV_DATABASE_URL)
    GUARD_ERROR: str | None = None
    os.environ["DATABASE_URL"] = (_TEST_DATABASE_URL or "").strip()
except UnsafeTestDatabaseError as exc:
    GUARD_ERROR = str(exc)
    os.environ["DATABASE_URL"] = "postgresql+psycopg://blocked:blocked@127.0.0.1:1/blocked_by_test_guard"

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402

BACKEND_DIR = Path(__file__).resolve().parents[1]
FIXTURES = Path(__file__).resolve().parent / "fixtures"
API = "/api/v1"


def alembic_config() -> Config:
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    return cfg


def fixture_bytes(name: str) -> bytes:
    return (FIXTURES / name).read_bytes()


def if_match(revision: int) -> dict[str, str]:
    return {"If-Match": f'"input-{revision}"'}


def etag(revision: int) -> str:
    return f'"input-{revision}"'


@pytest.fixture(scope="session")
def db_engine():
    """Тестова БД із застосованими міграціями (чиста схема на початку прогону)."""
    if GUARD_ERROR:
        pytest.fail(f"Тести БД не запускаються: {GUARD_ERROR}", pytrace=False)
    cfg = alembic_config()
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    engine = create_engine(os.environ["DATABASE_URL"])
    yield engine
    engine.dispose()


@pytest.fixture
def db(db_engine):
    """Порожні таблиці перед кожним тестом БД."""
    with db_engine.begin() as conn:
        conn.execute(text("TRUNCATE sessions CASCADE"))
    return db_engine


@pytest.fixture
def client(db):
    from app.main import app

    return TestClient(app)


@dataclass
class Sess:
    """Сесія, створена в тесті: секрет і поточна ревізія входу."""

    client: TestClient
    id: str
    revision: int = 0

    def headers(self, revision: int | None = None) -> dict[str, str]:
        h = {"X-Session-ID": self.id}
        if revision is not None:
            h.update(if_match(revision))
        return h

    def get(self, path: str):
        return self.client.get(f"{API}{path}", headers=self.headers())

    def post(self, path: str, json=None, revision: int | None = None):
        rev = self.revision if revision is None else revision
        r = self.client.post(f"{API}{path}", json=json, headers=self.headers(rev))
        self._track(r)
        return r

    def put(self, path: str, json=None, revision: int | None = None):
        rev = self.revision if revision is None else revision
        r = self.client.put(f"{API}{path}", json=json, headers=self.headers(rev))
        self._track(r)
        return r

    def patch(self, path: str, json=None, revision: int | None = None):
        rev = self.revision if revision is None else revision
        r = self.client.patch(f"{API}{path}", json=json, headers=self.headers(rev))
        self._track(r)
        return r

    def delete(self, path: str, revision: int | None = None):
        rev = self.revision if revision is None else revision
        r = self.client.delete(f"{API}{path}", headers=self.headers(rev))
        self._track(r)
        return r

    def upload(self, items: list[tuple[str, str, bytes]], revision: int | None = None):
        """items: (sourceType, filename, content). Формує multipart за api.md §5."""
        import json as _json

        manifest, files = [], []
        for source_type, filename, content in items:
            client_file_id = str(uuid.uuid4())
            manifest.append({"clientFileId": client_file_id, "sourceType": source_type})
            files.append((f"file_{client_file_id}", (filename, content, "application/octet-stream")))
        rev = self.revision if revision is None else revision
        r = self.client.post(
            f"{API}/files",
            data={"manifest": _json.dumps(manifest)},
            files=files,
            headers=self.headers(rev),
        )
        self._track(r)
        return r

    def replace(self, file_id: str, filename: str, content: bytes, expected_generation: int,
                revision: int | None = None):
        rev = self.revision if revision is None else revision
        r = self.client.put(
            f"{API}/files/{file_id}",
            data={"expectedGeneration": str(expected_generation), "acceptDependentChangesLoss": "false"},
            files=[("file", (filename, content, "application/octet-stream"))],
            headers=self.headers(rev),
        )
        self._track(r)
        return r

    def input(self) -> dict:
        r = self.get("/input")
        assert r.status_code == 200, r.text
        return r.json()["data"]

    def _track(self, response) -> None:
        if response.status_code < 300:
            self.revision = response.json()["meta"]["inputRevision"]


def create_session(client: TestClient, semester: str = "AUTUMN", **extra) -> Sess:
    r = client.post(f"{API}/sessions", json={"semester": semester, **extra})
    assert r.status_code == 201, r.text
    body = r.json()
    return Sess(client=client, id=body["data"]["sessionId"], revision=body["meta"]["inputRevision"])


@pytest.fixture
def new_session(client):
    def factory(semester: str = "AUTUMN", **extra) -> Sess:
        return create_session(client, semester, **extra)

    return factory


@pytest.fixture
def session_with_inp(new_session):
    """Осіння сесія з опрацьованим еталонним ІНП."""

    def factory(semester: str = "AUTUMN") -> Sess:
        s = new_session(semester)
        r = s.upload([("INP", "inp.pdf", fixture_bytes("inp_sample_2025_2026.pdf"))])
        assert r.status_code == 200, r.text
        return s

    return factory
