"""Заміна опрацьованого файлу й `GET /files/{id}/replacement-impact` (Епік 8, 8.4; US-05.2;
`docs/epics/08-data-corrections.md` §5, §6.6, §11; api.md §5; data-model.md §8, §9).
Тести зафіксовано до реалізації; потребують `TEST_DATABASE_URL`.

Контракт, на який спираються тести (сформульовано за цитатами джерел, неоднозначні місця — у кінці модуля):

- залежними від файлу є: правки (`recordEdits`) і видалення (`suppressedRecords`) його записів, зіставлення його курсів,
  ручні групи й заняття, прив'язані до його записів, рішення щодо дублів. Для ІНП записи отримують нові `id` під
  час кожного розбору (епік §6.6), тож залежними стають також правки типу й семестру, усі зіставлення та всі ручні
  групи й заняття дисциплін ІНП. `affectedEditCount` рахує і правки, і видалення (`SuppressedRecord`);
- незалежні джерела й ручні записи без залежності від замінюваного файлу зберігаються;
- без залежних змін підтвердження не потрібне (`acceptDependentChangesLoss = false` допустимий);
- успішна заміна скидає підтвердження зачеплених груп і зіставлень, ІНП — ще й `planListConfirmed`.

Заміна FAILED-файлу (`test_api_files*.py`) не змінюється.
"""

import pytest
from conftest import API, fixture_bytes
from test_api_confirmation_schedule import confirm_group, group_id, schedule_of, session_with
from test_api_corrections_imported import (
    CONFIRMED,
    GROUP_1_ROW,
    GROUP_2_ROW,
    LECTURE_ROW,
    MONDAY,
    OPTIMIZATION,
    TUESDAY,
    WEDNESDAY,
    error_of,
    find_group,
    find_lesson,
    lesson_on,
    stored_changes,
)
from test_api_corrections_result import stub_analyze  # noqa: F401  (фікстура підміни аналізу)
from test_api_mapping import MATH_STATISTICS, discipline_id, revision

OPT_COURSE = f"{OPTIMIZATION}, Тестенко А.Б."
OPT_ROW = {"day": "Четвер", "time": "13:30-14:50", "course": OPT_COURSE, "group": "1", "weeks": "2-11"}
PRACTICE = {
    "type": "PRACTICE",
    "day": 5,
    "startTime": "13:30",
    "endTime": "14:50",
    "weeks": list(range(1, 15)),
    "room": None,
    "teacher": None,
}
IMPACT_KEYS = {
    "fileId",
    "generation",
    "affectedEditCount",
    "affectedManualEntityIds",
    "affectedMappingDisciplineIds",
    "affectedDuplicateDecisionCount",
}


# --- допоміжні функції ------------------------------------------------------------------------------


def new_schedule_a() -> bytes:
    """Інший вміст файлу A: група «1» з іншими тижнями."""
    from test_parser_schedule_xlsx import row

    return schedule_of(
        LECTURE_ROW, row(day="Вівторок", time="8:30-9:50", course=LECTURE_ROW[2], group="1", weeks="2-12"), GROUP_2_ROW
    )


