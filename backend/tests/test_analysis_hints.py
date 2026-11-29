"""Орієнтири запису `RegistrationHint` (Епік 3, частина 3.7, US-22, #105).

Джерела: requirements.md US-22 (чек-лист і Gherkin), НП-5, П-1; domain-model.md §10; api.md §8 `RegistrationHint`;
Епік 3 §6.7, §14 п. 7 (рішення 28.11: для `ONLY_VERIFIED_OPTION` підказка допустима з `proofScope = VERIFIED_SUBSET` і
позначкою «лише для перевіреної частини»). Уточнення Т1 (28.11) до пунктів контракту:

- підказки є лише за `COMPLETED` + `classificationComplete = true` + `COMPATIBLE_SELECTION_FOUND`, інакше `[]`
  (зокрема `NO_COMPATIBLE_SOLUTION`, `TIMED_OUT` і `UNDETERMINED`);
- дисципліни без вибору групи (`NO_SCHEDULED_CLASSES`) і невраховані підказок не отримують;
- порядок: спершу `FIRST_BY_LIMITED_CHOICE`, далі `OPTIONS_OVERVIEW`, усередині — за `disciplineId`; без черги й `rank`;
- `FIRST_BY_LIMITED_CHOICE` — дисципліна з однією допустимою групою (`ONLY_COMPATIBLE`; за PARTIAL —
  `ONLY_VERIFIED_OPTION`), `groupId` заповнено; `OPTIONS_OVERVIEW` — дисципліна з двома й більше допустимими групами,
  `groupId = null`;
- `reserveTypes` — типи вже обчислених альтернатив дисципліни у порядку `SINGLE`, `LINKED`; для єдиної групи `[]`;
- позначка «лише для перевіреної частини» — `proofScope = VERIFIED_SUBSET` і ця фраза в `message`;
- `message` пояснює, що орієнтир — про можливість поєднати дисципліни, а не про вільні місця чи конкуренцію (НП-5),
  і не містить тверджень про вільні місця чи черговість.

БД не потрібна. Файл потребує реалізації `domain/analysis/hints.py` і виклику в `analyze()` (3.7).
Після фіксації не змінюється (docs/epics/README.md §6).
"""

import dataclasses
import random

import pytest
from analysis_examples import (
    ALL_EXAMPLES,
    ALTERNATIVES,
    D1,
    D2_1,
    D2_2,
    D3_1,
    D3_2,
    D4_AFTER,
    D4_BEFORE,
    D5,
    D5_1,
    D5_3,
    MIXED,
    PARTIAL_NO_SOLUTION,
    Example,
    ExpiresAfter,
    NeverExpires,
    build,
    compatible_selections,
    feasible_group_ids,
    included_disciplines,
    practice,
    uid,
)
from analysis_invariants import permuted, run

from app.domain.analysis import analyze
from app.domain.analysis.model import DisciplineSnapshot
from app.schemas.analysis import RegistrationHint

PARTIAL_LABEL = "лише для перевіреної частини"
FIRST_LABEL = "першочергово за обмеженістю вибору"
DISCLAIMER = "не враховує вільних місць і конкуренції"
COMBINE_PHRASE = "можливість поєднати дисципліни"
# Фрази перевіряються без урахування регістру.
# Чого в тексті орієнтира бути не може (поза реченням-застереженням): місця, конкуренція, черга, рейтинг.
FORBIDDEN_FRAGMENTS = ("вільн", "конкуренц", "черговіст", "рейтинг", "найважлив", "оптимальн")

# Немає єдиних сумісних груп (US-22: «У плані немає єдиних сумісних груп»): кожна дисципліна має дві групи без накладок.
NO_SINGLES = build(
    "Немає єдиних сумісних груп",
    [
        practice("А1", "Пн", "08:30", "09:50"),
        practice("А2", "Вт", "08:30", "09:50"),
        practice("Б1", "Ср", "08:30", "09:50"),
        practice("Б2", "Чт", "08:30", "09:50"),
    ],
)

# PARTIAL зі спільним варіантом: Б2 неповна (тижні невідомі), тож Б — лише Б1; А має дві повні групи.
PARTIAL_MIXED = build(
    "Часткові дані зі спільним варіантом",
    [
        practice("А1", "Пн", "08:30", "09:50"),
        practice("А2", "Вт", "08:30", "09:50"),
        practice("Б1", "Ср", "08:30", "09:50"),
        practice("Б2", "Чт", "08:30", "09:50", None),
    ],
    scope="VERIFIED_SUBSET",
    unchecked=("Б2",),
)

# Дисципліна Z має лише неповну групу: вона не врахована й підказки не отримує.
PARTIAL_UNACCOUNTED = build(
    "Невраховану дисципліну пропущено",
    [
        practice("А1", "Пн", "08:30", "09:50"),
        practice("Б1", "Вт", "08:30", "09:50"),
        practice("Z1", "Ср", "08:30", "09:50", None),
    ],
    scope="VERIFIED_SUBSET",
    unchecked=("Z1",),
)

# D2.1 + дисципліна Н без регулярних занять (NO_SCHEDULED_CLASSES): вибору групи не потребує.
D2_1_NO_CLASSES = Example(
    name="D2.1 і дисципліна без занять",
    scope=D2_1.scope,
    snapshot=dataclasses.replace(
        D2_1.snapshot,
        disciplines=(
            *D2_1.snapshot.disciplines,
            DisciplineSnapshot(id=uid("discipline:Н"), status="NO_SCHEDULED_CLASSES", data_complete=True),
        ),
    ),
    lesson_ids=D2_1.lesson_ids,
)

FOUND_EXAMPLES = [
    D1,
    D2_1,
    D2_2,
    D4_BEFORE,
    D4_AFTER,
    D5,
    MIXED,
    ALTERNATIVES,
    NO_SINGLES,
    PARTIAL_MIXED,
    PARTIAL_UNACCOUNTED,
    D2_1_NO_CLASSES,
]
NO_SOLUTION_SETS = [D3_1, D3_2, D5_1, D5_3, PARTIAL_NO_SOLUTION]


def ids(example: Example) -> str:
    return example.name


def guide(example: Example, scope: str | None = None):
    return analyze(example.snapshot, scope or example.scope, NeverExpires()).registration_guide  # type: ignore[arg-type]


def hint_of(result, example: Example, name: str):
    found = [h for h in result.registration_guide if h.discipline_id == example.d(name)]
    assert len(found) <= 1, f"{name}: не більше однієї підказки на дисципліну"
    return found[0] if found else None


def brief(hint) -> tuple:
    return (hint.kind, hint.group_id, hint.admissible_group_count, hint.reserve_types, hint.proof_scope)


# --- US-22: приклади з requirements.md -------------------------------------------------------------


def test_d2_1_unique_group_first_then_overviews_with_linked_reserve():
    """D2.1: Е2 — першою, для Б і В по 2 допустимі групи й пов'язаний резерв."""
    result = run(D2_1)
    assert result.outcome == "COMPATIBLE_SELECTION_FOUND" and result.coverage == "FULL"
    assert brief(hint_of(result, D2_1, "Е")) == ("FIRST_BY_LIMITED_CHOICE", D2_1.g("Е2"), 1, [], "FULL_PLAN")
    for name in ("Б", "В"):
        assert brief(hint_of(result, D2_1, name)) == ("OPTIONS_OVERVIEW", None, 2, ["LINKED"], "FULL_PLAN"), name
    assert [h.kind for h in result.registration_guide] == [
        "FIRST_BY_LIMITED_CHOICE",
        "OPTIONS_OVERVIEW",
        "OPTIONS_OVERVIEW",
    ]
    assert len(result.registration_guide) == 3


def test_count_is_distinct_admissible_groups_not_groups_in_file():
    """«Підрахунок допустимих груп, а не груп у файлі»: у Е два записи в розкладі, допустима одна."""
    in_file = [g for g in D2_1.snapshot.groups if g.discipline_id == D2_1.d("Е")]
    assert len(in_file) == 2
    assert hint_of(run(D2_1), D2_1, "Е").admissible_group_count == 1
    # Лише Л1 допустима й у ALTERNATIVES; К має дві групи без накладок, хоч вони й збігаються в часі між собою.
    result = run(ALTERNATIVES)
    assert hint_of(result, ALTERNATIVES, "Л").admissible_group_count == 1
    assert hint_of(result, ALTERNATIVES, "К").admissible_group_count == 2


def test_count_is_not_number_of_full_combinations():
    """У MIXED дисципліна Б має 3 допустимі групи, повних сумісних комбінацій — інша кількість."""
    combinations = compatible_selections(MIXED.snapshot)
    hint = hint_of(run(MIXED), MIXED, "Б")
    assert hint.admissible_group_count == 3
    assert len(combinations) != hint.admissible_group_count


