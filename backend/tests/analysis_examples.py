"""Контрольні набори D1–D5 (requirements.md §6) як знімки входу `analyze` і незалежні перевірки (Епік 3 §11.1).

Модуль — не тест: він лише будує знімки й містить МІНІМАЛЬНІ незалежні перевірки (грубий перебір, наївний
предикат накладки), якими тести підтверджують достовірність результату ядра. Код продукту тут не викликається.

Позначення як у requirements.md §6.0: «А» — дисципліна, «А1» — її практична група, «Лекція А» — спільна лекція
(одне заняття для всіх груп дисципліни). День: Пн = 1 … Пт = 5. ID — детерміновані UUID від імен (`uuid5`).
"""

import itertools
import uuid
from dataclasses import dataclass
from time import monotonic

from app.domain.analysis.model import AnalysisSnapshot, DisciplineSnapshot, GroupSnapshot, LessonSnapshot

_NAMESPACE = uuid.UUID("6f1b6f0e-5a1c-4c3e-9b0e-2f7d4e8a1c11")
DAYS = {"Пн": 1, "Вт": 2, "Ср": 3, "Чт": 4, "Пт": 5}


def uid(name: str) -> str:
    return str(uuid.uuid5(_NAMESPACE, name))


def weeks(first: int, last: int) -> tuple[int, ...]:
    return tuple(range(first, last + 1))


ALL_WEEKS = weeks(1, 14)


@dataclass(frozen=True)
class Row:
    """Один рядок таблиці контрольного набору: одне заняття."""

    owner: str  # «А» (лекція дисципліни) або «А1» (практична група)
    day: str | None
    start: str | None
    end: str | None
    weeks: tuple[int, ...] | None
    lecture: bool


def lecture(discipline: str, day: str, start: str, end: str, wk: tuple[int, ...] | None = ALL_WEEKS) -> Row:
    return Row(discipline, day, start, end, wk, True)


def practice(group: str, day: str, start: str, end: str, wk: tuple[int, ...] | None = ALL_WEEKS) -> Row:
    return Row(group, day, start, end, wk, False)


@dataclass(frozen=True)
class Example:
    name: str
    scope: str  # "FULL" | "VERIFIED_SUBSET": з яким scope викликається analyze
    snapshot: AnalysisSnapshot
    lesson_ids: dict[str, str]  # підпис заняття → ID

    def d(self, discipline: str) -> str:
        return uid(f"discipline:{discipline}")

    def g(self, group: str) -> str:
        return uid(f"group:{group}")

    def lesson(self, label: str) -> str:
        return self.lesson_ids[label]


