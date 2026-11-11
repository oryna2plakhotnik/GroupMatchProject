"""Посилений захист тестової БД: порт, нормалізація хоста, dev-URL із .env. БД не потрібна."""
import os
import subprocess
import sys
from pathlib import Path

import db_guard
import pytest
from db_guard import UnsafeTestDatabaseError, check_test_database_url


def _url(host: str, port: int | str = 5433, db: str = "groupmatch_test") -> str:
    return f"postgresql+psycopg://u:p@{host}:{port}/{db}"


@pytest.mark.parametrize(
    ("test_host", "dev_host"),
    [
        ("db.example.com.", "db.example.com"),
        ("DB.Example.COM", "db.example.com"),
        ("localhost", "127.0.0.1"),
        ("127.0.0.1", "localhost"),
        ("[::1]", "localhost"),
        ("localhost.", "[::1]"),
    ],
)
def test_same_database_under_equivalent_hosts_is_rejected(test_host, dev_host):
    with pytest.raises(UnsafeTestDatabaseError):
        check_test_database_url(_url(test_host), _url(dev_host))


def test_other_port_is_a_different_database():
    check_test_database_url(_url("localhost", 5434), _url("localhost", 5433))


def test_missing_port_means_default_port():
    with pytest.raises(UnsafeTestDatabaseError):
        check_test_database_url(_url("db.example.com", 5432), "postgresql+psycopg://u:p@db.example.com/groupmatch_test")


def test_dev_url_only_in_dotenv_is_used(tmp_path, monkeypatch):
    dotenv = tmp_path / ".env"
    dotenv.write_text(f"OTHER=1\nDATABASE_URL='{_url('localhost')}'\n", encoding="utf-8")
    monkeypatch.setattr(db_guard, "_ROOT_ENV", dotenv)
    with pytest.raises(UnsafeTestDatabaseError):
        check_test_database_url(_url("127.0.0.1"), None)
    check_test_database_url(_url("127.0.0.1", 5434), None)


def test_dev_url_falls_back_to_settings_default(tmp_path, monkeypatch):
    from app.config import Settings

    monkeypatch.setattr(db_guard, "_ROOT_ENV", tmp_path / "missing.env")
    assert db_guard._dev_url_fallback() == Settings.model_fields["database_url"].default


def test_guard_without_database_url_does_not_import_app_config():
    """app.config створює settings під час імпорту; його ранній імпорт застиг би налаштування з типовим портом."""
    tests_dir = Path(db_guard.__file__).resolve().parent
    code = (
        "import sys\n"
        f"sys.path.insert(0, {str(tests_dir)!r})\n"
        "import db_guard\n"
        "from pathlib import Path\n"
        "db_guard._ROOT_ENV = Path('/nonexistent/.env')\n"
        "assert db_guard._dev_url_fallback()\n"
        "db_guard.check_test_database_url('postgresql+psycopg://u:p@localhost:5432/groupmatch_test', None)\n"
        "assert 'app.config' not in sys.modules, 'app.config імпортовано'\n"
    )
    env = {k: v for k, v in os.environ.items() if k != "DATABASE_URL"}
    result = subprocess.run([sys.executable, "-I", "-c", code], env=env, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr
