"""Неминучість конкретної пари занять — `isInevitable` / `proofScope` (domain-model.md §9; api.md §8; Епік 3 §6.5).

Пара неминуча, якщо перетинається в кожній повній комбінації області перевірки (по одній COMPLETE-групі кожної
врахованої дисципліни, що потребує вибору). Заняття входить до кожної комбінації рівно тоді, коли воно обов'язкове
для всіх COMPLETE-груп своєї дисципліни (спільна лекція або заняття єдиної повної групи), тож перебір комбінацій
не потрібен: пара неминуча, якщо обидва її заняття такі.

- `true` / `FULL_PLAN` — лише за `coverage = FULL` (за PARTIAL неперевірена група могла б дозволити уникнути пари);
- `false` — пару можна уникнути: обидва заняття в області перевірки й існує конкретна повна комбінація
  (по одній COMPLETE-групі кожної врахованої дисципліни), яка сумісна в усіх вибраних групах і не містить цієї пари.
  Свідок — опорний вибір пошуку (`reference`), знайдений `SelectionSearch`. Локальної ознаки «заняття не в кожній
  групі» недостатньо: інша група дисципліни може конфліктувати з рештою вибору. Тому без спільного рішення (F = ∅,
  П-1) сумісної комбінації немає, і `false` не встановлюється. `proofScope` — `FULL_PLAN` за FULL і
  `VERIFIED_SUBSET` за PARTIAL (domain-model.md §9: `false` за PARTIAL допустимий; `false` не обов'язкове);
- `null` / `null` — в усіх інших випадках: ALTERNATIVE_GROUPS, пари із заняттями поза областю перевірки, немає
  спільного рішення, усувність не доведена.
Сам факт відсутності спільного рішення пари неминучими не робить.

Бюджет тут не перевіряється: кроки лінійні за кількістю вже знайдених перетинів і мають O(1) на пару (належність
множині), нового пошуку немає — використовується вже знайдений опорний вибір, тож необмеженої ділянки між
перевірками немає (Епік 3 §6.5). Огляд перетинів лишається останнім етапом, що витрачає бюджет (порядок бюджету —
PR #172, `test_analysis_budget_order.py`).
"""

from app.domain.analysis.model import AnalysisSnapshot
from app.domain.analysis.scope import Scope
from app.domain.analysis.search import Selection
from app.schemas.analysis import CalendarOverlapDTO

_INEVITABLE = "Ці заняття обов'язкові в кожній повній комбінації врахованих груп: перетин неминучий за повних даних."
_AVOIDABLE = "Цей перетин можна уникнути: існує перевірена сумісна повна комбінація груп без цієї пари."
# Накладку в межах групи уникають вибором іншої групи; без цього `false` читається як «накладки немає».
_AVOIDABLE_INTERNAL = (
    "Накладку можна уникнути вибором іншої групи цієї дисципліни: "
    "існує перевірена сумісна повна комбінація груп без цієї пари."
)
# За PARTIAL комбінація складена лише з повних груп: неперевірені групи не враховано (AGENTS.md §6).
_VERIFIED_PART = " Лише для перевіреної частини: неперевірені групи й дисципліни не враховано."


class Inevitability:
    def __init__(self, snapshot: AnalysisSnapshot, scope: Scope):
        self._full = scope.coverage == "FULL"
        lessons_of = {g.id: set(g.lesson_ids) for g in snapshot.groups}
        self._lessons_of = lessons_of
        # Заняття, обов'язкові для кожної COMPLETE-групи своєї врахованої дисципліни.
        self._in_every_selection: set[str] = set()
        # Заняття в області перевірки: належать хоча б одній COMPLETE-групі врахованої дисципліни.
        self._in_scope: set[str] = set()
        for discipline in scope.included:
            groups = [lessons_of[g] for g in scope.complete_groups[discipline]]
            self._in_every_selection |= set.intersection(*groups) if groups else set()
            for lessons in groups:
                self._in_scope |= lessons

    def pair_is_inevitable(self, first: str, second: str) -> bool:
        return self._full and first in self._in_every_selection and second in self._in_every_selection

    def pair_is_avoidable(self, first: str, second: str, witness: set[str] | None) -> bool:
        """Обидва заняття в області, а `witness` — заняття сумісного повного вибору — не містить обох.

        Свідок сумісний, тож перетинні заняття не можуть бути в ньому разом, і за наявності свідка умова виконана для
        кожної пари в області. Явну перевірку лишено як захист інваріанта «false має конкретного свідка»: якщо
        предикат перетину в огляді й у пошуку колись розійдуться, пара не отримає `false` без доказу."""
        if witness is None or first not in self._in_scope or second not in self._in_scope:
            return False
        return not (first in witness and second in witness)

    def apply(self, overlaps: list[CalendarOverlapDTO], reference: Selection | None) -> list[CalendarOverlapDTO]:
        """Перетини з установленою неминучістю; геометрія й вид пари не змінюються.

        `reference` — сумісний повний вибір (дисципліна → група) або `None`, якщо спільного рішення немає."""
        result = []
        scope = "FULL_PLAN" if self._full else "VERIFIED_SUBSET"
        witness = None if reference is None else {i for group in reference.values() for i in self._lessons_of[group]}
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
            elif overlap.kind != "ALTERNATIVE_GROUPS" and self.pair_is_avoidable(*overlap.lesson_ids, witness):
                if overlap.kind == "INTERNAL_GROUP":
                    explanation = f"{overlap.explanation} {_AVOIDABLE_INTERNAL}"
                else:
                    explanation = _AVOIDABLE
                if not self._full:
                    explanation += _VERIFIED_PART
                overlap = overlap.model_copy(
                    update={"is_inevitable": False, "proof_scope": scope, "explanation": explanation}
                )
            result.append(overlap)
        return result