def test_several_unique_groups_are_all_first_without_a_queue():
    """D2.2: три дисципліни з єдиною групою — усі FIRST, рівнозначні, без черговості (за id)."""
    result = run(D2_2)
    hints = result.registration_guide
    assert [h.kind for h in hints] == ["FIRST_BY_LIMITED_CHOICE"] * 3
    assert [h.discipline_id for h in hints] == sorted(h.discipline_id for h in hints)
    assert {h.group_id for h in hints} == feasible_group_ids(D2_2.snapshot)
    assert all(h.admissible_group_count == 1 and h.reserve_types == [] for h in hints)


def test_no_unique_groups_means_no_first_hint_and_no_artificial_order():
    result = run(NO_SINGLES)
    hints = result.registration_guide
    assert [h.kind for h in hints] == ["OPTIONS_OVERVIEW", "OPTIONS_OVERVIEW"]
    assert all(h.group_id is None and h.admissible_group_count == 2 for h in hints)
    assert all(h.reserve_types == ["SINGLE"] for h in hints)
    assert [h.discipline_id for h in hints] == sorted(h.discipline_id for h in hints)
    assert not any(FIRST_LABEL in h.message.lower() for h in hints)


def test_reserve_types_cover_both_kinds_in_fixed_order():
    """Б у MIXED має і окремі, і пов'язані заміни: `SINGLE`, потім `LINKED`; В — лише окремі."""
    result = run(MIXED)
    assert brief(hint_of(result, MIXED, "Б")) == ("OPTIONS_OVERVIEW", None, 3, ["SINGLE", "LINKED"], "FULL_PLAN")
    assert brief(hint_of(result, MIXED, "В")) == ("OPTIONS_OVERVIEW", None, 2, ["SINGLE"], "FULL_PLAN")


def test_linked_reserve_is_not_ranked_above_single():
    """Пов'язані групи не важливіші за окремі: kind однаковий, черга лише за id."""
    hints = run(MIXED).registration_guide
    assert {h.kind for h in hints} == {"OPTIONS_OVERVIEW"}
    assert [h.discipline_id for h in hints] == sorted(h.discipline_id for h in hints)


# --- Умови наявності ---------------------------------------------------------------------------------


@pytest.mark.parametrize("example", NO_SOLUTION_SETS, ids=ids)
def test_no_hints_without_a_common_solution(example):
    """«Сумісного рішення немає»: локальні категорії лишаються, але орієнтирів немає (US-22)."""
    result = run(example)
    assert result.outcome == "NO_COMPATIBLE_SOLUTION"
    assert result.registration_guide == []
    assert result.discipline_analysis, "локальні категорії не зникають разом з орієнтирами"


def test_locally_unique_group_is_not_a_first_hint():
    """D3.1: Е1 локально єдина, але орієнтира «Першочергово…» немає."""
    result = run(D3_1)
    assert result.registration_guide == []
    local = next(d for d in result.discipline_analysis if d.discipline_id == D3_1.d("Е"))
    assert local.classification_mode == "LOCAL" and local.category == "ONLY_COMPATIBLE"


def _calls(example: Example) -> int:
    class Counting:
        calls = 0

        def expired(self) -> bool:
            self.calls += 1
            return False

    counter = Counting()
    analyze(example.snapshot, example.scope, counter)  # type: ignore[arg-type]
    return counter.calls


@pytest.mark.parametrize("example", [D2_1, D2_2, D1], ids=ids)
def test_hints_only_in_a_completed_result_at_any_budget(example):
    """За будь-якого бюджету: `TIMED_OUT` / `UNDETERMINED` → `[]`; завершений результат має повні орієнтири."""
    full = analyze(example.snapshot, example.scope, NeverExpires())  # type: ignore[arg-type]
    assert full.registration_guide
    outcomes = set()
    for budget in range(_calls(example) + 1):
        result = analyze(example.snapshot, example.scope, ExpiresAfter(budget))  # type: ignore[arg-type]
        outcomes.add(result.timed_out)
        if result.timed_out:
            assert result.registration_guide == [], f"бюджет {budget}"
            assert result.classification_complete is False
        else:
            assert result.registration_guide == full.registration_guide, f"бюджет {budget}"
    assert outcomes == {True, False}, "очікувалися і недолічені, і завершені прогони"