class Rich:
    """Сесія з двома розкладами (A: «Математична статистика», B: «Методи оптимізації»), правками й ручними записами."""

    def __init__(self, new_session):
        from test_parser_schedule_xlsx import row

        # Байти B зберігаються: книга XLSX містить мітку часу, тож повторна збірка дала б інший хеш (не дубль).
        self.b_bytes = schedule_of(row(**OPT_ROW))
        self.s = s = session_with(new_session, schedule_of(LECTURE_ROW, GROUP_1_ROW, GROUP_2_ROW), self.b_bytes)
        data = s.input()
        self.math = discipline_id(data, MATH_STATISTICS)
        self.opt = discipline_id(data, OPTIMIZATION)
        for disciplineid, name in ((self.math, MATH_STATISTICS), (self.opt, OPTIMIZATION)):
            course_ids = [c["id"] for c in data["scheduleCourses"] if c["name"] == name]
            mapped = s.put(f"/disciplines/{disciplineid}/mapping", json={"courseRecordIds": course_ids})
            assert mapped.status_code == 200
        data = s.input()
        math_course = next(c for c in data["scheduleCourses"] if c["name"] == MATH_STATISTICS)
        opt_course = next(c for c in data["scheduleCourses"] if c["name"] == OPTIMIZATION)
        self.file_a = next(f for f in data["files"] if f["id"] == math_course["fileId"])
        self.file_b = next(f for f in data["files"] if f["id"] == opt_course["fileId"])
        self.inp = next(f for f in data["files"] if f["sourceType"] == "INP")
        self.g1, self.g2 = group_id(data, "1"), group_id(data, "2")
        self.tuesday, self.wednesday = lesson_on(data, TUESDAY), lesson_on(data, WEDNESDAY)
        self.b_lesson = next(x for x in data["lessons"] if x["disciplineId"] == self.opt)

        # Правки й видалення записів файлу A (2), правка запису файлу B (1), правка типу дисципліни ІНП (1).
        assert s.patch(f"/lessons/{self.tuesday['id']}", json={"weeks": [8, 9]}).status_code == 200
        assert s.delete(f"/lessons/{self.wednesday['id']}{CONFIRMED}").status_code == 200
        assert s.patch(f"/lessons/{self.b_lesson['id']}", json={"weeks": [5, 6]}).status_code == 200
        assert s.patch(f"/disciplines/{self.math}", json={"type": "ELECTIVE_PROFESSIONAL"}).status_code == 200
        # Ручні записи: група з заняттям (не залежить від файлу A) і заняття в імпортованій групі A (залежне).
        self.manual_group = s.post(f"/disciplines/{self.math}/groups", json={"name": "М"}).json()["data"]["groupId"]
        self.manual_group_lesson = self._manual_lesson([self.manual_group])
        self.manual_on_g1 = self._manual_lesson([self.g1])
        assert confirm_group(s, self.g1).status_code == 200
        assert s.post("/input/confirm", json={"confirmPlanList": True, "periodConfirmations": []}).status_code == 200

    def _manual_lesson(self, groups: list[str]) -> str:
        r = self.s.post(f"/disciplines/{self.math}/lessons", json={**PRACTICE, "groupIds": groups})
        assert r.status_code == 201, r.text
        return r.json()["data"]["lessonId"]

    def impact(self, file: dict, session=None):
        return (session or self.s).get(f"/files/{file['id']}/replacement-impact")

    def replace(self, file: dict, content: bytes, *, accept: bool, filename: str = "new.xlsx", **kwargs):
        return put_replace(self.s, file, content, accept=accept, filename=filename, **kwargs)


def put_replace(s, file: dict, content: bytes, *, accept: bool, generation=None, revision_=None, filename="new.xlsx"):
    gen = file["generation"] if generation is None else generation
    rev = s.revision if revision_ is None else revision_
    r = s.client.put(
        f"{API}/files/{file['id']}",
        data={"expectedGeneration": str(gen), "acceptDependentChangesLoss": "true" if accept else "false"},
        files=[("file", (filename, content, "application/octet-stream"))],
        headers=s.headers(rev),
    )
    s._track(r)
    return r


def file_of(s, file_id: str) -> dict:
    return next(f for f in s.input()["files"] if f["id"] == file_id)


def impact_data(response) -> dict:
    assert response.status_code == 200, response.text
    return response.json()["data"]


@pytest.fixture
def rich(new_session):
    return Rich(new_session)


# --- GET /files/{id}/replacement-impact -------------------------------------------------------------


def test_impact_has_the_contract_shape_and_changes_nothing(rich):
    before = revision(rich.s)
    data = impact_data(rich.impact(rich.file_a))

    assert set(data) == IMPACT_KEYS
    assert data["fileId"] == rich.file_a["id"] and data["generation"] == rich.file_a["generation"]
    assert revision(rich.s) == before
    assert file_of(rich.s, rich.file_a["id"]) == rich.file_a
    assert impact_data(rich.impact(rich.file_a)) == data, "повторний запит дає ту саму відповідь"


def test_schedule_impact_lists_its_edits_manual_entities_and_mappings(rich):
    data = impact_data(rich.impact(rich.file_a))

    assert data["affectedEditCount"] == 2, "правка заняття й видалення заняття файлу A"
    assert data["affectedManualEntityIds"] == [rich.manual_on_g1]
    assert data["affectedMappingDisciplineIds"] == [rich.math]
    assert data["affectedDuplicateDecisionCount"] == 0


