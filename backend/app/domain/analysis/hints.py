"""Орієнтири запису `RegistrationHint` (US-22; domain-model.md §10; api.md §8; Епік 3 §6.7, §14 п. 7).

Орієнтир — похідне від уже обчислених категорій: нічого не перераховується й не шукається. Він описує обмеженість
вибору (скільки різних допустимих груп має дисципліна і який резерв вони дають), а не вільні місця чи конкуренцію
(НП-5), і не задає черги: усередині виду підказки порядок лише за `disciplineId`, числового `rank` немає.

- `FIRST_BY_LIMITED_CHOICE` — дисципліна з однією допустимою групою (`ONLY_COMPATIBLE`; за PARTIAL —
  `ONLY_VERIFIED_OPTION`), `groupId` заповнено. За PARTIAL це не безумовна позначка: `proofScope = VERIFIED_SUBSET`
  і в тексті «лише для перевіреної частини» (рішення §14.7, 28.11).
- `OPTIONS_OVERVIEW` — дисципліна з двома й більше допустимими групами; `groupId = null`; `reserveTypes` — типи
  її альтернатив (`SINGLE`, `LINKED`) у фіксованому порядку.

Дисципліни без вибору групи й невраховані (`admissibleGroupCount = null`) підказок не мають. Умови наявності
(`COMPLETED`, завершена категоризація, спільне рішення) перевіряє виклик у `analyze()`.
"""

from app.schemas.analysis import (
    Coverage,
    DisciplineAnalysis,
    GroupAnalysis,
    ProofScope,
    RegistrationHint,
    ReplacementType,
)

_RESERVE_ORDER: tuple[ReplacementType, ...] = ("SINGLE", "LINKED")
_RESERVE_TEXT = {
    ("SINGLE",): "окремі заміни",
    ("LINKED",): "пов'язані заміни",
    ("SINGLE", "LINKED"): "окремі та пов'язані заміни",
}
_SCOPE_NOTE = "Орієнтир показує можливість поєднати дисципліни та не враховує вільних місць і конкуренції."
_PARTIAL_NOTE = "Лише для перевіреної частини: неперевірені групи й дисципліни в розрахунок не входять."


def registration_hints(
    coverage: Coverage | None,
    disciplines: list[DisciplineAnalysis],
    groups: list[GroupAnalysis],
) -> list[RegistrationHint]:
    proof: ProofScope = "FULL_PLAN" if coverage == "FULL" else "VERIFIED_SUBSET"
    feasible: dict[str, list[str]] = {}
    reserve: dict[str, set[ReplacementType]] = {}
    for group in groups:
        if group.compatibility == "FEASIBLE":
            feasible.setdefault(group.discipline_id, []).append(group.group_id)
        if group.replacement_type is not None:
            reserve.setdefault(group.discipline_id, set()).add(group.replacement_type)

    first: list[RegistrationHint] = []
    overview: list[RegistrationHint] = []
    for discipline in disciplines:
        count = discipline.admissible_group_count
        if not count:
            continue
        candidates = feasible.get(discipline.discipline_id, [])
        # Кількість рахується з тих самих FEASIBLE-груп (categories.py, local.py): розбіжність — помилка обчислення,
        # а не підстава показати орієнтир з вигаданою групою чи кількістю.
        if len(candidates) != count:
            raise RuntimeError("Кількість допустимих груп дисципліни не збігається з її FEASIBLE-групами")
        if count == 1:
            first.append(
                RegistrationHint(
                    discipline_id=discipline.discipline_id,
                    group_id=candidates[0],
                    kind="FIRST_BY_LIMITED_CHOICE",
                    admissible_group_count=1,
                    reserve_types=[],
                    proof_scope=proof,
                    message=_message(
                        "Першочергово за обмеженістю вибору: допустима лише одна група сумісного набору.",
                        proof,
                    ),
                )
            )
        else:
            types = tuple(t for t in _RESERVE_ORDER if t in reserve.get(discipline.discipline_id, set()))
            # Кожна допустима група, крім опорної, має тип заміни (categories.py, local.py): за двох і більше груп
            # порожній резерв — помилка обчислення, а не підстава подати орієнтир без резерву.
            if not types:
                raise RuntimeError("Дисципліна з кількома допустимими групами не має альтернатив")
            overview.append(
                RegistrationHint(
                    discipline_id=discipline.discipline_id,
                    group_id=None,
                    kind="OPTIONS_OVERVIEW",
                    admissible_group_count=count,
                    reserve_types=list(types),
                    proof_scope=proof,
                    message=_message(f"Допустимих груп: {count}; резерв — {_RESERVE_TEXT[types]}.", proof),
                )
            )
    return sorted(first, key=_by_discipline) + sorted(overview, key=_by_discipline)


def _by_discipline(hint: RegistrationHint) -> str:
    return hint.discipline_id


def _message(lead: str, proof: ProofScope) -> str:
    text = f"{lead} {_SCOPE_NOTE}"
    return f"{text} {_PARTIAL_NOTE}" if proof == "VERIFIED_SUBSET" else text