@pytest.mark.parametrize("example", [D2_1, D4_BEFORE], ids=ids)
def test_undetermined_result_has_no_hints(example):
    result = analyze(example.snapshot, example.scope, ExpiresAfter(0))  # type: ignore[arg-type]
    assert result.outcome == "UNDETERMINED" and result.timed_out is True
    assert result.registration_guide == []


def test_disciplines_without_choice_and_unaccounted_get_no_hint():
    result = run(D2_1_NO_CLASSES)
    assert result.outcome == "COMPATIBLE_SELECTION_FOUND"
    assert hint_of(result, D2_1_NO_CLASSES, "Н") is None
    assert {h.discipline_id for h in result.registration_guide} == {D2_1.d(n) for n in ("Б", "В", "Е")}

    partial = run(PARTIAL_UNACCOUNTED)
    assert partial.outcome == "COMPATIBLE_SELECTION_FOUND" and partial.coverage == "PARTIAL"
    assert hint_of(partial, PARTIAL_UNACCOUNTED, "Z") is None
    assert {h.discipline_id for h in partial.registration_guide} == {PARTIAL_UNACCOUNTED.d(n) for n in ("А", "Б")}


# --- Часткові дані: «лише для перевіреної частини» -----------------------------------------------------


def test_partial_data_hints_are_limited_to_the_verified_part():
    """ONLY_VERIFIED_OPTION отримує FIRST лише з VERIFIED_SUBSET і позначкою; OVERVIEW — теж у межах перевіреного."""
    result = run(PARTIAL_MIXED)
    assert result.outcome == "COMPATIBLE_SELECTION_FOUND" and result.coverage == "PARTIAL"
    first = hint_of(result, PARTIAL_MIXED, "Б")
    assert brief(first) == ("FIRST_BY_LIMITED_CHOICE", PARTIAL_MIXED.g("Б1"), 1, [], "VERIFIED_SUBSET")
    overview = hint_of(result, PARTIAL_MIXED, "А")
    assert brief(overview) == ("OPTIONS_OVERVIEW", None, 2, ["SINGLE"], "VERIFIED_SUBSET")
    assert [h.kind for h in result.registration_guide] == ["FIRST_BY_LIMITED_CHOICE", "OPTIONS_OVERVIEW"]
    assert all(PARTIAL_LABEL in h.message.lower() for h in result.registration_guide)


def test_d4_before_hints_are_never_unconditional():
    result = run(D4_BEFORE)
    assert result.coverage == "PARTIAL" and result.registration_guide
    for hint in result.registration_guide:
        assert hint.proof_scope == "VERIFIED_SUBSET"
        assert PARTIAL_LABEL in hint.message.lower()


def test_full_data_hints_have_full_plan_scope_and_no_partial_label():
    for example in (D2_1, D4_AFTER, NO_SINGLES):
        for hint in run(example).registration_guide:
            assert hint.proof_scope == "FULL_PLAN", example.name
            assert PARTIAL_LABEL not in hint.message.lower(), example.name


def test_unverified_group_is_not_counted_as_admissible():
    """Неповна Б2 не вважається ні допустимою, ні недопустимою: у підказці лише Б1."""
    hint = hint_of(run(PARTIAL_MIXED), PARTIAL_MIXED, "Б")
    assert hint.admissible_group_count == 1 and hint.group_id == PARTIAL_MIXED.g("Б1")


# --- Структура, текст і детермінізм --------------------------------------------------------------------


def test_contract_has_no_rank_or_numeric_priority():
    fields = set(RegistrationHint.model_fields)
    assert fields == {
        "discipline_id",
        "group_id",
        "kind",
        "admissible_group_count",
        "reserve_types",
        "proof_scope",
        "message",
    }
    dumped = set(run(D2_1).registration_guide[0].model_dump(by_alias=True))
    assert not {"rank", "priority", "order", "position"} & dumped


def test_first_hint_message_explains_the_reason_and_marks_priority():
    hint = hint_of(run(D2_1), D2_1, "Е")
    assert FIRST_LABEL in hint.message.lower()
    assert not any(
        FIRST_LABEL in h.message.lower() for h in run(D2_1).registration_guide if h.kind == "OPTIONS_OVERVIEW"
    )


