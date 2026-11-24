"""Кандидати зіставлення «дисципліна ІНП ↔ курс розкладу» в domain/ (Епік 4, 4.3, частина A; api.md §3 `matchKind`).

Тести зафіксовано до реалізації. БД не потрібна: чисті функції `app.domain.matching` на синтетичних даних.

Контракт, який фіксують тести:

- `normalize_title(name) -> str` — нормалізована назва: регістр, крайні й повторні пробіли, варіанти апострофа;
- `match_kind(discipline_name, course_name) -> "EXACT" | "APPROXIMATE" | None` — вид збігу двох назв;
- `mapping_candidates(disciplines, courses, confirmed) -> list[MappingCandidate]`, де `disciplines` — об'єкти з `id`
  і `name`, `courses` — `ScheduleCourse`, `confirmed` — підтверджені зіставлення `{discipline_id: [course_id, ...]}`;
  `MappingCandidate(discipline_id, course_record_ids: tuple[str, ...], match_kind)`.

`APPROXIMATE` (рішення зрізу): назви розбито на слова (літери й цифри, без розділових знаків); кількість слів
однакова, і кожна пара слів або рівна, або одне слово — префікс іншого довжиною щонайменше 3 літери (лише для літерних
слів; числа збігаються точно). Порядок слів важливий. Жоден вид кандидата не підтверджує зіставлення (НП-8).
"""
from collections import namedtuple

import pytest

from app.domain.matching import MappingCandidate, mapping_candidates, match_kind, normalize_title
from app.domain.schedule_courses import ScheduleCourse

D = namedtuple("D", "id name")


def course(course_id: str, name: str, file_id: str = "f1") -> ScheduleCourse:
    return ScheduleCourse(id=course_id, file_id=file_id, name=name, location="Аркуш 1, рядок 12")


# ---------------------------------------------------------------------------------------------------------------
# Нормалізація
# ---------------------------------------------------------------------------------------------------------------


def test_normalize_ignores_case_and_surrounding_whitespace():
    assert normalize_title("  Математична СТАТИСТИКА ") == normalize_title("математична статистика")


def test_normalize_collapses_repeated_whitespace():
    assert normalize_title("Методи   оптимізації\t та \n дослідження") == normalize_title(
        "Методи оптимізації та дослідження"
    )


@pytest.mark.parametrize("apostrophe", ["'", "ʼ", "’", "‘", "`", "´", "′"])
def test_normalize_unifies_apostrophe_variants(apostrophe):
    assert normalize_title(f"Комп{apostrophe}ютерна вірусологія") == normalize_title("Комп’ютерна вірусологія")


def test_normalize_keeps_different_names_different():
    assert normalize_title("Математична статистика") != normalize_title("Математична фізика")


# ---------------------------------------------------------------------------------------------------------------
# match_kind: EXACT
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("discipline", "course_name"),
    [
        ("Математична статистика", "Математична статистика"),
        ("Математична статистика", "математична СТАТИСТИКА"),
        ("Математична статистика", "  Математична   статистика  "),
        ("Комп'ютерна вірусологія", "Комп’ютерна вірусологія"),
        ("Комп`ютерна вірусологія", "Компʼютерна вірусологія"),
    ],
)
def test_exact_after_normalization(discipline, course_name):
    assert match_kind(discipline, course_name) == "EXACT"


# ---------------------------------------------------------------------------------------------------------------
# match_kind: APPROXIMATE
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("discipline", "course_name"),
    [
        ("Англійська мова", "Англ. мова"),
        ("Математична статистика", "Мат. статистика"),
        ("Статистичні основи веб-аналітики", "Статистичні основи веб аналітики"),
        ("Математика 1", "Мат 1"),
        ("Комп'ютерна вірусологія", "Комп’ютерна вірус."),
    ],
)
def test_approximate_by_word_prefixes_and_punctuation(discipline, course_name):
    assert match_kind(discipline, course_name) == "APPROXIMATE"


def test_approximate_is_symmetric():
    assert match_kind("Англ. мова", "Англійська мова") == "APPROXIMATE"
    assert match_kind("Англійська мова", "Англ. мова") == "APPROXIMATE"


@pytest.mark.parametrize(
    ("discipline", "course_name", "why"),
    [
        ("Історія", "Історія України", "різна кількість слів"),
        ("Математика 1", "Математика 2", "різні числа"),
        ("Математика 1", "Мат 2", "різні числа за збігу префікса"),
        ("Математика I", "Математика II", "римські числа — літерні слова коротші за 3 літери"),
        ("Фізика", "Фі", "префікс коротший за 3 літери"),
        ("Англійська мова", "Мова англійська", "порядок слів важливий"),
        ("Англійська мова", "ська мова", "збіг із кінця слова, а не з початку"),
        ("Математична статистика", "Математична фізика", "різні слова"),
        ("Big Data і аналітика", "Менеджмент стартапів", "різні назви"),
    ],
)
def test_not_a_candidate(discipline, course_name, why):
    assert match_kind(discipline, course_name) is None, why


