"""Захист БД розробки від тестів (docs/epics/first-scenario.md §9, docs/dev/database.md §5).

Тести БД запускаються лише на окремій базі, назва якої починається з `test_` або закінчується на `_test`,
і яка не збігається з DATABASE_URL за хостом і назвою бази.
"""
from urllib.parse import urlsplit


class UnsafeTestDatabaseError(Exception):
    """TEST_DATABASE_URL не можна використовувати для тестів."""


def _host_and_db(url: str) -> tuple[str, str]:
    parts = urlsplit(url.strip())
    return (parts.hostname or "").lower(), parts.path.lstrip("/")


def check_test_database_url(test_url: str | None, dev_url: str | None) -> None:
    if not test_url or not test_url.strip():
        raise UnsafeTestDatabaseError(
            "TEST_DATABASE_URL не задана. Вкажіть окрему тестову базу (docs/dev/database.md §2)."
        )
    test_host, test_db = _host_and_db(test_url)
    if not (test_db.startswith("test_") or test_db.endswith("_test")):
        raise UnsafeTestDatabaseError(
            "Назва тестової бази має починатися з test_ або закінчуватися на _test."
        )
    if dev_url and dev_url.strip() and (test_host, test_db) == _host_and_db(dev_url):
        raise UnsafeTestDatabaseError(
            "TEST_DATABASE_URL вказує на ту саму базу, що й DATABASE_URL (хост і назва бази)."
        )