@pytest.mark.parametrize("example", [D2_1, D2_2, MIXED, NO_SINGLES, PARTIAL_MIXED], ids=ids)
def test_message_is_about_combining_disciplines_not_seats_or_queue(example):
    """НП-5: орієнтир про можливість поєднати дисципліни; жодних тверджень про місця, конкуренцію чи черговість."""
    hints = run(example).registration_guide
    assert hints
    for hint in hints:
        assert COMBINE_PHRASE in hint.message.lower()
        assert DISCLAIMER in hint.message.lower()
        rest = hint.message.lower().replace(DISCLAIMER, "")
        for fragment in FORBIDDEN_FRAGMENTS:
            assert fragment not in rest, (example.name, fragment, hint.message)


@pytest.mark.parametrize("example", FOUND_EXAMPLES, ids=ids)
def test_guide_invariants_for_every_completed_result(example):
    """Інваріанти `RegistrationHint` за незалежним переліком допустимих груп (грубий перебір)."""
    result = run(example)
    assert result.outcome == "COMPATIBLE_SELECTION_FOUND" and result.classification_complete is True
    expected_scope = "FULL_PLAN" if result.coverage == "FULL" else "VERIFIED_SUBSET"
    feasible = feasible_group_ids(example.snapshot)
    choosing = set(included_disciplines(example.snapshot))
    hints = result.registration_guide

    assert {h.discipline_id for h in hints} == choosing, "рівно одна підказка на кожну дисципліну з вибором"
    assert len(hints) == len(choosing)
    kinds = [h.kind for h in hints]
    assert kinds == sorted(kinds, key=lambda k: k != "FIRST_BY_LIMITED_CHOICE"), "спершу FIRST, далі OVERVIEW"
    for kind in set(kinds):
        group = [h.discipline_id for h in hints if h.kind == kind]
        assert group == sorted(group), f"{kind}: стабільно за id"

    alternatives = {}
    for group_analysis in result.group_categories:
        if group_analysis.replacement_type:
            alternatives.setdefault(group_analysis.discipline_id, set()).add(group_analysis.replacement_type)
    for hint in hints:
        admissible = {
            g.id
            for g in example.snapshot.groups
            if g.discipline_id == hint.discipline_id and g.status == "COMPLETE" and g.id in feasible
        }
        assert hint.admissible_group_count == len(admissible) >= 1
        assert hint.proof_scope == expected_scope
        if hint.kind == "FIRST_BY_LIMITED_CHOICE":
            assert admissible == {hint.group_id} and hint.reserve_types == []
        else:
            assert hint.group_id is None and hint.admissible_group_count >= 2
        order = [t for t in ("SINGLE", "LINKED") if t in alternatives.get(hint.discipline_id, set())]
        assert hint.reserve_types == (order if hint.kind == "OPTIONS_OVERVIEW" else [])
        assert (PARTIAL_LABEL in hint.message.lower()) == (expected_scope == "VERIFIED_SUBSET")


@pytest.mark.parametrize("example", ALL_EXAMPLES, ids=ids)
def test_guide_is_empty_outside_the_allowed_state(example):
    result = run(example)
    allowed = (
        result.outcome == "COMPATIBLE_SELECTION_FOUND"
        and result.classification_complete is True
        and result.timed_out is False
    )
    assert bool(result.registration_guide) == (allowed and bool(included_disciplines(example.snapshot)))


@pytest.mark.parametrize("example", [D2_1, MIXED, PARTIAL_MIXED], ids=ids)
def test_guide_does_not_depend_on_input_order(example):
    """НП-4: порядок знімка не впливає на орієнтири; повторний запуск дає те саме."""
    expected = [h.model_dump() for h in run(example).registration_guide]
    rng = random.Random(97)
    for _ in range(25):
        shuffled = permuted(example.snapshot, rng)
        result = analyze(shuffled, example.scope, NeverExpires())  # type: ignore[arg-type]
        assert [h.model_dump() for h in result.registration_guide] == expected
    again = analyze(example.snapshot, example.scope, NeverExpires())  # type: ignore[arg-type]
    assert [h.model_dump() for h in again.registration_guide] == expected


def test_hints_do_not_hide_other_groups():
    """Орієнтир не приховує інші групи: каталог і категорії всіх груп лишаються в результаті."""
    result = run(D2_1)
    assert {g.group_id for g in result.group_categories} == {g.id for g in D2_1.snapshot.groups}
    assert D2_1.g("Е1") in {g.group_id for g in result.group_categories}
