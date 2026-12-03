"""Помітка для груп з однаковою назвою (Епік 4, 4.6; #198): `group_display_names(groups, file_slots)`.

Групи тієї самої дисципліни з однаковою назвою (без урахування регістру) отримують у назві для показу джерело:
`1 (Розклад 2)`; обʼєднана з кількох файлів — `1 (Розклад 1, 2)`; ручна — `1 (додано вручну)`. Решта груп
лишається з власною назвою. Назва групи (`name`) не змінюється.
"""

from app.domain.effective import Group, SourceRef, group_display_names

SLOTS = {"f1": 1, "f2": 2, "f3": 3}


def group(group_id: str, name: str, *files: str, discipline: str = "d1") -> Group:
    return Group(
        id=group_id,
        discipline_id=discipline,
        name=name,
        added_manually=not files,
        sources=[SourceRef(file_id=f, generation=1, record_id=f"{group_id}-{f}", location="") for f in files],
    )


def test_unique_names_are_shown_as_they_are():
    groups = [group("a", "1", "f1"), group("b", "2", "f2")]

    assert group_display_names(groups, SLOTS) == {"a": "1", "b": "2"}


def test_groups_with_the_same_name_from_different_files_get_the_file_label():
    groups = [group("a", "1", "f1"), group("b", "1", "f2")]

    assert group_display_names(groups, SLOTS) == {"a": "1 (Розклад 1)", "b": "1 (Розклад 2)"}


def test_only_groups_that_share_a_name_are_marked():
    groups = [group("a", "1", "f1"), group("b", "1", "f2"), group("c", "2", "f1")]

    assert group_display_names(groups, SLOTS) == {"a": "1 (Розклад 1)", "b": "1 (Розклад 2)", "c": "2"}


def test_merged_group_lists_all_its_files():
    groups = [group("a", "1", "f1", "f2"), group("c", "1", "f3")]

    assert group_display_names(groups, SLOTS) == {"a": "1 (Розклад 1, 2)", "c": "1 (Розклад 3)"}


def test_manual_group_with_the_same_name_is_marked_as_manual():
    groups = [group("a", "1", "f1"), group("m", "1")]

    assert group_display_names(groups, SLOTS) == {"a": "1 (Розклад 1)", "m": "1 (додано вручну)"}


def test_same_name_in_different_disciplines_is_not_marked():
    groups = [group("a", "1", "f1", discipline="d1"), group("b", "1", "f2", discipline="d2")]

    assert group_display_names(groups, SLOTS) == {"a": "1", "b": "1"}


def test_comparison_ignores_case():
    groups = [group("a", "Б", "f1"), group("b", "б", "f2")]

    assert group_display_names(groups, SLOTS) == {"a": "Б (Розклад 1)", "b": "б (Розклад 2)"}


def test_label_does_not_change_the_group_name():
    groups = [group("a", "1", "f1"), group("b", "1", "f2")]

    group_display_names(groups, SLOTS)

    assert [g.name for g in groups] == ["1", "1"]


def test_file_without_a_known_slot_is_marked_generically():
    groups = [group("a", "1", "f1"), group("b", "1", "unknown")]

    assert group_display_names(groups, SLOTS) == {"a": "1 (Розклад 1)", "b": "1 (імпортована)"}
