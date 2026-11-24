"""Кандидати зіставлення «дисципліна ІНП ↔ курс розкладу» (api.md §3 `matchKind`; епік 4 §6.4; НП-8).

Чисті функції без БД і логування назв. Кандидат лише пропонує відповідник: жоден вид збігу нічого не підтверджує.

- `EXACT` — назви збігаються після нормалізації: регістр, крайні й повторні пробіли, варіанти апострофа.
- `APPROXIMATE` — інша подібність за детермінованим правилом: назви розбито на слова (літери й цифри, без розділових
  знаків); кількість слів однакова, і кожна пара слів або рівна, або одне слово є префіксом іншого довжиною щонайменше
  `MIN_PREFIX_LETTERS` літер (лише для літерних слів; слова з цифрами збігаються точно). Порядок слів важливий.
"""

import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Literal, Protocol

from app.domain.schedule_courses import ScheduleCourse

MatchKind = Literal["EXACT", "APPROXIMATE"]

MIN_PREFIX_LETTERS = 3
_APOSTROPHES = "ʼ’‘`´′"
_APOSTROPHE_TABLE = str.maketrans({ch: "'" for ch in _APOSTROPHES})
_WORD_RE = re.compile(r"[^\W_]+(?:'[^\W_]+)*")


class NamedDiscipline(Protocol):
    @property
    def id(self) -> str: ...

    @property
    def name(self) -> str: ...


@dataclass(frozen=True)
class MappingCandidate:
    discipline_id: str
    course_record_ids: tuple[str, ...]
    match_kind: MatchKind


def normalize_title(name: str) -> str:
    """Регістр, крайні й повторні пробіли та варіанти апострофа (api.md §3)."""
    return " ".join(name.translate(_APOSTROPHE_TABLE).casefold().split())


def _words(name: str) -> list[str]:
    return _WORD_RE.findall(normalize_title(name))


def _words_match(a: str, b: str) -> bool:
    if a == b:
        return True
    if not (a.replace("'", "").isalpha() and b.replace("'", "").isalpha()):
        return False
    shorter, longer = sorted((a, b), key=len)
    return len(shorter) >= MIN_PREFIX_LETTERS and longer.startswith(shorter)


def match_kind(discipline_name: str, course_name: str) -> MatchKind | None:
    """Вид збігу назви дисципліни ІНП з назвою курсу або `None`, якщо кандидата немає."""
    discipline_words, course_words = _words(discipline_name), _words(course_name)
    if not discipline_words or not course_words:
        return None
    if normalize_title(discipline_name) == normalize_title(course_name):
        return "EXACT"
    if len(discipline_words) == len(course_words) and all(map(_words_match, discipline_words, course_words)):
        return "APPROXIMATE"
    return None


def mapping_candidates(
    disciplines: Sequence[NamedDiscipline],
    courses: Sequence[ScheduleCourse],
    confirmed: Mapping[str, Sequence[str]],
) -> list[MappingCandidate]:
    """Кандидати для дисциплін без підтвердженого зіставлення.

    Один кандидат на пару (дисципліна, вид збігу); `courseRecordIds` — курси цього виду без повторів у порядку входу.
    Курс, уже підтверджений для будь-якої дисципліни, не пропонується; дисципліні з підтвердженим зіставленням нові
    кандидати не пропонуються. Курс, що підходить кільком дисциплінам, пропонується кожній.
    """
    taken_courses = {course_id for ids in confirmed.values() for course_id in ids}
    mapped_disciplines = {discipline_id for discipline_id, ids in confirmed.items() if ids}
    result: list[MappingCandidate] = []
    for discipline in disciplines:
        if discipline.id in mapped_disciplines:
            continue
        by_kind: dict[MatchKind, list[str]] = {"EXACT": [], "APPROXIMATE": []}
        for course in courses:
            if course.id in taken_courses:
                continue
            kind = match_kind(discipline.name, course.name)
            if kind is not None and course.id not in by_kind[kind]:
                by_kind[kind].append(course.id)
        for kind, ids in by_kind.items():
            if ids:
                result.append(MappingCandidate(discipline.id, tuple(ids), kind))
    return result
