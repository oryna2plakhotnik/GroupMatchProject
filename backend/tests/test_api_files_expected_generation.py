"""PUT /files/{id}: поле форми `expectedGeneration` — лише десяткове ціле з ASCII-цифр (issue #149; api.md §5).

`int()` приймає пробіли, знак, підкреслення й нелатинські цифри; за контрактом це не `integer`, а некоректна
форма: 400 `INVALID_MULTIPART`, файл не змінюється.
"""
import pytest
from conftest import API, fixture_bytes
from sqlalchemy import text

SAMPLE = fixture_bytes("inp_sample_2025_2026.pdf")

# Кожне значення `int()` перетворив би на число (крім "", "1.0" і "-1": перше й друге дають ValueError, третє —
# валідне ціле, яке було б лише 409). Усі мають давати однакову відповідь.
BAD_VALUES = [" 1 ", "+1", "١", "1_0", "", "1.0", "-1"]


def _failed_inp(new_session):
    s = new_session()
    r = s.upload([("INP", "x.pdf", fixture_bytes("not_an_inp.pdf"))])
    assert r.status_code == 200, r.text
    file = r.json()["data"]["items"][0]["file"]
    assert (file["status"], file["generation"]) == ("FAILED", 1)
    return s, file


def _replace(s, file_id: str, generation: str):
    return s.client.put(
        f"{API}/files/{file_id}",
        data={"expectedGeneration": generation, "acceptDependentChangesLoss": "false"},
        files=[("file", ("inp.pdf", SAMPLE, "application/octet-stream"))],
        headers=s.headers(s.revision),
    )


def _row(db, file_id: str) -> dict:
    with db.connect() as conn:
        row = conn.execute(text("SELECT * FROM source_files WHERE id = :id"), {"id": file_id}).one()
    return dict(row._mapping)


@pytest.mark.parametrize("value", BAD_VALUES)
def test_replace_rejects_non_ascii_decimal_expected_generation(new_session, db, value):
    s, file = _failed_inp(new_session)
    before = _row(db, file["id"])

    r = _replace(s, file["id"], value)

    assert r.status_code == 400, r.text
    assert r.json()["error"]["code"] == "INVALID_MULTIPART"
    assert _row(db, file["id"]) == before  # статус, generation, вміст і час зміни — без змін


def test_replace_after_rejected_value_still_works_with_plain_integer(new_session):
    s, file = _failed_inp(new_session)
    for value in BAD_VALUES:
        assert _replace(s, file["id"], value).status_code == 400

    r = _replace(s, file["id"], "1")

    assert r.status_code == 200, r.text
    assert r.json()["data"]["file"]["generation"] == 2
