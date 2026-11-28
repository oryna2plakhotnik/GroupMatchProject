"""Пошук повних сумісних виборів і допустимість груп (domain-model.md §6.1; Епік 3 §6.4; ADR-0006).

Вибір — по одній COMPLETE-групі кожної врахованої дисципліни. Він сумісний, якщо жодна пара обов'язкових занять
вибраних груп не перетинається (предикат `lessons_overlap`, власної копії правила немає).

Пошук — backtracking з раннім відкиданням: першою береться дисципліна з найменшою кількістю ще можливих груп,
після кожного вибору з решти дисциплін прибираються групи, що з ним конфліктують. Повний перебір декартового
добутку не потрібен. Бюджет перевіряється в кожному вузлі обходу (`deadline.expired()`).
"""

from itertools import combinations

from app.domain.analysis.model import AnalysisSnapshot, Deadline, LessonSnapshot
from app.domain.analysis.overlap import lessons_overlap
from app.domain.analysis.scope import Scope

Selection = dict[str, str]  # дисципліна → група


class DeadlineExceeded(Exception):
    """Бюджет обчислення вичерпано: висновки, яких ще не доведено, не публікуються."""


class SelectionSearch:
    def __init__(self, snapshot: AnalysisSnapshot, scope: Scope, deadline: Deadline):
        self._scope = scope
        self._deadline = deadline
        lessons: dict[str, LessonSnapshot] = {lesson.id: lesson for lesson in snapshot.lessons}
        self._lessons_of: dict[str, tuple[LessonSnapshot, ...]] = {}
        for g in snapshot.groups:
            unknown = sorted(set(g.lesson_ids) - lessons.keys())
            if unknown:
                # Мовчки пропущене заняття могло б приховати накладку: неузгоджений знімок — помилка, не висновок.
                raise ValueError(f"Неузгоджений знімок: група {g.id} посилається на невідомі заняття {unknown}")
            self._lessons_of[g.id] = tuple(lessons[i] for i in sorted(set(g.lesson_ids)))
        self._pair_cache: dict[tuple[str, str], bool] = {}
        # Знахідки, доведені до вичерпання бюджету: потрібні й результату з таймаутом.
        self.found_any = False
        self.feasible: set[str] = set()
        self.not_feasible: set[str] = set()
        self.internal_conflict: set[str] = set()
        for discipline in scope.included:
            for group in scope.complete_groups[discipline]:
                self.check_deadline()
                if any(lessons_overlap(a, b) is not None for a, b in combinations(self._lessons_of[group], 2)):
                    self.internal_conflict.add(group)

    def lessons_of(self, group: str) -> tuple[LessonSnapshot, ...]:
        """Обов'язкові заняття групи (практичні та спільні лекції дисципліни), без повторів, за id."""
        return self._lessons_of[group]

    def check_deadline(self) -> None:
        if self._deadline.expired():
            raise DeadlineExceeded

    def groups_conflict(self, first: str, second: str) -> bool:
        """Чи перетинається хоча б одна пара обов'язкових занять двох груп різних дисциплін."""
        key = (first, second) if first < second else (second, first)
        if key not in self._pair_cache:
            self.check_deadline()
            self._pair_cache[key] = any(
                lessons_overlap(a, b) is not None for a in self._lessons_of[first] for b in self._lessons_of[second]
            )
        return self._pair_cache[key]

    def compatible(self, selection: Selection) -> bool:
        groups = [selection[d] for d in sorted(selection)]
        if any(g in self.internal_conflict for g in groups):
            return False
        return not any(self.groups_conflict(a, b) for a, b in combinations(groups, 2))

    def find(self, fixed: Selection | None = None, prefer: Selection | None = None) -> Selection | None:
        """Перший сумісний вибір у детермінованому порядку; `fixed` — закріплені групи, `prefer` — пробувати першими."""
        domains: dict[str, list[str]] = {}
        for discipline in self._scope.included:
            candidates = [g for g in self._scope.complete_groups[discipline] if g not in self.internal_conflict]
            if fixed and discipline in fixed:
                candidates = [g for g in candidates if g == fixed[discipline]]
            if prefer and prefer.get(discipline) in candidates:
                candidates.remove(prefer[discipline])
                candidates.insert(0, prefer[discipline])
            if not candidates:
                return None
            domains[discipline] = candidates
        result = self._backtrack({}, domains)
        if result is not None:
            self.found_any = True
            self.feasible.update(result.values())
        return result

    def _backtrack(self, chosen: Selection, domains: dict[str, list[str]]) -> Selection | None:
        self.check_deadline()
        if not domains:
            return dict(chosen)
        discipline = min(domains, key=lambda d: (len(domains[d]), d))
        rest = {d: groups for d, groups in domains.items() if d != discipline}
        for group in domains[discipline]:
            self.check_deadline()
            pruned: dict[str, list[str]] = {}
            for other, groups in rest.items():
                remaining = [g for g in groups if not self.groups_conflict(group, g)]
                if not remaining:
                    break
                pruned[other] = remaining
            else:
                chosen[discipline] = group
                result = self._backtrack(chosen, pruned)
                del chosen[discipline]
                if result is not None:
                    return result
        return None

    def classify_groups(self) -> Selection | None:
        """Доводить FEASIBLE / NOT_FEASIBLE для кожної COMPLETE-групи; повертає опорний вибір або None, якщо F = ∅."""
        reference = self.find()
        if reference is None:
            return None
        for discipline in self._scope.included:
            for group in self._scope.complete_groups[discipline]:
                self.check_deadline()
                if group in self.feasible:
                    continue
                if group in self.internal_conflict or self.find(fixed={discipline: group}) is None:
                    self.not_feasible.add(group)
        return reference
