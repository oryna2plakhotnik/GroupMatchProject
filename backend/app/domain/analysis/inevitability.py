"""Неминучість конкретної пари занять — `isInevitable` / `proofScope` (domain-model.md §9; api.md §8; Епік 3 §6.5).

Пара неминуча, якщо перетинається в кожній повній комбінації області перевірки (по одній COMPLETE-групі кожної
врахованої дисципліни, що потребує вибору). Заняття входить до кожної комбінації рівно тоді, коли воно обов'язкове
для всіх COMPLETE-груп своєї дисципліни (спільна лекція або заняття єдиної повної групи), тож перебір комбінацій
не потрібен: пара неминуча, якщо обидва її заняття такі.

- `true` — обидва заняття входять до кожного вибору. За `coverage = FULL` — `FULL_PLAN`. За PARTIAL (issue #210,
  рішення Т1) — `VERIFIED_SUBSET`, і лише якщо обидві дисципліни пари враховані й не мають неперевірених груп:
  неперевірена група дисципліни пари могла б не містити заняття й дозволила б уникнути пари, а неперевірена група
  чи невраховані дисципліни решти ІНП на пару не впливають. Лекція дисципліни без повних груп і без позначки
  (не врахована, рішення Т1 від 02.12) `true` за PARTIAL не отримує;
- `false` — пару можна уникнути, обидва заняття в області перевірки:
  · є спільне рішення (F ≠ ∅): існує конкретна повна комбінація (по одній COMPLETE-групі кожної врахованої дисципліни),
    сумісна в усіх вибраних групах і без цієї пари. Свідок — опорний вибір пошуку (`reference`). Локальної ознаки
    «заняття не в кожній групі» недостатньо: інша група може конфліктувати з рештою вибору;
  · немає спільного рішення (F = ∅): за локальним правилом П-1 — інша повна група дисципліни одного із занять пари,
    що не містить цього заняття й локально допустима (не створює накладок для своєї дисципліни; накладки між іншими
    дисциплінами допускаються). Її вибір усуває пару, але сумісності всього розкладу не гарантує; пояснення це
    зазначає. Група, що сама конфліктує з рештою вибору (П-1), усувності не доводить.
  `proofScope` — `FULL_PLAN` за FULL і `VERIFIED_SUBSET` за PARTIAL (domain-model.md §9: `false` за PARTIAL
  допустимий; `false` не обов'язкове);
- `null` / `null` — в усіх інших випадках: ALTERNATIVE_GROUPS, пари із заняттями поза областю перевірки, усувність
  не доведена.
Сам факт відсутності спільного рішення пари неминучими не робить.
Перетин двох лекцій дисципліни без груп (`FIXED_LECTURES`, issue #205) — пара обов'язкових занять: `true` за FULL;
за PARTIAL — `true` / `VERIFIED_SUBSET` для врахованої дисципліни (з позначкою «Немає планових занять») без
неперевірених груп, для не врахованої (без позначки) — `null`; `false` не виникає, бо обидві лекції входять до кожного вибору й не мають усувності.

Бюджет тут не перевіряється: кроки лінійні за кількістю вже знайдених перетинів. За F ≠ ∅ це O(1) на пару
(належність множині); за F = ∅ — O(кількості COMPLETE-груп двох дисциплін пари) з перевіркою належності множині на
кожну групу. Нового пошуку немає: використовується вже знайдений опорний вибір або вже обчислені категорії груп, тож
необмеженої ділянки між перевірками немає (Епік 3 §6.5). Огляд перетинів лишається останнім етапом, що витрачає
бюджет (порядок бюджету — PR #172, `test_analysis_budget_order.py`).
"""

from app.domain.analysis.model import AnalysisSnapshot
from app.domain.analysis.scope import Scope
from app.domain.analysis.search import Selection
from app.schemas.analysis import CalendarOverlapDTO

