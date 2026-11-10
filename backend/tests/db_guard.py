"""Захист БД розробки від тестів (docs/epics/first-scenario.md §9, docs/dev/database.md §5).

Тести БД запускаються лише на окремій базі, назва якої починається з `test_` або закінчується на `_test`,
і яка не збігається з DATABASE_URL за хостом, портом і назвою бази.
Якщо DATABASE_URL немає в середовищі, береться з кореневого .env або з типового
значення в app/config.py (без імпорту модуля).
"""
import ast
from pathlib import Path
from urllib.parse import urlsplit

_LOOPBACK = {"localhost", "127.0.0.1", "::1"}
_DEFAULT_PORT = 5432
_ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"
_CONFIG_PY = Path(__file__).resolve().parents[1] / "app" / "config.py"


class UnsafeTestDatabaseError(Exception):
    """TEST_DATABASE_URL не можна використовувати для тестів."""


def _endpoint(url: str) -> tuple[str, int, str]:
    """(хост, порт, назва бази): регістр і кінцева крапка нормалізуються, localhost = 127.0.0.1 = ::1."""
    parts = urlsplit(url.strip())
    host = (parts.hostname or "").lower().rstrip(".")
    if host in _LOOPBACK:
        host = "localhost"
    try:
        port = parts.port or _DEFAULT_PORT
    except ValueError:
        port = _DEFAULT_PORT
    return host, port, parts.path.lstrip("/")


def _dev_url_from_dotenv() -> str | None:
    """DATABASE_URL із кореневого .env (значення ніде не виводиться)."""
    try:
        lines = _ROOT_ENV.read_text(encoding="utf-8").splitlines()
    except OSError:
        return None
    for line in lines:
        key, sep, value = line.strip().partition("=")
        if sep and key.strip() == "DATABASE_URL":
            return value.strip().strip("'\"") or None
    return None


def _settings_default_url() -> str | None:
    """Типове `database_url` із backend/app/config.py, прочитане з тексту файла.

    app.config не імпортується: модуль створює `settings = Settings()` під час імпорту, і до того, як
    conftest.py підставить змінні середовища, налаштування застигли б із типовим портом.
    """
    try:
        tree = ast.parse(_CONFIG_PY.read_text(encoding="utf-8"))
    except (OSError, SyntaxError):
        return None
    for node in ast.walk(tree):
        if isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name) and node.target.id == "database_url":
            if isinstance(node.value, ast.Constant) and isinstance(node.value.value, str):
                return node.value.value
    return None


def _dev_url_fallback() -> str | None:
    """Якщо DATABASE_URL немає в середовищі процесу: .env, далі типове значення з config.py (без імпорту)."""
    return _dev_url_from_dotenv() or _settings_default_url()


def check_test_database_url(test_url: str | None, dev_url: str | None) -> None:
    if not test_url or not test_url.strip():
        raise UnsafeTestDatabaseError(
            "TEST_DATABASE_URL не задана. Вкажіть окрему тестову базу (docs/dev/database.md §2)."
        )
    test_endpoint = _endpoint(test_url)
    test_db = test_endpoint[2]
    if not (test_db.startswith("test_") or test_db.endswith("_test")):
        raise UnsafeTestDatabaseError(
            "Назва тестової бази має починатися з test_ або закінчуватися на _test."
        )
    if not (dev_url and dev_url.strip()):
        dev_url = _dev_url_fallback()
    if dev_url and dev_url.strip() and test_endpoint == _endpoint(dev_url):
        raise UnsafeTestDatabaseError(
            "TEST_DATABASE_URL вказує на ту саму базу, що й DATABASE_URL (хост, порт і назва бази)."
        )