def test_impact_of_another_schedule_file_does_not_include_foreign_records(rich):
    data = impact_data(rich.impact(rich.file_b))

    assert data["affectedEditCount"] == 1
    assert data["affectedManualEntityIds"] == []
    assert data["affectedMappingDisciplineIds"] == [rich.opt]


def test_inp_impact_includes_type_edits_all_mappings_and_manual_entities_of_its_disciplines(rich):
    data = impact_data(rich.impact(rich.inp))

    assert data["affectedEditCount"] == 1, "правка типу дисципліни ІНП"
    assert set(data["affectedManualEntityIds"]) == {rich.manual_group, rich.manual_group_lesson, rich.manual_on_g1}
    assert sorted(data["affectedMappingDisciplineIds"]) == sorted([rich.math, rich.opt])
    assert data["affectedDuplicateDecisionCount"] == 0


def test_impact_of_a_file_without_dependents_is_empty(new_session):
    s = session_with(new_session, schedule_of(LECTURE_ROW, GROUP_1_ROW))
    file = next(f for f in s.input()["files"] if f["sourceType"] == "SCHEDULE")

    data = impact_data(s.get(f"/files/{file['id']}/replacement-impact"))

    assert data["affectedEditCount"] == 0 and data["affectedManualEntityIds"] == []
    assert data["affectedMappingDisciplineIds"] == [] and data["affectedDuplicateDecisionCount"] == 0


def test_impact_of_a_failed_file_is_empty(new_session):
    s = new_session("SPRING")
    s.upload([("SCHEDULE", "bad.xlsx", fixture_bytes("schedule_not_a_template.xlsx"))])
    failed = next(f for f in s.input()["files"] if f["status"] == "FAILED")

    data = impact_data(s.get(f"/files/{failed['id']}/replacement-impact"))

    assert data["affectedEditCount"] == 0 and data["affectedManualEntityIds"] == []
    assert data["affectedMappingDisciplineIds"] == [] and data["affectedDuplicateDecisionCount"] == 0


def test_impact_of_a_foreign_or_unknown_file_is_404(rich, new_session):
    stranger = new_session("SPRING")

    error_of(rich.impact(rich.file_a, stranger), 404, "RESOURCE_NOT_FOUND")
    error_of(stranger.get("/files/00000000-0000-4000-8000-000000000000/replacement-impact"), 404, "RESOURCE_NOT_FOUND")


# --- PUT /files/{id} для опрацьованого файлу --------------------------------------------------------


def test_replace_without_confirmation_is_409_and_changes_nothing(rich, db):
    s = rich.s
    before, changes_before = revision(s), stored_changes(db, s)

    error_of(rich.replace(rich.file_a, new_schedule_a(), accept=False), 409, "REPLACEMENT_CONFIRMATION_REQUIRED")

    assert revision(s) == before
    assert file_of(s, rich.file_a["id"])["generation"] == rich.file_a["generation"]
    assert stored_changes(db, s) == changes_before
    assert find_lesson(s, rich.tuesday["id"])["weeks"] == [8, 9], "правки лишаються"


def test_replace_without_dependents_needs_no_confirmation(new_session):
    s = session_with(new_session, schedule_of(LECTURE_ROW, GROUP_1_ROW))
    file = next(f for f in s.input()["files"] if f["sourceType"] == "SCHEDULE")
    before = revision(s)

    r = put_replace(s, file, new_schedule_a(), accept=False)

    assert r.status_code == 200, r.text
    data = r.json()["data"]
    assert data["file"]["id"] == file["id"] and data["file"]["generation"] == file["generation"] + 1
    assert data["removedDependentChanges"] == {
        "editCount": 0,
        "manualEntityIds": [],
        "mappingDisciplineIds": [],
        "duplicateDecisionCount": 0,
    }
    assert data["mutation"]["changed"] is True and revision(s) == before + 1


