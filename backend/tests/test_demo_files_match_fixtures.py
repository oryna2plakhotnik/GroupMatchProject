"""Демо-файли кнопки «Спробувати на демо-даних» збігаються з фікстурами (Епік 7, 7.3, §6.2).

Копії лежать у `frontend/public/demo/`. Без цієї перевірки фікстуру можна змінити й забути оновити демо-копію.
Тест не потребує БД.
"""

import hashlib
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
FIXTURES = ROOT / "backend" / "tests" / "fixtures"
DEMO = ROOT / "frontend" / "public" / "demo"
DEMO_FILES = [
    "demo_inp_autumn_2026_2027.pdf",
    "demo_schedule_normative.xlsx",
    "demo_schedule_professional.xlsx",
    "demo_schedule_free_choice.xlsx",
]


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


@pytest.mark.parametrize("name", DEMO_FILES)
def test_demo_file_exists_in_both_places(name: str) -> None:
    assert (FIXTURES / name).is_file(), f"немає фікстури {name}"
    assert (DEMO / name).is_file(), f"немає демо-файла frontend/public/demo/{name}"


@pytest.mark.parametrize("name", DEMO_FILES)
def test_demo_file_matches_fixture(name: str) -> None:
    assert _sha256(DEMO / name) == _sha256(FIXTURES / name), f"{name}: демо-копія розходиться з фікстурою"


def test_demo_dir_has_no_extra_files() -> None:
    extra = sorted(p.name for p in DEMO.iterdir() if p.name not in DEMO_FILES and not p.name.startswith("."))
    assert extra == [], f"зайві файли в frontend/public/demo/: {extra}"