def build(name: str, rows: list[Row], *, scope: str = "FULL", unchecked: tuple[str, ...] = ()) -> Example:
    """Знімок із таблиці. Підпис заняття: «Б1» (перше практичне групи), «Б1#2» (друге), «Лекція А»."""
    discipline_order: list[str] = []
    group_order: dict[str, list[str]] = {}
    for row in rows:
        discipline = row.owner if row.lecture else row.owner[:-1]
        if discipline not in discipline_order:
            discipline_order.append(discipline)
            group_order[discipline] = []
        if not row.lecture and row.owner not in group_order[discipline]:
            group_order[discipline].append(row.owner)

    labels: list[tuple[str, Row]] = []
    counters: dict[str, int] = {}
    for row in rows:
        if row.lecture:
            label = f"Лекція {row.owner}"
        else:
            counters[row.owner] = counters.get(row.owner, 0) + 1
            label = row.owner if counters[row.owner] == 1 else f"{row.owner}#{counters[row.owner]}"
        labels.append((label, row))

    lesson_ids = {label: uid(f"lesson:{label}") for label, _ in labels}
    lessons: list[LessonSnapshot] = []
    for label, row in labels:
        discipline = row.owner if row.lecture else row.owner[:-1]
        known = row.day is not None and row.start is not None and row.end is not None and row.weeks is not None
        lessons.append(
            LessonSnapshot(
                id=lesson_ids[label],
                discipline_id=uid(f"discipline:{discipline}"),
                type="LECTURE" if row.lecture else "PRACTICE",
                group_ids=tuple(uid(f"group:{g}") for g in group_order[discipline])
                if row.lecture
                else (uid(f"group:{row.owner}"),),
                day=DAYS[row.day] if row.day is not None else None,
                start_time=row.start,
                end_time=row.end,
                weeks=row.weeks,
                placement="PLACEABLE" if known else "UNPLACED",
            )
        )

    groups: list[GroupSnapshot] = []
    disciplines: list[DisciplineSnapshot] = []
    for discipline in discipline_order:
        lecture_ids = tuple(lesson_ids[label] for label, row in labels if row.lecture and row.owner == discipline)
        for group in group_order[discipline]:
            own = tuple(lesson_ids[label] for label, row in labels if not row.lecture and row.owner == group)
            groups.append(
                GroupSnapshot(
                    id=uid(f"group:{group}"),
                    discipline_id=uid(f"discipline:{discipline}"),
                    status="UNCHECKED_MISSING_DATA" if group in unchecked else "COMPLETE",
                    lesson_ids=own + lecture_ids,
                )
            )
        complete = all(g not in unchecked for g in group_order[discipline]) and all(
            lesson.placement == "PLACEABLE"
            for lesson in lessons
            if lesson.discipline_id == uid(f"discipline:{discipline}")
        )
        disciplines.append(
            DisciplineSnapshot(id=uid(f"discipline:{discipline}"), status="CONFIRMED", data_complete=complete)
        )
    return Example(
        name=name,
        scope=scope,
        snapshot=AnalysisSnapshot(disciplines=tuple(disciplines), groups=tuple(groups), lessons=tuple(lessons)),
        lesson_ids=lesson_ids,
    )


# --- Контрольні набори (requirements.md §6.1–§6.8) -------------------------------------------------

D1_ROWS = [
    lecture("А", "Пт", "10:20", "11:40"),
    practice("А1", "Пн", "08:30", "09:50"),
    practice("А2", "Вт", "08:30", "09:50"),
    practice("Б1", "Ср", "08:30", "09:50"),
    practice("Б2", "Чт", "08:30", "09:50"),
    practice("Е1", "Пт", "08:30", "09:50"),
]
D1 = build("D1", D1_ROWS)

# Контрольна зміна D1: Б2 → п'ятниця 10:20–11:40 (час лекції А).
D1_CHANGED = build(
    "D1 після зміни",
    [
        lecture("А", "Пт", "10:20", "11:40"),
        practice("А1", "Пн", "08:30", "09:50"),
        practice("А2", "Вт", "08:30", "09:50"),
        practice("Б1", "Ср", "08:30", "09:50"),
        practice("Б2", "Пт", "10:20", "11:40"),
        practice("Е1", "Пт", "08:30", "09:50"),
    ],
)

D2_1_ROWS = [
    practice("Б1", "Пн", "08:30", "09:50"),
    practice("Б2", "Вт", "08:30", "09:50"),
    practice("В1", "Вт", "08:30", "09:50"),
    practice("В2", "Пн", "08:30", "09:50"),
    practice("Е1", "Пн", "08:30", "09:50"),
    practice("Е2", "Ср", "08:30", "09:50"),
]
D2_1 = build("D2.1", D2_1_ROWS)

# D2.2: до D2.1 додаються заняття Б1 (чт) і Е2 (чт); попередні зберігаються.
D2_2 = build(
    "D2.2",
    [*D2_1_ROWS, practice("Б1", "Чт", "08:30", "09:50"), practice("Е2", "Чт", "08:30", "09:50")],
)

D3_1 = build(
    "D3.1",
    [
        practice("А1", "Пн", "08:30", "09:50"),
        practice("Б1", "Пн", "09:00", "10:20"),
        practice("В1", "Вт", "08:30", "09:50"),
        practice("В2", "Ср", "08:30", "09:50"),
        practice("Е1", "Чт", "08:30", "09:50"),
    ],
)