_INEVITABLE = "Ці заняття обов'язкові в кожній повній комбінації врахованих груп: перетин неминучий за повних даних."
# За PARTIAL доведення обмежене перевіреною частиною: обидві дисципліни пари повністю перевірені, а неперевірені групи
# й дисципліни решти ІНП пари не змінюють (issue #210).
_INEVITABLE_PARTIAL = (
    "Ці заняття обов'язкові в кожній повній комбінації врахованих груп своїх дисциплін, а всі групи цих дисциплін "
    "перевірено: перетин неминучий. Лише для перевіреної частини: неперевірені групи й дисципліни решти ІНП "
    "на цю пару не впливають."
)
_AVOIDABLE = "Цей перетин можна уникнути: існує перевірена сумісна повна комбінація груп без цієї пари."
# Немає спільного рішення: усувність локальна (П-1), сумісності всього розкладу вона не гарантує.
# Умови П-1 названо явно (AGENTS.md §6): група не має накладок усередині своєї дисципліни й з вибраними групами інших.
_LOCAL_CONDITIONS = (
    "Локально за П-1: така група не має накладок усередині своєї дисципліни та з вибраними групами інших дисциплін "
    "(накладки між рештою дисциплін допускаються), але сумісності всього розкладу це не гарантує."
)
# У парі CROSS_DISCIPLINE дві дисципліни: позиція заняття — його місце в `lessonIds` (перше/друге).
_LOCAL_WHO = {
    (0,): "дисципліни першого заняття пари",
    (1,): "дисципліни другого заняття пари",
    (0, 1): "дисципліни першого або дисципліни другого заняття пари",
}
_AVOIDABLE_LOCAL_INTERNAL = f"Накладку можна уникнути вибором іншої групи цієї дисципліни. {_LOCAL_CONDITIONS}"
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
        # Дисципліни, чия неповнота за PARTIAL не дозволяє довести неминучість їхніх занять: з неперевіреною групою
        # (вона могла б не містити заняття) і не враховані (нічого не перевірено; рішення Т1 від 02.12).
        group_discipline = {g.id: g.discipline_id for g in snapshot.groups}
        self._unverified = {group_discipline[g] for g in scope.unchecked_groups} | set(scope.unaccounted)
        lessons_of = {g.id: set(g.lesson_ids) for g in snapshot.groups}
        self._lessons_of = lessons_of
        # Заняття → врахована дисципліна: для локального правила П-1 (немає спільного рішення) за нею шукаються
        # COMPLETE-групи в `scope.complete_groups`.
        self._lesson_discipline: dict[str, str] = {}
        self._scope = scope
        # Заняття, обов'язкові для кожної COMPLETE-групи своєї врахованої дисципліни.
        self._in_every_selection: set[str] = set()
        # Заняття в області перевірки: належать хоча б одній COMPLETE-групі врахованої дисципліни.
        self._in_scope: set[str] = set()
        for discipline in scope.included:
            groups = [lessons_of[g] for g in scope.complete_groups[discipline]]
            self._in_every_selection |= set.intersection(*groups) if groups else set()
            for lessons in groups:
                self._in_scope |= lessons
                for lesson_id in lessons:
                    self._lesson_discipline[lesson_id] = discipline

    def in_every_selection(self, lesson_id: str) -> bool:
        """Заняття входить до кожного повного вибору (обов'язкове для всіх COMPLETE-груп своєї дисципліни)."""
        return lesson_id in self._in_every_selection

    def pair_is_inevitable(self, first: str, second: str) -> bool:
        """Обидва заняття входять до кожного вибору; за PARTIAL — ще й їхні дисципліни повністю перевірені."""
        if first not in self._in_every_selection or second not in self._in_every_selection:
            return False
        return self._full or not {self._lesson_discipline[first], self._lesson_discipline[second]} & self._unverified

    def pair_is_avoidable(self, first: str, second: str, witness: set[str] | None) -> bool:
        """Обидва заняття в області, а `witness` — заняття сумісного повного вибору — не містить обох.

        Свідок сумісний, тож перетинні заняття не можуть бути в ньому разом, і за наявності свідка умова виконана для
        кожної пари в області. Явну перевірку лишено як захист інваріанта «false має конкретного свідка»: якщо
        предикат перетину в огляді й у пошуку колись розійдуться, пара не отримає `false` без доказу."""
        if witness is None or first not in self._in_scope or second not in self._in_scope:
            return False
        return not (first in witness and second in witness)

    def local_avoiders(self, first: str, second: str, admissible: frozenset[str]) -> tuple[int, ...]:
        """П-1 без спільного рішення: позиції (0 — `first`, 1 — `second`) занять пари, для яких інша COMPLETE-група
        їхньої дисципліни не містить цього заняття та локально допустима (`admissible` — групи з
        compatibility = FEASIBLE за П-1). Порожній результат — усувність не доведена або заняття поза областю
        перевірки."""
        if first not in self._in_scope or second not in self._in_scope:
            return ()
        return tuple(
            position
            for position, lesson_id in enumerate((first, second))
            if any(
                group in admissible and lesson_id not in self._lessons_of[group]
                for group in self._scope.complete_groups[self._lesson_discipline[lesson_id]]
            )
        )

    def apply(
        self,
        overlaps: list[CalendarOverlapDTO],
        reference: Selection | None,
        admissible: frozenset[str],
    ) -> list[CalendarOverlapDTO]:
        """Перетини з установленою неминучістю; геометрія й вид пари не змінюються.

        `reference` — сумісний повний вибір (дисципліна → група) або `None`, якщо спільного рішення немає;
        `admissible` — локально допустимі (П-1) групи; обов'язковий, бо без нього за `reference = None` усі пари
        мовчки лишилися б `null`. Використовується лише коли `reference` відсутній."""
        result = []
        scope = "FULL_PLAN" if self._full else "VERIFIED_SUBSET"
        witness = None if reference is None else {i for group in reference.values() for i in self._lessons_of[group]}
        for overlap in overlaps:
            if overlap.kind != "ALTERNATIVE_GROUPS" and self.pair_is_inevitable(*overlap.lesson_ids):
                # Для INTERNAL_GROUP підказку «перевірте дані групи» (api.md §8) зберігаємо й доповнюємо; текст
                # CROSS_DISCIPLINE («не доводить відсутності інших поєднань») неминучий перетин замінює.
                reason = _INEVITABLE if self._full else _INEVITABLE_PARTIAL
                explanation = f"{overlap.explanation} {reason}" if overlap.kind == "INTERNAL_GROUP" else reason
                overlap = overlap.model_copy(
                    update={"is_inevitable": True, "proof_scope": scope, "explanation": explanation}
                )
            elif overlap.kind != "ALTERNATIVE_GROUPS" and (
                self.pair_is_avoidable(*overlap.lesson_ids, witness)
                if witness is not None
                else self.local_avoiders(*overlap.lesson_ids, admissible)
            ):
                if witness is not None:
                    explanation = (
                        _AVOIDABLE
                        if overlap.kind != "INTERNAL_GROUP"
                        else f"{overlap.explanation} {_AVOIDABLE_INTERNAL}"
                    )
                elif overlap.kind == "INTERNAL_GROUP":
                    explanation = f"{overlap.explanation} {_AVOIDABLE_LOCAL_INTERNAL}"
                else:
                    who = _LOCAL_WHO[self.local_avoiders(*overlap.lesson_ids, admissible)]
                    explanation = f"Цей перетин можна уникнути вибором іншої групи {who}. {_LOCAL_CONDITIONS}"
                if not self._full:
                    explanation += _VERIFIED_PART
                overlap = overlap.model_copy(
                    update={"is_inevitable": False, "proof_scope": scope, "explanation": explanation}
                )
            result.append(overlap)
        return result
