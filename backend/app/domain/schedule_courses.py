"""Курси розкладів зі знімків (data-model.md §6.3; api.md §3 `scheduleCourses`; епік 4 §6.4).

Чиста функція: на вході знімки джерел, на виході курси чинних розкладів. Нічого не зберігає й не залежить від DTO.
Модуль не імпортує `domain/effective.py` у виконанні (лише для типів), щоб `effective.py` міг викликати
`read_schedule_courses` без циклу імпортів.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from app.domain.effective import SourceFile

# Чинні розклади — ті самі статуси, що й `effective.ACTIVE_FILE_STATUSES` (FAILED payload не має). Це дубль, щоб не було
# циклу імпортів: змінюючи один перелік, змінюйте й другий.
ACTIVE_SCHEDULE_STATUSES = ("PROCESSED", "PROCESSED_WITH_WARNINGS")


@dataclass(frozen=True)
class ScheduleCourse:
    """Запис курсу зі знімка розкладу. `id` — `courseRecordId`, на який посилаються `Mapping` і кандидати."""

    id: str
    file_id: str
    name: str
    location: str


def read_schedule_courses(files: "Sequence[SourceFile]") -> list[ScheduleCourse]:
    """Курси чинних розкладів: файли — в порядку входу, курси — в порядку знімка. ІНП і FAILED пропускаються."""
    result: list[ScheduleCourse] = []
    for file in files:
        if file.source_type != "SCHEDULE" or file.status not in ACTIVE_SCHEDULE_STATUSES or file.payload is None:
            continue
        for record in file.payload["courses"]:
            result.append(ScheduleCourse(record["id"], file.id, record["name"], record["sourceLocation"]))
    return result