D3_2 = build(
    "D3.2",
    [
        lecture("А", "Пн", "08:30", "09:50"),
        practice("А1", "Вт", "08:30", "09:50"),
        lecture("Б", "Пн", "09:00", "10:20"),
        practice("Б1", "Ср", "08:30", "09:50"),
        practice("В1", "Вт", "10:20", "11:40"),
        practice("В2", "Ср", "10:20", "11:40"),
        practice("Е1", "Чт", "08:30", "09:50"),
    ],
)

# D4: невизначені тижні А2 → заняття не розміщено, група А2 неповна.
D4_BEFORE = build(
    "D4 до уточнення",
    [
        practice("А1", "Пн", "08:30", "09:50"),
        practice("А2", "Вт", "08:30", "09:50", None),
        practice("Б1", "Вт", "08:30", "09:50", weeks(1, 7)),
    ],
    scope="VERIFIED_SUBSET",
    unchecked=("А2",),
)
D4_AFTER = build(
    "D4 після уточнення (тижні А2 = 8–14)",
    [
        practice("А1", "Пн", "08:30", "09:50"),
        practice("А2", "Вт", "08:30", "09:50", weeks(8, 14)),
        practice("Б1", "Вт", "08:30", "09:50", weeks(1, 7)),
    ],
)

D5 = build(
    "D5",
    [practice("X1", "Пн", "08:30", "09:50", weeks(1, 7)), practice("Y1", "Пн", "08:30", "09:50", weeks(8, 14))],
)
D5_1 = build(
    "D5.1",
    [practice("X1", "Пн", "08:30", "09:50", weeks(1, 7)), practice("Y1", "Пн", "08:30", "09:50", weeks(7, 14))],
)
D5_2 = build(
    "D5.2",
    [practice("X1", "Пн", "08:30", "09:50", weeks(1, 7)), practice("Y1", "Пн", "09:50", "11:10", weeks(1, 7))],
)
D5_3 = build(
    "D5.3",
    [practice("X1", "Пн", "08:30", "09:50", weeks(1, 7)), practice("Y1", "Пн", "09:40", "11:00", weeks(1, 7))],
)

# Змішаний випадок (US-21): Б1–В2 (пн) і Б2–В1 (вт) конфліктують, Б3 (ср) вільна з будь-якою групою В.
# За будь-якого опорного контексту Б має і окрему (Б3, або Б1/Б2 за відповідного В), і пов'язану заміну.
MIXED = build(
    "Змішаний випадок",
    [
        practice("Б1", "Пн", "08:30", "09:50"),
        practice("Б2", "Вт", "08:30", "09:50"),
        practice("Б3", "Ср", "08:30", "09:50"),
        practice("В1", "Вт", "08:30", "09:50"),
        practice("В2", "Пн", "08:30", "09:50"),
    ],
)

# Внутрішня накладка групи: лекція К (пн 08:30–09:50) перетинає практичне К1 (пн 09:00–10:20).
INTERNAL = build(
    "Внутрішня накладка групи",
    [
        lecture("К", "Пн", "08:30", "09:50"),
        practice("К1", "Пн", "09:00", "10:20"),
        practice("К2", "Вт", "08:30", "09:50"),
    ],
)

# Альтернативні групи однієї дисципліни в один час: це не конфлікт спільного відвідування.
ALTERNATIVES = build(
    "Альтернативні групи в один час",
    [
        practice("К1", "Пн", "08:30", "09:50"),
        practice("К2", "Пн", "08:30", "09:50"),
        practice("Л1", "Вт", "08:30", "09:50"),
    ],
)

# Немає спільного рішення за часткових даних: D5.1 + дисципліна Z лише з неповною групою Z1.
PARTIAL_NO_SOLUTION = build(
    "Немає рішення в перевіреній частині",
    [
        practice("X1", "Пн", "08:30", "09:50", weeks(1, 7)),
        practice("Y1", "Пн", "08:30", "09:50", weeks(7, 14)),
        practice("Z1", "Вт", "08:30", "09:50", None),
    ],
    scope="VERIFIED_SUBSET",
    unchecked=("Z1",),
)

