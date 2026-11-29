"""Крок 5 ефективного набору — правки й видалення імпортованих записів (Епік 8, 8.2; data-model.md §7, §8;
епік 8 §6.1, §6.2, §11, рядок «Domain»). БД не потрібна. Тести зафіксовано до реалізації.

Контракт, на який спираються тести (розширення `domain/effective.py` і `schemas/workspace.py`):

- `WorkspaceChanges.record_edits` — `list[RecordEdit]`, `suppressed_records` — `list[SuppressedRecord]`
  (`data-model.md` §7); некоректний вміст відхиляє валідація моделі, а не пізніший код;
- `build_effective_input` застосовує їх після зіставлення й до додавання ручних сутностей; знімки джерел
  (`SourceFile.payload`) не змінюються;
- `edited_fields` правленого запису містить імена полів patch у форматі API (`weeks`, `disciplineId`...).

Синтетичні знімки беруться з `test_domain_effective_schedule.py`.
"""

import copy

import pytest
from pydantic import ValidationError
from test_domain_effective_schedule import ALGEBRA, algebra_schedule, build, by_id, inp, mapping

from app.schemas.workspace import WorkspaceChanges

GEOMETRY = "Геометрія"


def edit(record_type: str, record_id: str, **patch) -> dict:
    return {"recordType": record_type, "recordId": record_id, "patch": patch}


def suppressed(record_type: str, record_id: str) -> dict:
    return {"recordType": record_type, "recordId": record_id, "reason": "PARSING_ERROR"}


def effective(*, edits=(), removed=(), **data):
    files = [inp(ALGEBRA, GEOMETRY), algebra_schedule()]
    return build(
        files, mappings=[mapping(ALGEBRA, "c1")], recordEdits=list(edits), suppressedRecords=list(removed), **data
    )


# --- правки ------------------------------------------------------------------------------------------


def test_edit_changes_the_lesson_and_marks_the_edited_fields():
    base = by_id(effective().lessons)["p2"]

    lesson = by_id(effective(edits=[edit("LESSON", "p2", weeks=[8, 9], day=5)]).lessons)["p2"]

    assert lesson.weeks == [8, 9] and lesson.day == 5
    assert lesson.start_time == base.start_time and lesson.group_ids == base.group_ids
    assert sorted(lesson.edited_fields) == ["day", "weeks"]
    assert lesson.added_manually is False
    assert lesson.sources == base.sources, "походження зберігається (data-model §8)"
    assert base.edited_fields == []


def test_untouched_records_keep_their_empty_edited_fields():
    result = effective(edits=[edit("LESSON", "p2", weeks=[8])])

    assert all(x.edited_fields == [] for x in result.lessons if x.id != "p2")
    assert all(g.edited_fields == [] for g in result.groups)


def test_edit_renames_the_group_and_keeps_its_sources():
    base = by_id(effective().groups)["g1"]

    group = by_id(effective(edits=[edit("GROUP", "g1", name="1А")]).groups)["g1"]

    assert group.name == "1А" and group.edited_fields == ["name"]
    assert group.sources == base.sources and group.added_manually is False


def test_edit_of_an_unknown_record_is_ignored():
    """Правка запису, якого вже немає в знімку (наприклад, після заміни файлу), нічого не змінює й не ламає набір."""
    baseline = effective()

    result = effective(edits=[edit("LESSON", "gone", weeks=[8]), edit("GROUP", "gone", name="X")])

    assert result.lessons == baseline.lessons and result.groups == baseline.groups


def test_edit_of_a_record_outside_the_mapped_disciplines_is_ignored():
    files = [inp(ALGEBRA), algebra_schedule()]

    result = build(files, recordEdits=[edit("LESSON", "p2", weeks=[8])])  # зіставлення немає: записів у наборі теж

    assert all(x.id != "p2" for x in result.lessons)


def test_lecture_edit_of_discipline_makes_it_required_for_every_group_of_the_new_discipline():
    result = effective(
        edits=[edit("LESSON", "lec", disciplineId=f"d:{GEOMETRY}")],
        manualGroups=[{"id": "mg", "disciplineId": f"d:{GEOMETRY}", "name": "Г1", "editedFields": []}],
    )

    lecture = by_id(result.lessons)["lec"]
    assert lecture.discipline_id == f"d:{GEOMETRY}"
    assert lecture.group_ids == ["mg"]
    assert lecture.edited_fields == ["disciplineId"]


def test_practice_turned_into_lecture_belongs_to_all_groups_of_the_discipline():
    result = effective(edits=[edit("LESSON", "p1a", type="LECTURE", groupIds=[])])

    lesson = by_id(result.lessons)["p1a"]
    assert lesson.type == "LECTURE"
    assert sorted(lesson.group_ids) == ["g1", "g2"]
    assert sorted(lesson.edited_fields) == ["groupIds", "type"]


def test_edit_of_group_membership_of_a_practice():
    result = effective(edits=[edit("LESSON", "p1a", groupIds=["g2"])])

    assert by_id(result.lessons)["p1a"].group_ids == ["g2"]
    assert "p1a" in by_id(result.groups)["g2"].lesson_ids
    assert "p1a" not in by_id(result.groups)["g1"].lesson_ids


# --- видалення ---------------------------------------------------------------------------------------


