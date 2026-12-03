"""Єдиний предикат «можливий дубль групи» (Епік 4, 4.6; #198, рев'ю PR #194, п. 3).

Виявлення (`duplicate_group_ids`) і перевірка рішення (`is_duplicate_candidate_set`) спираються на одне визначення
`is_duplicate_cluster`: та сама дисципліна, те саме позначення групи, записи щонайменше з двох різних файлів.
"""

import pytest

from app.domain.effective import EffectiveInput, Group, SourceRef, is_duplicate_candidate_set
from app.domain.schedule_records import ImportedGroup, duplicate_group_ids, is_duplicate_cluster


def member(discipline: str, name: str, file: str) -> tuple[str, str, str]:
    return (discipline, name, file)


@pytest.mark.parametrize(
    ("members", "expected"),
    [
        ([member("d1", "1", "f1"), member("d1", "1", "f2")], True),
        ([member("d1", "1", "f1"), member("d1", "1", "f2"), member("d1", "1", "f3")], True),
        ([member("d1", "1", "f1"), member("d1", "1", "f1")], False),
        ([member("d1", "1", "f1"), member("d1", "2", "f2")], False),
        ([member("d1", "1", "f1"), member("d2", "1", "f2")], False),
        ([member("d1", "1", "f1")], False),
        ([], False),
    ],
    ids=["two-files", "three-files", "one-file", "different-names", "different-disciplines", "single", "empty"],
)
def test_is_duplicate_cluster(members, expected):
    assert is_duplicate_cluster(members) is expected


def imported(group_id: str, discipline: str, name: str, file: str) -> ImportedGroup:
    return ImportedGroup(
        id=group_id, discipline_id=discipline, name=name, file_id=file, generation=1, location=f"{file}!{group_id}"
    )


def test_duplicate_group_ids_flags_exactly_the_clusters_of_the_predicate():
    groups = [
        imported("a", "d1", "1", "f1"),
        imported("b", "d1", "1", "f2"),
        imported("c", "d1", "2", "f1"),
        imported("d", "d2", "1", "f1"),
        imported("e", "d1", "3", "f1"),
        imported("f", "d1", "3", "f1"),
    ]
    flagged = duplicate_group_ids(groups)
    assert flagged == {"a", "b"}
    clusters: dict[tuple[str, str], list[ImportedGroup]] = {}
    for g in groups:
        clusters.setdefault((g.discipline_id, g.name), []).append(g)
    for cluster in clusters.values():
        is_dup = is_duplicate_cluster([(g.discipline_id, g.name, g.file_id) for g in cluster])
        assert all((g.id in flagged) is is_dup for g in cluster)


def effective_group(group_id: str, discipline: str, name: str, *files: str) -> Group:
    return Group(
        id=group_id,
        discipline_id=discipline,
        name=name,
        added_manually=not files,
        sources=[
            SourceRef(file_id=f, generation=1, record_id=f"{group_id}-{f}", location=f"{f}!{group_id}") for f in files
        ],
    )


def records_of(*groups: Group) -> list[tuple[Group, SourceRef | None]]:
    """Записи груп, як їх знаходить `EffectiveInput.group_record`: перше джерело кожної групи."""
    return [(g, g.sources[0] if g.sources else None) for g in groups]


def test_candidate_set_accepts_what_the_detection_flags():
    assert is_duplicate_candidate_set(
        records_of(effective_group("a", "d1", "1", "f1"), effective_group("b", "d1", "1", "f2"))
    )


def test_candidate_set_accepts_records_of_a_merged_group():
    merged = effective_group("a", "d1", "1", "f1", "f2")

    assert is_duplicate_candidate_set([(merged, merged.sources[0]), (merged, merged.sources[1])])


@pytest.mark.parametrize(
    "records",
    [
        records_of(effective_group("a", "d1", "1", "f1"), effective_group("b", "d1", "1", "f1")),
        records_of(effective_group("a", "d1", "1", "f1"), effective_group("b", "d1", "2", "f2")),
        records_of(effective_group("a", "d1", "1", "f1"), effective_group("b", "d2", "1", "f2")),
        records_of(effective_group("a", "d1", "1", "f1"), effective_group("b", "d1", "1")),
    ],
    ids=["same-file", "different-names", "different-disciplines", "manual-group"],
)
def test_candidate_set_rejects_what_the_detection_does_not_flag(records):
    assert not is_duplicate_candidate_set(records)


def test_effective_input_finds_group_by_group_id_or_absorbed_record_id():
    merged = effective_group("a", "d1", "1", "f1", "f2")
    manual = effective_group("m", "d1", "7")
    effective = EffectiveInput(
        disciplines=[], groups=[merged, manual], lessons=[], issues=[], readiness="PARTIAL", effective_week_count=15
    )

    assert effective.group_record("a") == (merged, merged.sources[0])
    assert effective.group_record("a-f2") == (merged, merged.sources[1])
    assert effective.group_record("m") == (manual, None)
    assert effective.group_record("unknown") is None
