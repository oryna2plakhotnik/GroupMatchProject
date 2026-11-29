"""ІНП з блоком «Атестація» через API (Епік 2, #127; data-model.md §6.2; api.md §3). Потрібна TEST_DATABASE_URL.

Атестація — нормативна складова: приймається без помилки, з'являється в переліку ІНП свого семестру як
`MANDATORY` і не породжує питань про семестр (`DISCIPLINE_PERIOD_UNCONFIRMED`). Після фіксації не змінюється.
"""

from conftest import fixture_bytes


def upload(new_session, semester: str):
    s = new_session(semester)
    r = s.upload([("INP", "inp.pdf", fixture_bytes("inp_with_attestation.pdf"))])
    assert r.status_code == 200, r.text
    return s


def test_attestation_is_processed_without_error(new_session):
    data = upload(new_session, "SUMMER").input()
    assert len(data["files"]) == 1 and data["files"][0]["status"] == "PROCESSED"


def test_summer_session_lists_attestation_as_mandatory(new_session):
    data = upload(new_session, "SUMMER").input()
    listed = sorted((d["name"], d["type"]) for d in data["disciplines"])
    assert listed == [
        ("Кваліфікаційна робота", "MANDATORY"),
        ("Тестовий атестаційний екзамен", "MANDATORY"),
    ]
    assert all(d["semester"] == "SUMMER" for d in data["disciplines"])


def test_spring_session_lists_only_the_exam_of_attestation(new_session):
    data = upload(new_session, "SPRING").input()
    names = {d["name"] for d in data["disciplines"]}
    assert "Тестовий атестаційний екзамен" in names
    assert "Кваліфікаційна робота" not in names, "у весняному семестрі кваліфікаційної роботи немає (0/0)"


def test_autumn_session_has_no_attestation(new_session):
    data = upload(new_session, "AUTUMN").input()
    names = {d["name"] for d in data["disciplines"]}
    assert not names & {"Кваліфікаційна робота", "Тестовий атестаційний екзамен"}


def test_no_unconfirmed_period_issue_for_attestation(new_session):
    data = upload(new_session, "SUMMER").input()
    assert not [i for i in data["issues"] if i["code"] == "DISCIPLINE_PERIOD_UNCONFIRMED"]
