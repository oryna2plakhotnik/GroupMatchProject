"""Фіксовані лекції: лекції дисципліни без вибору групи (`NO_SCHEDULED_CLASSES`) обов'язкові в кожному виборі.

Рішення Т1, 2026-12-02. Лекція дисципліни, позначеної «Немає планових занять» (вибору групи немає), все одно існує в
календарі й може перетинатися з іншими. Вона входить до кожного вибору: групи, що з нею конфліктують, недопустимі,
а перетин лекції з лекцією чи з єдиною групою — неминучий. Дисципліна лишається `NO_GROUP_CHOICE`, без категорії.
БД не потрібна.
"""

import dataclasses

from analysis_examples import build, lecture, practice
from analysis_invariants import run

from app.domain.analysis.model import AnalysisSnapshot


def without_choice(example, *labels):
    """Дисципліни `labels` позначено «Немає планових занять»: їхні групи прибрано, заняття лишилися."""
    ids = {example.d(label) for label in labels}
    snapshot = example.snapshot
    return dataclasses.replace(
        example,
        snapshot=AnalysisSnapshot(
            disciplines=tuple(
                dataclasses.replace(d, status="NO_SCHEDULED_CLASSES", data_complete=True) if d.id in ids else d
                for d in snapshot.disciplines
            ),
            groups=tuple(g for g in snapshot.groups if g.discipline_id not in ids),
            lessons=snapshot.lessons,
        ),
    )


def overlap_of(example, result, *labels):
    wanted = frozenset(example.lesson(label) for label in labels)
    return next(o for o in result.calendar_overlaps if frozenset(o.lesson_ids) == wanted)


def group_of(result, example, label):
    return next(g for g in result.group_categories if g.group_id == example.g(label))


def discipline_of(result, example, label):
    return next(d for d in result.discipline_analysis if d.discipline_id == example.d(label))


def assert_no_leaks(example, result):
    real_groups = {g.id for g in example.snapshot.groups}
    assert {g.group_id for g in result.group_categories} <= real_groups
    assert set(result.scope.included_group_ids) <= real_groups
    for context in (g.single_replacement for g in result.group_categories if g.single_replacement):
        assert {c.group_id for c in context.conditions} <= real_groups
    for package in result.linked_packages:
        assert {c.group_id for c in package.conditions} <= real_groups
    assert {i.group_id for i in result.reference_selection if i.group_id is not None} <= real_groups


# Лекція В (Пн 13:30) — єдине заняття дисципліни В; Я має одну групу в той самий час.
LECTURE_ON_SINGLE_GROUP = without_choice(
    build(
        "Лекція без вибору групи на єдину групу",
        [practice("Я1", "Пн", "13:30", "14:50"), lecture("В", "Пн", "13:30", "14:50")],
    ),
    "В",
)
LECTURE_ON_LECTURE = without_choice(
    build(
        "Лекція на лекцію",
        [
            lecture("А", "Пн", "09:00", "10:20"),
            lecture("Б", "Пн", "09:00", "10:20"),
            practice("В1", "Вт", "09:00", "10:20"),
        ],
    ),
    "А",
    "Б",
)
# Я має дві групи: Я1 перетинається з лекцією В, Я2 — ні. Вибір Я2 уникає перетину.
LECTURE_ON_ONE_OF_TWO = without_choice(
    build(
        "Лекція перетинає лише одну з двох груп",
        [
            practice("Я1", "Пн", "13:30", "14:50"),
            practice("Я2", "Вт", "13:30", "14:50"),
            lecture("В", "Пн", "13:30", "14:50"),
        ],
    ),
    "В",
)
# Лекція дисципліни без вибору групи має невідомі день і час: його перетини невідомі, покриття часткове.
UNPLACED_FIXED = without_choice(
    build(
        "Фіксоване заняття без координат",
        [practice("Я1", "Пн", "13:30", "14:50"), lecture("В", None, None, None, None)],
        scope="VERIFIED_SUBSET",
    ),
    "В",
)