def test_confirmed_replace_removes_only_dependent_changes_of_this_file(rich, db):
    s = rich.s
    expected = impact_data(rich.impact(rich.file_a))
    before = revision(s)

    r = rich.replace(rich.file_a, new_schedule_a(), accept=True)

    assert r.status_code == 200, r.text
    data = r.json()["data"]
    assert data["file"]["generation"] == rich.file_a["generation"] + 1
    assert data["removedDependentChanges"] == {
        "editCount": expected["affectedEditCount"],
        "manualEntityIds": expected["affectedManualEntityIds"],
        "mappingDisciplineIds": expected["affectedMappingDisciplineIds"],
        "duplicateDecisionCount": expected["affectedDuplicateDecisionCount"],
    }
    assert revision(s) == before + 1

    stored = stored_changes(db, s)
    assert [(e["recordType"], e["recordId"]) for e in stored["recordEdits"]] == [("LESSON", rich.b_lesson["id"])]
    assert stored["suppressedRecords"] == [], "видалення записів файлу A прибрано"
    assert [m["disciplineId"] for m in stored["mappings"]] == [rich.opt], "зіставлення файлу A прибрано, B лишилось"
    assert rich.g1 not in stored["confirmedGroupIds"]
    assert find_lesson(s, rich.b_lesson["id"])["weeks"] == [5, 6], "правка запису іншого файлу збережена (US-05.2)"
    assert find_lesson(s, rich.manual_on_g1) is None, "ручне заняття залежної групи прибрано"
    assert find_lesson(s, rich.manual_group_lesson) is not None, "незалежний ручний запис збережено"
    assert find_group(s, rich.manual_group) is not None
    assert find_group(s, rich.g1) is None, "id записів нового знімка інші"
    assert {x["id"] for x in s.input()["lessons"] if x["disciplineId"] == rich.math} == {rich.manual_group_lesson}


def test_replace_keeps_the_plan_list_confirmed_for_a_schedule_but_not_for_inp(rich):
    s = rich.s
    assert s.input()["planListConfirmed"] is True

    assert rich.replace(rich.file_a, new_schedule_a(), accept=True).status_code == 200
    assert s.input()["planListConfirmed"] is True, "склад дисциплін заміна розкладу не змінює"

    inp_file = file_of(s, rich.inp["id"])
    replaced = rich.replace(inp_file, fixture_bytes("inp_with_attestation.pdf"), accept=True, filename="inp.pdf")
    assert replaced.status_code == 200, replaced.text
    assert s.input()["planListConfirmed"] is False, "заміна ІНП скидає підтвердження переліку (api.md §6)"


def test_inp_replace_removes_type_edits_mappings_and_manual_entities_of_its_disciplines(rich, db):
    s = rich.s
    expected = impact_data(rich.impact(rich.inp))

    r = rich.replace(rich.inp, fixture_bytes("inp_with_attestation.pdf"), accept=True, filename="inp.pdf")

    assert r.status_code == 200, r.text
    removed = r.json()["data"]["removedDependentChanges"]
    assert removed["editCount"] == expected["affectedEditCount"]
    assert set(removed["manualEntityIds"]) == set(expected["affectedManualEntityIds"])
    assert sorted(removed["mappingDisciplineIds"]) == sorted(expected["affectedMappingDisciplineIds"])
    stored = stored_changes(db, s)
    assert stored["disciplineTypeEdits"] == [] and stored["mappings"] == []
    assert stored["manualGroups"] == [] and stored["manualLessons"] == []
    assert stored["confirmedGroupIds"] == []
    assert {x["recordId"] for x in stored["recordEdits"]} == {rich.tuesday["id"], rich.b_lesson["id"]}
    assert [x["recordId"] for x in stored["suppressedRecords"]] == [rich.wednesday["id"]]
    # Правки й видалення записів розкладів не залежать від ІНП: їхні id не змінилися.


def test_replace_resets_the_completed_result(rich, stub_analyze):  # noqa: F811
    s = rich.s
    run = s.post("/analysis", json={"scope": "VERIFIED_SUBSET"})
    assert run.status_code == 200 and run.json()["data"]["executionStatus"] == "COMPLETED", run.text

    bad = rich.replace(rich.file_b, fixture_bytes("schedule_corrupted.xlsx"), accept=True)  # невдалий кандидат

    assert bad.status_code == 422
    assert s.get("/session").json()["data"]["analysisState"] != "NOT_CALCULATED"

    ok = rich.replace(rich.file_a, new_schedule_a(), accept=True)
    assert ok.status_code == 200, ok.text
    assert ok.json()["data"]["mutation"]["resultReset"] is True
    assert s.get("/session").json()["data"]["analysisState"] == "NOT_CALCULATED"


