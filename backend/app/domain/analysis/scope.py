"""Область перевірки аналізу (domain-model.md §4, §6.1; Епік 3 §6.4; api.md §7 «VERIFIED_SUBSET»).

Порядок усіх переліків — за id: результат не залежить від порядку вхідних списків (НП-4).
"""

from dataclasses import dataclass, field

from app.domain.analysis.fixed import FixedLessons
from app.domain.analysis.model import AnalysisSnapshot
from app.schemas.analysis import AnalysisScope, Coverage


@dataclass(frozen=True)
class Scope:
    # Враховані дисципліни, що потребують вибору групи, і їхні COMPLETE-групи.
    included: tuple[str, ...]
    complete_groups: dict[str, tuple[str, ...]]
    # Дисципліни з підтвердженою відсутністю планових занять: вибору групи не потребують.
    no_choice: tuple[str, ...]
    unaccounted: tuple[str, ...]
    unchecked_groups: tuple[str, ...]
    coverage: Coverage
    # Дисципліни з фіксованими лекціями (без вибору групи або без груп): службова група бере участь в аналізі як єдина
    # група (fixed.py).
    fixed_groups: dict[str, str] = field(default_factory=dict)
    # Дисципліни з фіксованими лекціями без відомих координат (покриття PARTIAL).
    incomplete_fixed: tuple[str, ...] = ()

    @property
    def fixed_disciplines(self) -> frozenset[str]:
        return frozenset(self.fixed_groups)

    def dto(self) -> AnalysisScope:
        return AnalysisScope(
            # NO_SCHEDULED_CLASSES врахована, але вибору не потребує: її груп у includedGroupIds немає (§4).
            # Дисципліна з фіксованою лекцією без груп і без позначки бере участь у пошуку, але не врахована.
            included_discipline_ids=sorted({*self.included, *self.no_choice} - set(self.unaccounted)),
            included_group_ids=[
                g for d in self.included for g in self.complete_groups[d] if d not in self.fixed_groups
            ],
            unaccounted_discipline_ids=list(self.unaccounted),
            unchecked_group_ids=list(self.unchecked_groups),
        )

    def partial_data_discipline_ids(self, group_discipline: dict[str, str]) -> list[str]:
        """Невраховані дисципліни й дисципліни з UNCHECKED-групами (api.md §8, PARTIAL_DATA)."""
        ids = set(self.unaccounted) | set(self.incomplete_fixed) | {group_discipline[g] for g in self.unchecked_groups}
        return sorted(ids)


def build_scope(snapshot: AnalysisSnapshot, fixed: FixedLessons | None = None) -> Scope:
    fixed = fixed or FixedLessons()
    no_choice = {d.id for d in snapshot.disciplines if d.status == "NO_SCHEDULED_CLASSES"}
    complete: dict[str, list[str]] = {}
    unchecked: list[str] = []
    for group in snapshot.groups:
        if group.discipline_id in no_choice:
            continue
        if group.status == "COMPLETE":
            complete.setdefault(group.discipline_id, []).append(group.id)
        else:
            unchecked.append(group.id)

    fixed_groups = {g.discipline_id: g.id for g in fixed.groups}
    for discipline_id, group_id in fixed_groups.items():
        complete[discipline_id] = [group_id]

    included = tuple(
        sorted(
            d.id for d in snapshot.disciplines if (d.id not in no_choice or d.id in fixed_groups) and complete.get(d.id)
        )
    )
    unverified = set(fixed.unverified)
    unaccounted = tuple(
        sorted(
            d.id
            for d in snapshot.disciplines
            if d.id not in no_choice and (d.id not in set(included) or d.id in unverified)
        )
    )
    return Scope(
        included=included,
        complete_groups={d: tuple(sorted(complete[d])) for d in included},
        no_choice=tuple(sorted(no_choice)),
        unaccounted=unaccounted,
        unchecked_groups=tuple(sorted(unchecked)),
        coverage="PARTIAL" if unchecked or unaccounted or fixed.incomplete else "FULL",
        fixed_groups=fixed_groups,
        incomplete_fixed=fixed.incomplete,
    )
