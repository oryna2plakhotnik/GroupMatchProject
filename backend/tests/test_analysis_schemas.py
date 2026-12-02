"""Контракт AnalysisDTO (Епік 3 §6.1; api.md §7–§8). БД не потрібна.

Валідатор моделі закріплює інваріанти станів api.md §8; внутрішній опорний набір у публічний контракт не потрапляє.
"""
import json
import uuid

import pytest
from pydantic import ValidationError

from app.schemas.analysis import AnalysisDetails, AnalysisDTO, AnalysisStartIn


def _id() -> str:
    return str(uuid.uuid4())


def _details(**overrides) -> dict:
    details = {
        "schemaVersion": 2,
        "period": {"semester": "SPRING", "weekCount": 15, "effectiveWeekCount": 15},
        "scope": {
            "includedDisciplineIds": [],
            "includedGroupIds": [],
            "unaccountedDisciplineIds": [],
            "uncheckedGroupIds": [],
        },
        "disciplineAnalysis": [],
        "groupCategories": [],
        "linkedPackages": [],
        "catalog": {"disciplines": [], "groups": [], "lessons": [], "unresolvedRecords": [], "issues": []},
        "calendarOverlaps": [],
        "forcedConflicts": [],
        "overlapOverviewComplete": True,
        "registrationGuide": [],
        "warnings": [],
    }
    details.update(overrides)
    return details


def _package() -> dict:
    return {
        "id": _id(),
        "targetDisciplineId": _id(),
        "targetGroupId": _id(),
        "mode": "GLOBAL",
        "proofScope": "FULL_PLAN",
        "changes": [{"disciplineId": _id(), "fromGroupId": _id(), "toGroupId": _id()}],
        "conditions": [],
        "remainingConflicts": [],
        "isExample": True,
        "explanation": "Пакет перевірено цілком.",
    }


def _hint() -> dict:
    return {
        "disciplineId": _id(),
        "groupId": _id(),
        "kind": "FIRST_BY_LIMITED_CHOICE",
        "admissibleGroupCount": 1,
        "reserveTypes": [],
        "proofScope": "FULL_PLAN",
        "message": "Єдина допустима група.",
    }


ERROR = {"code": "INTERNAL_ERROR", "message": "Не вдалося виконати операцію.", "details": []}


def _analysis(status: str, **overrides) -> dict:
    base = {
        "id": _id(),
        "inputRevision": 3,
        "executionStatus": status,
        "coverage": None,
        "outcome": "UNDETERMINED",
        "classificationComplete": False,
        "calculatedAt": None,
        "error": None,
        "details": None,
    }
    if status == "COMPLETED":
        base.update(
            coverage="FULL",
            outcome="COMPATIBLE_SELECTION_FOUND",
            classificationComplete=True,
            calculatedAt="2026-11-23T10:00:00Z",
            details=_details(),
        )
    if status == "FAILED":
        base.update(error=ERROR)
    base.update(overrides)
    return base


# --- Коректні стани ----------------------------------------------------------------------------


@pytest.mark.parametrize("status", ["NOT_CALCULATED", "RUNNING", "FAILED", "TIMED_OUT", "COMPLETED"])
def test_valid_minimal_states(status):
    AnalysisDTO.model_validate(_analysis(status))


def test_completed_without_solution_and_partial_coverage():
    AnalysisDTO.model_validate(_analysis("COMPLETED", outcome="NO_COMPATIBLE_SOLUTION", coverage="PARTIAL"))


def test_timed_out_with_partial_details_and_proven_solution():
    details = _details(overlapOverviewComplete=False)
    AnalysisDTO.model_validate(
        _analysis("TIMED_OUT", details=details, outcome="COMPATIBLE_SELECTION_FOUND", coverage="FULL")
    )


def test_completed_with_registration_guide_for_found_solution():
    AnalysisDTO.model_validate(_analysis("COMPLETED", details=_details(registrationGuide=[_hint()])))


# --- Порушення інваріантів api.md §8 -----------------------------------------------------------


@pytest.mark.parametrize("status", ["NOT_CALCULATED", "RUNNING"])
@pytest.mark.parametrize(
    "overrides",
    [
        {"details": _details()},
        {"calculatedAt": "2026-11-23T10:00:00Z"},
        {"classificationComplete": True},
        {"outcome": "COMPATIBLE_SELECTION_FOUND"},
        {"outcome": "NO_COMPATIBLE_SOLUTION"},
    ],
)
def test_not_calculated_and_running_have_no_result(status, overrides):
    with pytest.raises(ValidationError):
        AnalysisDTO.model_validate(_analysis(status, **overrides))


