"""Неминучість конкретної пари занять — `isInevitable` / `proofScope` (domain-model.md §9; api.md §8; Епік 3 §6.5).

Пара неминуча, якщо перетинається в кожній повній комбінації області перевірки (по одній COMPLETE-групі кожної
врахованої дисципліни, що потребує вибору). Заняття входить до кожної комбінації рівно тоді, коли воно обов'язкове
для всіх COMPLETE-груп своєї дисципліни (спільна лекція або заняття єдиної повної групи), тож перебір комбінацій
не потрібен: пара неминуча, якщо обидва її заняття такі.

- `true` / `FULL_PLAN` — лише за `coverage = FULL` (за PARTIAL неперевірена група могла б дозволити уникнути пари);
- `null` / `null` — в усіх інших випадках: ALTERNATIVE_GROUPS, пари із заняттями поза областю перевірки, PARTIAL і
  пари, неминучість яких не доведено. `false` не встановлюється (рішення Т1, 23.11: необов'язково).
Сам факт відсутності спільного рішення пари неминучими не робить.

Бюджет тут не перевіряється: крок лінійний за кількістю вже знайдених перетинів і має O(1) на пару (дві перевірки
належності множині), тож необмеженої ділянки між перевірками немає (Епік 3 §6.5). Огляд перетинів лишається
останнім етапом, що витрачає бюджет (порядок бюджету — PR #172, `test_analysis_budget_order.py`).
"""

from app.domain.analysis.model import AnalysisSnapshot
from app.domain.analysis.scope import Scope
from app.schemas.analysis import CalendarOverlapDTO

_INEVITABLE = "Ці заняття обов'язкові в кожній повній комбінації врахованих груп: перетин неминучий за повних даних."


class Inevitability:
    def __init__(self, snapshot: AnalysisSnapshot, scope: Scope):
        self._full = scope.coverage == "FULL"
        lessons_of = {g.id: set(g.lesson_ids) for g in snapshot.groups}
        # Заняття, обов'язкові для кожної COMPLETE-групи своєї врахованої дисципліни.
        self._in_every_selection: set[str] = set()
        for discipline in scope.included:
            groups = [lessons_of[g] for g in scope.complete_groups[discipline]]
            self._in_every_selection |= set.intersection(*groups) if groups else set()

    def pair_is_inevitable(self, first: str, second: str) -> bool:
        return self._full and first in self._in_every_selection and second in self._in_every_selection

    def apply(self, overlaps: list[CalendarOverlapDTO]) -> list[CalendarOverlapDTO]:
        """Перетини з установленою неминучістю; геометрія й вид пари не змінюються."""
        result = []
        for overlap in overlaps:
            if overlap.kind != "ALTERNATIVE_GROUPS" and self.pair_is_inevitable(*overlap.lesson_ids):
                # Для INTERNAL_GROUP підказку «перевірте дані групи» (api.md §8) зберігаємо й доповнюємо; текст
                # CROSS_DISCIPLINE («не доводить відсутності інших поєднань») неминучий перетин замінює.
                explanation = (
                    f"{overlap.explanation} {_INEVITABLE}" if overlap.kind == "INTERNAL_GROUP" else _INEVITABLE
                )
                overlap = overlap.model_copy(
                    update={"is_inevitable": True, "proof_scope": "FULL_PLAN", "explanation": explanation}
                )
            result.append(overlap)
        return result