def test_lecture_without_group_choice_on_single_group_is_inevitable():
    result = run(LECTURE_ON_SINGLE_GROUP)
    assert result.coverage == "FULL" and result.outcome == "NO_COMPATIBLE_SOLUTION"
    overlap = overlap_of(LECTURE_ON_SINGLE_GROUP, result, "Я1", "Лекція В")
    assert overlap.is_inevitable is True and overlap.proof_scope == "FULL_PLAN"
    assert_no_leaks(LECTURE_ON_SINGLE_GROUP, result)


def test_lecture_on_lecture_of_disciplines_without_group_choice_is_inevitable():
    result = run(LECTURE_ON_LECTURE)
    overlap = overlap_of(LECTURE_ON_LECTURE, result, "Лекція А", "Лекція Б")
    assert overlap.is_inevitable is True and overlap.proof_scope == "FULL_PLAN"
    assert result.outcome == "NO_COMPATIBLE_SOLUTION"
    assert_no_leaks(LECTURE_ON_LECTURE, result)


def test_group_conflicting_with_a_fixed_lesson_is_not_feasible_and_the_other_group_is_the_only_one():
    example = LECTURE_ON_ONE_OF_TWO
    result = run(example)
    assert result.outcome == "COMPATIBLE_SELECTION_FOUND" and result.coverage == "FULL"
    assert group_of(result, example, "Я1").compatibility == "NOT_FEASIBLE"
    assert group_of(result, example, "Я2").compatibility == "FEASIBLE"
    assert discipline_of(result, example, "Я").category == "ONLY_COMPATIBLE"
    overlap = overlap_of(example, result, "Я1", "Лекція В")
    assert overlap.is_inevitable is False  # перетин уникають вибором Я2
    assert_no_leaks(example, result)


def test_discipline_without_group_choice_stays_unclassified():
    for example in (LECTURE_ON_SINGLE_GROUP, LECTURE_ON_LECTURE, LECTURE_ON_ONE_OF_TWO):
        result = run(example)
        for d in example.snapshot.disciplines:
            if d.status == "NO_SCHEDULED_CLASSES":
                analysis = discipline_of(result, example, d.id and next(
                    label for label in "АБВЯ" if example.d(label) == d.id
                ))
                assert analysis.qualification == "NO_GROUP_CHOICE" and analysis.category is None
                assert analysis.admissible_group_count is None
        reference = {i.discipline_id: i for i in result.reference_selection}
        for d in example.snapshot.disciplines:
            if d.status == "NO_SCHEDULED_CLASSES":
                assert reference[d.id].group_id is None and reference[d.id].reason == "NO_SCHEDULED_CLASSES"


def test_fixed_lesson_without_coordinates_makes_coverage_partial_and_proves_nothing():
    result = run(UNPLACED_FIXED)
    assert result.coverage == "PARTIAL"
    assert not result.calendar_overlaps
    warning = next(w for w in result.warnings if w.code == "PARTIAL_DATA")
    assert UNPLACED_FIXED.d("В") in warning.discipline_ids
    assert group_of(result, UNPLACED_FIXED, "Я1").compatibility == "FEASIBLE"


def test_discipline_without_lessons_is_unchanged():
    example = without_choice(
        build("Без занять", [practice("Я1", "Пн", "13:30", "14:50"), practice("В1", "Вт", "10:00", "11:20")]), "В"
    )
    result = run(example)
    assert result.coverage == "FULL" and result.outcome == "COMPATIBLE_SELECTION_FOUND"
    assert_no_leaks(example, result)


# --- рев'ю PR #202 (К1): фіксовані лише лекції; практичні наявних груп ігноруються --------------------------------


def marked_no_choice(example, *labels):
    """Дисципліни `labels` позначено «Немає планових занять», але групи й заняття ЛИШИЛИСЯ (епік 2 §6.2)."""
    ids = {example.d(label) for label in labels}
    snapshot = example.snapshot
    return dataclasses.replace(
        example,
        snapshot=AnalysisSnapshot(
            disciplines=tuple(
                dataclasses.replace(d, status="NO_SCHEDULED_CLASSES", data_complete=True) if d.id in ids else d
                for d in snapshot.disciplines
            ),
            groups=snapshot.groups,
            lessons=snapshot.lessons,
        ),
    )