def test_suppressed_lesson_is_absent_from_lessons_and_groups():
    result = effective(removed=[suppressed("LESSON", "p1a")])

    assert "p1a" not in by_id(result.lessons)
    assert "p1a" not in by_id(result.groups)["g1"].lesson_ids
    assert "p1b" in by_id(result.lessons), "інші заняття групи лишаються"


def test_suppressed_group_is_absent_and_lectures_stay_with_the_other_groups():
    result = effective(removed=[suppressed("GROUP", "g1"), suppressed("LESSON", "p1a"), suppressed("LESSON", "p1b")])

    assert "g1" not in by_id(result.groups)
    lecture = by_id(result.lessons)["lec"]
    assert lecture.group_ids == ["g2"], "спільна лекція не видаляється"
    assert {"p1a", "p1b"}.isdisjoint(by_id(result.lessons))


def test_suppressing_a_record_beats_editing_it():
    result = effective(edits=[edit("LESSON", "p2", weeks=[8])], removed=[suppressed("LESSON", "p2")])

    assert "p2" not in by_id(result.lessons)


def test_suppressed_record_is_not_a_discipline_removal():
    result = effective(removed=[suppressed("GROUP", "g1"), suppressed("GROUP", "g2")])

    assert f"d:{ALGEBRA}" in by_id(result.disciplines), "видалення помилкового запису не виключає дисципліну"


# --- місце кроку 5 і чистота -------------------------------------------------------------------------


def test_edits_are_applied_before_manual_entities():
    """Правки ручних сутностей застосовуються на місці (`editedFields`), а recordEdits ручних id не зачіпають."""
    manual_group = {"id": "mg", "disciplineId": f"d:{ALGEBRA}", "name": "М", "editedFields": []}

    result = effective(edits=[edit("GROUP", "mg", name="Підміна")], manualGroups=[manual_group])

    assert by_id(result.groups)["mg"].name == "М"


def test_build_does_not_mutate_source_snapshots():
    files = [inp(ALGEBRA, GEOMETRY), algebra_schedule()]
    before = copy.deepcopy([f.payload for f in files])

    build(
        files,
        mappings=[mapping(ALGEBRA, "c1")],
        recordEdits=[edit("LESSON", "p2", weeks=[8]), edit("GROUP", "g1", name="1А")],
        suppressedRecords=[suppressed("LESSON", "p1a")],
    )

    assert [f.payload for f in files] == before


def test_effective_set_is_deterministic_with_corrections():
    kwargs = {
        "edits": [edit("LESSON", "p2", weeks=[8]), edit("GROUP", "g1", name="1А")],
        "removed": [suppressed("LESSON", "p1a")],
    }

    assert effective(**kwargs) == effective(**kwargs)


# --- типізація WorkspaceChanges ----------------------------------------------------------------------


def test_workspace_with_valid_corrections_round_trips():
    data = {
        "recordEdits": [edit("LESSON", "l1", weeks=[1, 2], day=3), edit("GROUP", "g1", name="1А")],
        "suppressedRecords": [suppressed("LESSON", "l2"), suppressed("GROUP", "g2")],
    }

    changes = WorkspaceChanges.model_validate(data)

    dumped = changes.model_dump(mode="json", by_alias=True)
    assert dumped["recordEdits"] == data["recordEdits"]
    assert dumped["suppressedRecords"] == data["suppressedRecords"]


def test_workspace_saved_before_8_2_is_still_valid():
    changes = WorkspaceChanges.model_validate({"schemaVersion": 1})

    assert changes.record_edits == [] and changes.suppressed_records == []


@pytest.mark.parametrize(
    "bad",
    [
        {"recordEdits": [{"recordType": "GROUP", "recordId": "g1", "patch": {}}]},
        {"recordEdits": [{"recordType": "LESSON", "recordId": "l1", "patch": {"room": "1-101"}}]},
        {"recordEdits": [{"recordType": "LESSON", "recordId": "l1", "patch": {"teacher": "Хтось"}}]},
        {"recordEdits": [{"recordType": "GROUP", "recordId": "g1", "patch": {"weeks": [1]}}]},
        {"recordEdits": [{"recordType": "GROUP", "recordId": "g1", "patch": {"name": "1", "extra": 1}}]},
        {"recordEdits": [{"recordType": "DISCIPLINE", "recordId": "d1", "patch": {"name": "X"}}]},
        {"recordEdits": [{"recordType": "LESSON", "patch": {"day": 1}}]},
        {"recordEdits": [{"recordType": "LESSON", "recordId": "l1", "patch": {"day": 1}}] * 2},
        {"suppressedRecords": [{"recordType": "LESSON", "recordId": "l1", "reason": "OTHER"}]},
        {"suppressedRecords": [{"recordType": "LESSON", "recordId": "l1"}]},
        {"suppressedRecords": [suppressed("LESSON", "l1"), suppressed("LESSON", "l1")]},
    ],
    ids=[
        "empty-patch",
        "room",
        "teacher",
        "weeks-in-group-patch",
        "extra-field",
        "unknown-record-type",
        "missing-record-id",
        "two-edits-of-one-record",
        "unknown-reason",
        "missing-reason",
        "duplicate-suppressed",
    ],
)
def test_workspace_rejects_invalid_corrections(bad):
    with pytest.raises(ValidationError):
        WorkspaceChanges.model_validate(bad)
