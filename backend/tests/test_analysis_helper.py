"""Страхувальні тести допоміжного модуля контрольних наборів (Епік 3 §11.1). Не викликають `analyze`, БД не потрібна."""

from analysis_examples import D1, build, lecture, practice


def test_lecture_helper_is_one_lesson_shared_by_all_groups():
    """Лекція — одне заняття з groupIds усіх груп дисципліни."""
    example = build(
        "Лекція",
        [
            lecture("А", "Пт", "10:20", "11:40"),
            practice("А1", "Пн", "08:30", "09:50"),
            practice("А2", "Вт", "08:30", "09:50"),
        ],
    )
    lectures = [lesson for lesson in example.snapshot.lessons if lesson.type == "LECTURE"]
    assert len(lectures) == 1
    assert set(lectures[0].group_ids) == {example.g("А1"), example.g("А2")}
    assert all(lectures[0].id in group.lesson_ids for group in example.snapshot.groups)


def test_d1_catalog_has_five_practice_groups_and_one_lecture_shared_by_both_a_groups():
    """Каталог D1 (requirements.md §6): 5 практичних груп і 1 лекція А — одне заняття для А1 і А2."""
    lectures = [lesson for lesson in D1.snapshot.lessons if lesson.type == "LECTURE"]
    assert len(lectures) == 1 and len(lectures[0].group_ids) == 2
    assert len(D1.snapshot.groups) == 5