def lectures_only_unmarked(example, *labels):
    """Дисципліна має лише лекцію, груп немає, позначки немає: дані неповні (effective.py: `data_complete = false`)."""
    ids = {example.d(label) for label in labels}
    snapshot = example.snapshot
    return dataclasses.replace(
        example,
        snapshot=AnalysisSnapshot(
            disciplines=tuple(
                dataclasses.replace(d, data_complete=False) if d.id in ids else d for d in snapshot.disciplines
            ),
            groups=snapshot.groups,
            lessons=snapshot.lessons,
        ),
    )


# В позначено «Немає планових занять», але має дві альтернативні практичні групи, що збігаються за часом.
KEPT_ALTERNATIVE_PRACTICES = marked_no_choice(
    build(
        "Альтернативні практичні дисципліни без вибору групи",
        [
            practice("В1", "Пн", "09:00", "10:20"),
            practice("В2", "Пн", "09:00", "10:20"),
            practice("Я1", "Вт", "09:00", "10:20"),
        ],
    ),
    "В",
)
# Практична єдиної групи В1 збігається з єдиною групою Я1; без вибору групи В1 не є фіксованою.
KEPT_PRACTICE_NOT_FIXED = marked_no_choice(
    build(
        "Практична наявної групи не фіксована",
        [
            practice("В1", "Пн", "13:30", "14:50"),
            practice("В2", "Вт", "13:30", "14:50"),
            practice("Я1", "Пн", "13:30", "14:50"),
        ],
    ),
    "В",
)
# Лекція В фіксована й тоді, коли групи В лишилися: Я має одну групу в той самий час.
KEPT_GROUPS_WITH_LECTURE = marked_no_choice(
    build(
        "Лекція фіксована попри наявні групи",
        [
            practice("Я1", "Пн", "13:30", "14:50"),
            practice("В1", "Вт", "09:00", "10:20"),
            lecture("В", "Пн", "13:30", "14:50"),
        ],
    ),
    "В",
)
# Лекція В без груп і без позначки (Я має дві групи: Я1 збігається з лекцією, Я2 — ні).
UNMARKED_LECTURE = lectures_only_unmarked(
    build(
        "Лекція без груп і без позначки",
        [
            practice("Я1", "Пн", "13:30", "14:50"),
            practice("Я2", "Вт", "13:30", "14:50"),
            lecture("В", "Пн", "13:30", "14:50"),
        ],
        scope="VERIFIED_SUBSET",
    ),
    "В",
)
UNMARKED_LECTURE_ON_LECTURE = lectures_only_unmarked(
    build(
        "Дві лекції без груп і без позначки",
        [
            lecture("А", "Пн", "09:00", "10:20"),
            lecture("Б", "Пн", "09:00", "10:20"),
            practice("В1", "Вт", "09:00", "10:20"),
        ],
        scope="VERIFIED_SUBSET",
    ),
    "А",
    "Б",
)


def test_alternative_practices_of_a_marked_discipline_are_not_mandatory_together():
    example = KEPT_ALTERNATIVE_PRACTICES
    result = run(example)
    assert result.outcome == "COMPATIBLE_SELECTION_FOUND" and result.coverage == "FULL"
    overlap = overlap_of(example, result, "В1", "В2")
    assert overlap.kind == "ALTERNATIVE_GROUPS" and overlap.is_inevitable is None
    assert not result.forced_conflicts
    assert not [w for w in result.warnings if w.code == "CHECK_INTERNAL_GROUP_CONFLICT"]
    assert_no_leaks(example, result)


def test_practice_of_a_kept_group_is_not_a_fixed_lesson():
    example = KEPT_PRACTICE_NOT_FIXED
    result = run(example)
    assert result.outcome == "COMPATIBLE_SELECTION_FOUND" and result.coverage == "FULL"
    assert overlap_of(example, result, "В1", "Я1").is_inevitable is None
    assert example.d("В") in result.scope.included_discipline_ids
    assert example.g("В1") not in result.scope.included_group_ids
    assert discipline_of(result, example, "В").qualification == "NO_GROUP_CHOICE"
    assert_no_leaks(example, result)