ALL_EXAMPLES = [
    D1,
    D1_CHANGED,
    D2_1,
    D2_2,
    D3_1,
    D3_2,
    D4_BEFORE,
    D4_AFTER,
    D5,
    D5_1,
    D5_2,
    D5_3,
    MIXED,
    INTERNAL,
    ALTERNATIVES,
    PARTIAL_NO_SOLUTION,
]


# --- Бюджет обчислення -----------------------------------------------------------------------------


class NeverExpires:
    def expired(self) -> bool:
        return False


class ExpiredNow:
    def expired(self) -> bool:
        return True


class ExpiresAfter:
    """Спливає після N перевірок: перші N викликів `expired()` повертають False."""

    def __init__(self, checks: int) -> None:
        self.remaining = checks

    def expired(self) -> bool:
        if self.remaining > 0:
            self.remaining -= 1
            return False
        return True


class MonotonicDeadline:
    """Справжній бюджет на монотонному годиннику (як у сервісі, ADR-0006)."""

    def __init__(self, budget_seconds: float) -> None:
        self._end = monotonic() + budget_seconds

    def expired(self) -> bool:
        return monotonic() >= self._end


# --- Незалежні перевірки (грубий перебір; не код продукту) ------------------------------------------


def _minutes(value: str) -> int:
    hours, minutes = value.split(":")
    return int(hours) * 60 + int(minutes)


def naive_overlap(a: LessonSnapshot, b: LessonSnapshot) -> bool:
    """Наївна перевірка накладки (domain-model.md §5.3), незалежна від `overlap.py`."""
    if a.id == b.id or a.placement != "PLACEABLE" or b.placement != "PLACEABLE":
        return False
    assert a.day is not None and b.day is not None
    assert a.start_time and a.end_time and b.start_time and b.end_time
    assert a.weeks is not None and b.weeks is not None
    if a.day != b.day:
        return False
    latest_start = max(_minutes(a.start_time), _minutes(b.start_time))
    earliest_end = min(_minutes(a.end_time), _minutes(b.end_time))
    return latest_start < earliest_end and bool(set(a.weeks) & set(b.weeks))


def naive_window(a: LessonSnapshot, b: LessonSnapshot) -> tuple[int, str, str, list[int]]:
    """Вікно перетину двох занять, що перетинаються: (день, початок, кінець, спільні тижні за зростанням)."""
    assert naive_overlap(a, b)
    assert a.day is not None and a.start_time and a.end_time and b.start_time and b.end_time
    assert a.weeks is not None and b.weeks is not None
    start = max(_minutes(a.start_time), _minutes(b.start_time))
    end = min(_minutes(a.end_time), _minutes(b.end_time))
    return (
        a.day,
        f"{start // 60:02d}:{start % 60:02d}",
        f"{end // 60:02d}:{end % 60:02d}",
        sorted(set(a.weeks) & set(b.weeks)),
    )


def lessons_by_id(snapshot: AnalysisSnapshot) -> dict[str, LessonSnapshot]:
    return {lesson.id: lesson for lesson in snapshot.lessons}


def all_overlap_pairs(snapshot: AnalysisSnapshot) -> set[frozenset[str]]:
    """Усі пари PLACEABLE-занять із часовим перетином (еталон для `calendarOverlaps`)."""
    return {frozenset((a.id, b.id)) for a, b in itertools.combinations(snapshot.lessons, 2) if naive_overlap(a, b)}


def included_disciplines(snapshot: AnalysisSnapshot) -> list[str]:
    """Дисципліни, що мають хоча б одну COMPLETE-групу (область підбору)."""
    return [
        d.id
        for d in snapshot.disciplines
        if any(g.discipline_id == d.id and g.status == "COMPLETE" for g in snapshot.groups)
    ]


def complete_groups(snapshot: AnalysisSnapshot, discipline_id: str) -> list[GroupSnapshot]:
    return [g for g in snapshot.groups if g.discipline_id == discipline_id and g.status == "COMPLETE"]