# --- помилки ----------------------------------------------------------------------------------------


def test_replace_with_another_generation_is_409(rich, db):
    before = revision(rich.s)

    error_of(
        rich.replace(rich.file_a, new_schedule_a(), accept=True, generation=rich.file_a["generation"] + 1),
        409,
        "FILE_GENERATION_CONFLICT",
    )

    assert revision(rich.s) == before
    assert find_lesson(rich.s, rich.tuesday["id"])["weeks"] == [8, 9]


def test_replace_with_stale_revision_is_412_and_without_if_match_is_428(rich):
    stale = rich.s.revision - 1

    error_of(rich.replace(rich.file_a, new_schedule_a(), accept=True, revision_=stale), 412, "INPUT_REVISION_MISMATCH")
    no_header = rich.s.client.put(
        f"{API}/files/{rich.file_a['id']}",
        data={"expectedGeneration": "1", "acceptDependentChangesLoss": "true"},
        files=[("file", ("x.xlsx", new_schedule_a(), "application/octet-stream"))],
        headers={"X-Session-ID": rich.s.id},
    )
    error_of(no_header, 428, "PRECONDITION_REQUIRED")


@pytest.mark.parametrize(
    ("fixture", "status", "code"),
    [
        ("schedule_corrupted.xlsx", 422, "FILE_PARSE_FAILED"),
        ("schedule_not_a_template.xlsx", 422, "FILE_PARSE_FAILED"),
        ("schedule_autumn.xlsx", 422, "FILE_PERIOD_MISMATCH"),
        ("schedule_legacy.doc", 415, "UNSUPPORTED_FILE_FORMAT"),
    ],
)
def test_failed_candidate_changes_nothing_even_with_confirmation(rich, db, fixture, status, code):
    s = rich.s
    before, changes_before = revision(s), stored_changes(db, s)

    r = rich.replace(rich.file_a, fixture_bytes(fixture), accept=True, filename=fixture)

    error_of(r, status, code)
    assert revision(s) == before
    assert file_of(s, rich.file_a["id"]) == rich.file_a
    assert stored_changes(db, s) == changes_before


def test_candidate_with_content_of_another_schedule_is_rejected_without_changes(rich, db):
    s = rich.s
    before, changes_before = revision(s), stored_changes(db, s)

    error = error_of(rich.replace(rich.file_a, rich.b_bytes, accept=True), 422, "VALIDATION_FAILED")

    assert ("/file", "INCONSISTENT_VALUE") in {(d["path"], d["code"]) for d in error["details"]}
    assert revision(s) == before and stored_changes(db, s) == changes_before


def test_replace_of_a_foreign_file_is_404(rich, new_session):
    stranger = new_session("SPRING")

    r = put_replace(stranger, rich.file_a, new_schedule_a(), accept=True, revision_=0)

    error_of(r, 404, "RESOURCE_NOT_FOUND")
    assert file_of(rich.s, rich.file_a["id"]) == rich.file_a


def test_lecture_of_replaced_schedule_belongs_to_the_groups_of_the_new_snapshot(rich):
    """Зіставлення курсів файлу A після заміни прибрано; після нового підтвердження лекція нового знімка належить
    групам нового знімка, а не старим id."""
    assert rich.replace(rich.file_a, new_schedule_a(), accept=True).status_code == 200
    data = rich.s.input()
    assert not [x for x in data["lessons"] if x["type"] == "LECTURE" and x["disciplineId"] == rich.math]
    courses = [c["id"] for c in data["scheduleCourses"] if c["name"] == MATH_STATISTICS]
    assert rich.s.put(f"/disciplines/{rich.math}/mapping", json={"courseRecordIds": courses}).status_code == 200

    data = rich.s.input()
    lecture = lesson_on(data, MONDAY)
    current_groups = {g["id"] for g in data["groups"]}
    assert lecture["groupIds"], "лекція нового знімка не лишилась без груп"
    assert set(lecture["groupIds"]) <= current_groups
    assert not {rich.g1, rich.g2} & set(lecture["groupIds"])