def test_lecture_stays_fixed_when_groups_of_a_marked_discipline_are_kept():
    example = KEPT_GROUPS_WITH_LECTURE
    result = run(example)
    assert result.outcome == "NO_COMPATIBLE_SOLUTION" and result.coverage == "FULL"
    overlap = overlap_of(example, result, "Я1", "Лекція В")
    assert overlap.is_inevitable is True and overlap.proof_scope == "FULL_PLAN"
    assert_no_leaks(example, result)


# --- лекція без груп і без позначки: перевіряється на накладки, дисципліна лишається не врахованою --------------------


def test_lecture_without_groups_is_checked_against_groups_of_other_disciplines():
    example = UNMARKED_LECTURE
    result = run(example)
    assert result.coverage == "PARTIAL" and result.outcome == "COMPATIBLE_SELECTION_FOUND"
    assert group_of(result, example, "Я1").compatibility == "NOT_FEASIBLE"
    assert group_of(result, example, "Я2").compatibility == "FEASIBLE"
    overlap = overlap_of(example, result, "Я1", "Лекція В")
    assert overlap.is_inevitable is not True
    assert_no_leaks(example, result)


def test_discipline_with_lecture_only_stays_unaccounted_and_partial():
    example = UNMARKED_LECTURE
    result = run(example)
    discipline = example.d("В")
    assert discipline in result.scope.unaccounted_discipline_ids
    assert discipline not in result.scope.included_discipline_ids
    assert discipline_of(result, example, "В").qualification == "UNVERIFIED"
    assert discipline in next(w for w in result.warnings if w.code == "PARTIAL_DATA").discipline_ids
    reference = {i.discipline_id: i for i in result.reference_selection}
    assert reference[discipline].reason == "UNACCOUNTED" and reference[discipline].group_id is None


def test_lectures_without_groups_overlap_each_other_without_a_false_proof():
    example = UNMARKED_LECTURE_ON_LECTURE
    result = run(example)
    assert result.coverage == "PARTIAL" and result.outcome == "NO_COMPATIBLE_SOLUTION"
    overlap = overlap_of(example, result, "Лекція А", "Лекція Б")
    assert overlap.kind == "CROSS_DISCIPLINE"
    assert overlap.is_inevitable is None  # за PARTIAL неминучість не встановлюється (domain-model.md §9)
    assert {example.d("А"), example.d("Б")} <= set(result.scope.unaccounted_discipline_ids)
    assert_no_leaks(example, result)


# --- лекція дисципліни лише з неперевіреними групами (рішення Т1, 02.12): обов'язкова за будь-якої групи ---------------

# В має лекцію (Пн 13:30) і єдину групу «Неперевірена» (невідомі тижні практичної): COMPLETE-груп у В немає.
UNCHECKED_GROUP_WITH_LECTURE = build(
    "Лекція дисципліни з неперевіреною групою",
    [
        practice("Я1", "Пн", "13:30", "14:50"),
        practice("Я2", "Вт", "13:30", "14:50"),
        lecture("В", "Пн", "13:30", "14:50"),
        practice("В1", "Ср", "09:00", "10:20", None),
    ],
    scope="VERIFIED_SUBSET",
    unchecked=("В1",),
)


def test_lecture_of_a_discipline_with_only_unchecked_groups_is_checked():
    example = UNCHECKED_GROUP_WITH_LECTURE
    result = run(example)
    assert result.coverage == "PARTIAL" and result.outcome == "COMPATIBLE_SELECTION_FOUND"
    assert group_of(result, example, "Я1").compatibility == "NOT_FEASIBLE"
    assert group_of(result, example, "Я2").compatibility == "FEASIBLE"
    assert group_of(result, example, "В1").compatibility == "UNCHECKED"
    assert overlap_of(example, result, "Я1", "Лекція В").is_inevitable is not True
    assert_no_leaks(example, result)


def test_discipline_with_only_unchecked_groups_stays_unaccounted():
    example = UNCHECKED_GROUP_WITH_LECTURE
    result = run(example)
    assert example.d("В") in result.scope.unaccounted_discipline_ids
    assert example.d("В") not in result.scope.included_discipline_ids
    assert example.g("В1") in result.scope.unchecked_group_ids
    assert discipline_of(result, example, "В").qualification == "UNVERIFIED"