def all_selections(snapshot: AnalysisSnapshot) -> list[dict[str, str]]:
    """Усі вибори по одній COMPLETE-групі для кожної врахованої дисципліни: {дисципліна: група}."""
    disciplines = included_disciplines(snapshot)
    options = [[g.id for g in complete_groups(snapshot, d)] for d in disciplines]
    return [dict(zip(disciplines, choice, strict=True)) for choice in itertools.product(*options)]


def selection_lesson_ids(snapshot: AnalysisSnapshot, groups: list[str]) -> set[str]:
    groups_by_id = {g.id: g for g in snapshot.groups}
    return {lesson_id for group_id in groups for lesson_id in groups_by_id[group_id].lesson_ids}


def selection_conflicts(snapshot: AnalysisSnapshot, groups: list[str]) -> set[frozenset[str]]:
    lessons = lessons_by_id(snapshot)
    ids = sorted(selection_lesson_ids(snapshot, groups))
    return {frozenset((a, b)) for a, b in itertools.combinations(ids, 2) if naive_overlap(lessons[a], lessons[b])}


def compatible_selections(snapshot: AnalysisSnapshot) -> list[dict[str, str]]:
    return [s for s in all_selections(snapshot) if not selection_conflicts(snapshot, list(s.values()))]


def feasible_group_ids(snapshot: AnalysisSnapshot) -> set[str]:
    """Групи, що входять хоча б до одного повного сумісного вибору (глобальна допустимість)."""
    return {group_id for selection in compatible_selections(snapshot) for group_id in selection.values()}


# --- Нормалізація результату для порівнянь ----------------------------------------------------------


def canonical_result(result) -> dict:
    """Категорії, допустимість, контексти й пакети без генерованих ID пакетів (Епік 3 §11.1, детермінізм)."""
    packages = {p.id: p for p in result.linked_packages}

    def package_key(package) -> tuple:
        return (
            package.target_group_id,
            package.mode,
            package.proof_scope,
            tuple(sorted((c.discipline_id, c.from_group_id, c.to_group_id) for c in package.changes)),
            tuple(sorted((c.discipline_id, c.group_id) for c in package.conditions)),
            tuple(sorted(tuple(c.lesson_ids) for c in package.remaining_conflicts)),
        )

    disciplines = {
        d.discipline_id: (
            d.classification_mode,
            d.category,
            d.qualification,
            d.found_group_count,
            d.admissible_group_count,
        )
        for d in result.discipline_analysis
    }
    groups = {}
    for group in result.group_categories:
        single = group.single_replacement
        groups[group.group_id] = (
            group.compatibility,
            group.replacement_type,
            None
            if single is None
            else (
                single.from_group_id,
                single.to_group_id,
                single.mode,
                single.proof_scope,
                tuple(sorted((c.discipline_id, c.group_id) for c in single.conditions)),
            ),
            tuple(sorted(package_key(packages[i]) for i in group.package_ids)),
        )
    return {
        "outcome": result.outcome,
        "coverage": result.coverage,
        "classification_complete": result.classification_complete,
        "disciplines": disciplines,
        "groups": groups,
        "packages": sorted(package_key(p) for p in result.linked_packages),
    }


def categories_and_compatibility(result) -> dict:
    """Лише категорії дисциплін і допустимість груп (для перевірки перестановок порядку входу)."""
    return {
        "disciplines": {
            d.discipline_id: (d.classification_mode, d.category, d.qualification, d.admissible_group_count)
            for d in result.discipline_analysis
        },
        "compatibility": {g.group_id: g.compatibility for g in result.group_categories},
        "outcome": result.outcome,
        "coverage": result.coverage,
    }


# --- Поділ наборів за наявністю спільного рішення (3.4 — зі спільним рішенням, 3.5 — без) ------------

SOLUTION_EXAMPLES = [e for e in ALL_EXAMPLES if compatible_selections(e.snapshot)]
NO_SOLUTION_EXAMPLES = [e for e in ALL_EXAMPLES if not compatible_selections(e.snapshot)]
