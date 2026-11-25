"""Спільні для сервісів мутацій допоміжні функції (епік 2 §6.5).

`mutation_dto` — єдине місце, де `Mutation` перетворюється на `MutationDTO`: частина 3.6 (скидання результату
аналізу, `resultReset`) змінить лише його.
"""

from app.domain.effective import Discipline
from app.schemas.common import MutationDTO
from app.services.access import Mutation
from app.services.errors import not_found
from app.services.input import LoadedInput


def discipline_or_404(loaded: LoadedInput, raw_discipline_id: str) -> Discipline:
    discipline = loaded.effective.discipline(raw_discipline_id)
    if discipline is None:
        # Чужа, невідома дисципліна або запис іншого семестру не розкриваються (api.md §2).
        raise not_found()
    return discipline


def mutation_dto(result: Mutation) -> MutationDTO:
    return MutationDTO(changed=result.changed, affected_entity_ids=result.affected_ids, result_reset=False)
