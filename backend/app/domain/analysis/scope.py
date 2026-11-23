"""Область перевірки аналізу (domain-model.md §4, §6.1; Епік 3 §6.4; api.md §7 «VERIFIED_SUBSET»).

Порядок усіх переліків — за id: результат не залежить від порядку вхідних списків (НП-4).
"""

from dataclasses import dataclass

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

    def dto(self) -> AnalysisScope:
        return AnalysisScope(
            # NO_SCHEDULED_CLASSES врахована, але вибору не потребує: її груп у includedGroupIds немає (§4).
            included_discipline_ids=sorted({*self.included, *self.no_choice}),
            included_group_ids=[g for d in self.included for g in self.complete_groups[d]],
            unaccounted_discipline_ids=list(self.unaccounted),
            unchecked_group_ids=list(self.unchecked_groups),
        )

    def partial_data_discipline_ids(self, group_discipline: dict[str, str]) -> list[str]:
        """Невраховані дисципліни й дисципліни з UNCHECKED-групами (api.md §8, PARTIAL_DATA)."""
        ids = set(self.unaccounted) | {group_discipline[g] for g in self.unchecked_groups}
        return sorted(ids)


def build_scope(snapshot: AnalysisSnapshot) -> Scope:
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

    included = tuple(sorted(d.id for d in snapshot.disciplines if d.id not in no_choice and complete.get(d.id)))
    unaccounted = tuple(
        sorted(d.id for d in snapshot.disciplines if d.id not in no_choice and d.id not in set(included))
    )
    return Scope(
        included=included,
        complete_groups={d: tuple(sorted(complete[d])) for d in included},
        no_choice=tuple(sorted(no_choice)),
        unaccounted=unaccounted,
        unchecked_groups=tuple(sorted(unchecked)),
        coverage="PARTIAL" if unchecked or unaccounted else "FULL",
    )