def test_empty_names_never_match():
    assert match_kind("", "") is None
    assert match_kind("   ", " ") is None
    assert match_kind("Математична статистика", "") is None
    assert match_kind("", "Математична статистика") is None


# ---------------------------------------------------------------------------------------------------------------
# mapping_candidates
# ---------------------------------------------------------------------------------------------------------------


def test_no_courses_or_no_disciplines_give_no_candidates():
    assert mapping_candidates([], [course("c1", "Математична статистика")], {}) == []
    assert mapping_candidates([D("d1", "Математична статистика")], [], {}) == []
    assert mapping_candidates([], [], {}) == []


def test_exact_and_approximate_candidates_with_kinds():
    disciplines = [D("d1", "Математична статистика"), D("d2", "Англійська мова")]
    courses = [course("c1", "математична статистика"), course("c2", "Англ. мова"), course("c3", "Криптономіка")]
    assert mapping_candidates(disciplines, courses, {}) == [
        MappingCandidate("d1", ("c1",), "EXACT"),
        MappingCandidate("d2", ("c2",), "APPROXIMATE"),
    ]


def test_course_without_candidate_and_discipline_without_course_produce_nothing():
    disciplines = [D("d1", "Менеджмент стартапів")]
    courses = [course("c1", "Криптономіка")]
    assert mapping_candidates(disciplines, courses, {}) == []


def test_same_discipline_gets_separate_candidates_for_each_kind_exact_first():
    disciplines = [D("d1", "Англійська мова")]
    courses = [course("c1", "Англ. мова"), course("c2", "англійська мова")]
    assert mapping_candidates(disciplines, courses, {}) == [
        MappingCandidate("d1", ("c2",), "EXACT"),
        MappingCandidate("d1", ("c1",), "APPROXIMATE"),
    ]


def test_courses_of_the_same_kind_are_grouped_in_input_order():
    disciplines = [D("d1", "Математична статистика")]
    courses = [
        course("c9", "математична статистика", file_id="f2"),
        course("c1", "Математична статистика", file_id="f1"),
    ]
    assert mapping_candidates(disciplines, courses, {}) == [MappingCandidate("d1", ("c9", "c1"), "EXACT")]


def test_course_is_proposed_to_every_matching_discipline():
    disciplines = [D("d1", "Математична статистика"), D("d2", "математична статистика")]
    courses = [course("c1", "Математична статистика")]
    assert mapping_candidates(disciplines, courses, {}) == [
        MappingCandidate("d1", ("c1",), "EXACT"),
        MappingCandidate("d2", ("c1",), "EXACT"),
    ]


def test_course_confirmed_for_another_discipline_is_not_proposed():
    disciplines = [D("d1", "Математична статистика"), D("d2", "Математична статистика")]
    courses = [course("c1", "Математична статистика")]
    assert mapping_candidates(disciplines, courses, {"d1": ["c1"]}) == []


def test_course_confirmed_for_another_discipline_is_dropped_but_others_remain():
    disciplines = [D("d1", "Математична статистика"), D("d2", "Математична статистика")]
    courses = [course("c1", "Математична статистика"), course("c2", "математична статистика", file_id="f2")]
    assert mapping_candidates(disciplines, courses, {"d1": ["c1"]}) == [MappingCandidate("d2", ("c2",), "EXACT")]


def test_discipline_with_confirmed_mapping_gets_no_new_candidates():
    disciplines = [D("d1", "Англійська мова")]
    courses = [course("c1", "Англ. мова"), course("c2", "Англійська мова", file_id="f2")]
    assert mapping_candidates(disciplines, courses, {"d1": ["c1"]}) == []


def test_candidates_follow_discipline_order_and_are_deterministic():
    disciplines = [D("d2", "Криптономіка"), D("d1", "Математична статистика")]
    courses = [course("c1", "Математична статистика"), course("c2", "Криптономіка")]
    expected = [MappingCandidate("d2", ("c2",), "EXACT"), MappingCandidate("d1", ("c1",), "EXACT")]
    assert mapping_candidates(disciplines, courses, {}) == expected
    assert mapping_candidates(disciplines, courses, {}) == expected


def test_candidates_do_not_confirm_anything_and_do_not_change_inputs():
    disciplines = [D("d1", "Математична статистика")]
    courses = [course("c1", "Математична статистика")]
    confirmed: dict[str, list[str]] = {}
    mapping_candidates(disciplines, courses, confirmed)
    assert confirmed == {}
    assert disciplines == [D("d1", "Математична статистика")]
    assert courses == [course("c1", "Математична статистика")]


def test_candidate_course_ids_are_unique():
    disciplines = [D("d1", "Математична статистика")]
    courses = [course("c1", "Математична статистика"), course("c1", "Математична статистика")]
    [candidate] = mapping_candidates(disciplines, courses, {})
    assert candidate.course_record_ids == ("c1",)
