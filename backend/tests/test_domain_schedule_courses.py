"""Читання курсів зі знімків розкладів у domain/ (Епік 4, 4.3, частина A; api.md §3 `scheduleCourses`).

Тести зафіксовано до реалізації. БД не потрібна. Функцію `read_schedule_courses(files)` використовує й частина B4b,
тому її контракт зафіксовано окремо:

- на вході — `SourceFile` у порядку, який віддав сервіс (за слотами);
- курси беруться лише з чинних розкладів: `source_type = "SCHEDULE"`, статус `PROCESSED` або `PROCESSED_WITH_WARNINGS`,
  `payload` не порожній; ІНП і FAILED-файли пропускаються;
- `ScheduleCourse.id` — `courses[].id` знімка (це `courseRecordId` з `api.md` §3), `file_id` — id файлу,
  `name` — назва курсу як у знімку, `location` — `sourceLocation`;
- порядок: файли як на вході, у файлі — як у знімку.
"""
import pytest
from app.domain.schedule_courses import ScheduleCourse, read_schedule_courses

from app.domain.effective import SourceFile


def payload(*courses: tuple[str, str, str]) -> dict:
    """Мінімальний знімок розкладу: (id, назва, sourceLocation) для кожного курсу."""
    return {
        "schemaVersion": 1,
        "periodEvidence": {"academicYearStart": 2025, "semester": "SPRING"},
        "courses": [{"id": i, "name": n, "sourceLocation": loc} for i, n, loc in courses],
        "groups": [],
        "lessons": [],
        "unresolvedRecords": [],
    }


def schedule(file_id: str, status: str = "PROCESSED", data: dict | None = None, slot: int = 1) -> SourceFile:
    return SourceFile(file_id, slot, "SCHEDULE", status, data)


def test_courses_of_one_schedule_keep_snapshot_order_and_fields():
    data = payload(("c1", "Математична статистика", "Аркуш 1, рядок 11"), ("c2", "Криптономіка", "Аркуш 1, рядок 14"))
    assert read_schedule_courses([schedule("f1", data=data)]) == [
        ScheduleCourse("c1", "f1", "Математична статистика", "Аркуш 1, рядок 11"),
        ScheduleCourse("c2", "f1", "Криптономіка", "Аркуш 1, рядок 14"),
    ]


def test_courses_of_several_schedules_follow_file_order():
    first = schedule("f1", data=payload(("c1", "Алгебра", "Аркуш 1, рядок 11")))
    second = schedule("f2", data=payload(("c2", "Геометрія", "Аркуш 1, рядок 11")), slot=2)
    assert [c.id for c in read_schedule_courses([first, second])] == ["c1", "c2"]
    assert [c.file_id for c in read_schedule_courses([second, first])] == ["f2", "f1"]


def test_processed_with_warnings_is_active():
    data = payload(("c1", "Алгебра", "Аркуш 1, рядок 11"))
    assert [c.id for c in read_schedule_courses([schedule("f1", "PROCESSED_WITH_WARNINGS", data)])] == ["c1"]


@pytest.mark.parametrize("status", ["FAILED", "PROCESSING"])
def test_inactive_schedule_gives_no_courses(status):
    data = payload(("c1", "Алгебра", "Аркуш 1, рядок 11")) if status == "PROCESSING" else None
    assert read_schedule_courses([schedule("f1", status, data)]) == []


def test_failed_schedule_does_not_hide_courses_of_other_files():
    ok = schedule("f2", data=payload(("c2", "Геометрія", "Аркуш 1, рядок 11")), slot=2)
    assert [c.id for c in read_schedule_courses([schedule("f1", "FAILED"), ok])] == ["c2"]


def test_schedule_without_payload_is_skipped():
    assert read_schedule_courses([schedule("f1", "PROCESSED", None)]) == []


def test_inp_files_are_not_schedules():
    inp = SourceFile("f0", 1, "INP", "PROCESSED", {"schemaVersion": 1, "disciplines": []})
    assert read_schedule_courses([inp]) == []


def test_schedule_without_courses_gives_nothing():
    assert read_schedule_courses([schedule("f1", data=payload())]) == []


def test_empty_input():
    assert read_schedule_courses([]) == []


def test_reading_does_not_change_snapshots():
    data = payload(("c1", "Алгебра", "Аркуш 1, рядок 11"))
    before = repr(data)
    read_schedule_courses([schedule("f1", data=data)])
    assert repr(data) == before