@pytest.mark.parametrize("overrides", [{"error": None}, {"details": _details()}])
def test_failed_requires_error_and_no_details(overrides):
    with pytest.raises(ValidationError):
        AnalysisDTO.model_validate(_analysis("FAILED", **overrides))


@pytest.mark.parametrize(
    "overrides",
    [
        {"outcome": "NO_COMPATIBLE_SOLUTION"},
        {"classificationComplete": True},
        {"calculatedAt": "2026-11-23T10:00:00Z"},
        {"details": _details(linkedPackages=[_package()])},
        {"details": _details(registrationGuide=[_hint()])},
    ],
)
def test_timed_out_publishes_no_final_conclusions(overrides):
    with pytest.raises(ValidationError):
        AnalysisDTO.model_validate(_analysis("TIMED_OUT", **overrides))


@pytest.mark.parametrize(
    "overrides",
    [
        {"details": None},
        {"calculatedAt": None},
        {"classificationComplete": False},
        {"details": _details(overlapOverviewComplete=False)},
    ],
)
def test_completed_requires_full_result(overrides):
    with pytest.raises(ValidationError):
        AnalysisDTO.model_validate(_analysis("COMPLETED", **overrides))


def test_registration_guide_only_with_found_solution():
    payload = _analysis(
        "COMPLETED", outcome="NO_COMPATIBLE_SOLUTION", details=_details(registrationGuide=[_hint()])
    )
    with pytest.raises(ValidationError):
        AnalysisDTO.model_validate(payload)


def test_unknown_fields_are_rejected():
    with pytest.raises(ValidationError):
        AnalysisDTO.model_validate(_analysis("NOT_CALCULATED", currentSelection=[]))
    with pytest.raises(ValidationError):
        AnalysisDetails.model_validate(_details(referenceSelection=[]))


# --- Тіло POST /analysis -----------------------------------------------------------------------


@pytest.mark.parametrize("scope", ["FULL", "VERIFIED_SUBSET"])
def test_start_body_scope(scope):
    assert AnalysisStartIn.model_validate({"scope": scope}).scope == scope


@pytest.mark.parametrize("body", [{}, {"scope": "PARTIAL"}, {"scope": "FULL", "extra": 1}])
def test_start_body_validation(body):
    with pytest.raises(ValidationError):
        AnalysisStartIn.model_validate(body)


# --- Публічний контракт в OpenAPI --------------------------------------------------------------


def test_public_fields_match_contract():
    dumped = AnalysisDTO.model_validate(_analysis("COMPLETED")).model_dump(by_alias=True, mode="json")
    assert set(dumped) == {
        "id",
        "inputRevision",
        "executionStatus",
        "coverage",
        "outcome",
        "classificationComplete",
        "calculatedAt",
        "error",
        "details",
    }
    assert set(dumped["details"]) == set(_details())


def test_openapi_has_no_internal_reference_selection():
    from app.main import app

    schema = json.dumps(app.openapi(), ensure_ascii=False)
    for internal in ("referenceSelection", "ReferenceSelectionItem", "StoredAnalysisPayload",
                     "currentSelection", "exampleKind", "resultingSelection"):
        assert internal not in schema


def test_openapi_exposes_analysis_schemas():
    from app.main import app

    names = set(app.openapi()["components"]["schemas"])
    for name in ("AnalysisDTO", "AnalysisDetails", "DisciplineAnalysis", "GroupAnalysis", "SelectionCondition",
                 "SingleReplacementContext", "ChangePackage", "CalendarOverlapDTO", "ConflictDTO",
                 "RegistrationHint", "ResultWarning"):
        assert name in names, name


# --- forcedConflicts: обов'язкове у відповіді, але відсутнє у збережених до 2026-12-02 результатах (рев'ю PR #202, В4)


def test_forced_conflicts_is_required_in_openapi_response():
    from app.main import app

    schemas = app.openapi()["components"]["schemas"]
    assert "forcedConflicts" in schemas["AnalysisDetails"]["required"]


def test_stored_details_without_forced_conflicts_read_as_empty():
    stored = _details()
    del stored["forcedConflicts"]
    details = AnalysisDetails.model_validate(stored)
    assert details.forced_conflicts == []
    assert details.model_dump(by_alias=True, mode="json")["forcedConflicts"] == []
