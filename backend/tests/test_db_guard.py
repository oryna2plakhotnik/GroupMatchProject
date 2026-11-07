"""Захист тестової БД (епік §9, «Захист тестової БД»). БД не потрібна."""
import pytest
from db_guard import UnsafeTestDatabaseError, check_test_database_url

DEV = "postgresql+psycopg://user:pass@ep-dev.neon.tech/neondb?sslmode=require"


@pytest.mark.parametrize("test_url", [None, "", "   "])
def test_rejects_empty_test_url(test_url):
    with pytest.raises(UnsafeTestDatabaseError):
        check_test_database_url(test_url, DEV)


def test_rejects_same_host_and_db_even_with_other_password():
    same_db = "postgresql+psycopg://user:OTHER@ep-dev.neon.tech/neondb?sslmode=require"
    with pytest.raises(UnsafeTestDatabaseError):
        check_test_database_url(same_db, DEV)


def test_rejects_same_test_named_db_on_same_host():
    url = "postgresql+psycopg://u:p@localhost:5433/groupmatch_test"
    with pytest.raises(UnsafeTestDatabaseError):
        check_test_database_url(url, url)


@pytest.mark.parametrize("db_name", ["neondb", "groupmatch", "testdb", "my_tests", "contest"])
def test_rejects_db_name_without_test_marker(db_name):
    with pytest.raises(UnsafeTestDatabaseError):
        check_test_database_url(f"postgresql+psycopg://u:p@ep-test.neon.tech/{db_name}", DEV)


@pytest.mark.parametrize("db_name", ["test_mykhailo", "groupmatch_test"])
def test_accepts_separate_test_db(db_name):
    check_test_database_url(f"postgresql+psycopg://u:p@ep-test.neon.tech/{db_name}?sslmode=require", DEV)


def test_accepts_test_db_on_same_host_with_other_name():
    check_test_database_url("postgresql+psycopg://user:pass@ep-dev.neon.tech/test_mykhailo", DEV)
