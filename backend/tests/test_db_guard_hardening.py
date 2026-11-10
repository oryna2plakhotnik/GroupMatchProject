"""Посилений захист тестової БД: порт, нормалізація хоста, dev-URL із .env. БД не потрібна."""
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
