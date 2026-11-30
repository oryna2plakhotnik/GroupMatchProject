import type { AnalysisDTO, CalendarOverlapDTO, DisciplineAnalysis, GroupAnalysis, LessonDTO } from "../api";
import type { Tone } from "../ui/Chip";

// Підписи й тони для enum `AnalysisDTO` (`docs/epics/05-results-calendar.md` §6.5, §6.7, §6.10).
// Тексти — дослівно з затверджених розділів; `Record<union, …>` ловить пропущені значення на typecheck.
// Лише подання: категорії, перетини й висновки обчислює backend.

export type ClassificationMode = DisciplineAnalysis["classificationMode"];
export type Coverage = AnalysisDTO["coverage"];

type Category = NonNullable<DisciplineAnalysis["category"]>;
type Qualification = NonNullable<DisciplineAnalysis["qualification"]>;
type Compatibility = GroupAnalysis["compatibility"];
type ProofScope = NonNullable<CalendarOverlapDTO["proofScope"]>;
type OverlapKind = CalendarOverlapDTO["kind"];
type PlacementReason = LessonDTO["calendarPlacement"]["reasons"][number];

export interface LabelContext {
  mode: ClassificationMode;
  coverage: Coverage;
}

export interface LabelView {
  label: string;
  tone: Tone;
}

const LOCAL_SUFFIX = " — локально за П-1";
const PARTIAL_SUFFIX = " (лише для перевіреної частини)";

function withSuffixes(label: string, { mode, coverage }: LabelContext): string {
  return label + (mode === "LOCAL" ? LOCAL_SUFFIX : "") + (coverage === "PARTIAL" ? PARTIAL_SUFFIX : "");
}

export const CATEGORY_LABELS: Record<Category, string> = {
  ONLY_COMPATIBLE: "Єдина сумісна група",
  LINKED: "Пов’язані групи",
  INDEPENDENT: "Можна змінити окремо",
  NO_CONFLICT_FREE_GROUP: "Немає груп без накладок",
};

export function categoryLabel(category: Category, ctx: LabelContext): string {
  // `NO_CONFLICT_FREE_GROUP` уже означає «навіть локально за П-1», тому суфікс П-1 не додається (рев'ю Т1, Б1).
  const mode = category === "NO_CONFLICT_FREE_GROUP" ? "GLOBAL" : ctx.mode;
  return withSuffixes(CATEGORY_LABELS[category], { ...ctx, mode });
}

export const COMPATIBILITY_VIEWS: Record<Compatibility, LabelView> = {
  FEASIBLE: { label: "Допустима група", tone: "ok" },
  UNDETERMINED: { label: "Допустимість не визначено", tone: "neu" },
  NOT_FEASIBLE: { label: "Немає безконфліктного варіанта", tone: "warn" },
  UNCHECKED: { label: "Не перевірено через неповні дані", tone: "neu" },
};

/** Суфікс П-1 — лише `NOT_FEASIBLE`; «лише для перевіреної частини» — `FEASIBLE` і `NOT_FEASIBLE` (§6.10). */
export function compatibilityView(compatibility: Compatibility, ctx: LabelContext): LabelView {
  const view = COMPATIBILITY_VIEWS[compatibility];
  if (compatibility === "FEASIBLE") return { ...view, label: withSuffixes(view.label, { ...ctx, mode: "GLOBAL" }) };
  if (compatibility === "NOT_FEASIBLE") return { ...view, label: withSuffixes(view.label, ctx) };
  return view;
}

export const QUALIFICATION_VIEWS: Record<Qualification, LabelView> = {
  ONLY_VERIFIED_OPTION: { label: "Єдина серед перевірених варіантів", tone: "warn" },
  UNVERIFIED: { label: "Не враховано в перевірці", tone: "neu" },
  NOT_FINISHED: { label: "Перевірку не завершено", tone: "warn" },
  NO_GROUP_CHOICE: { label: "Вибір групи не потрібен", tone: "neu" },
};

export const PROOF_SCOPE_VIEWS: Record<ProofScope, LabelView> = {
  FULL_PLAN: { label: "Межі доведення: весь ІНП", tone: "info" },
  VERIFIED_SUBSET: { label: "Межі доведення: лише перевірена частина", tone: "warn" },
};

export const OVERLAP_KIND_LABELS: Record<OverlapKind, string> = {
  CROSS_DISCIPLINE: "Перетин при поєднанні цих груп",
  ALTERNATIVE_GROUPS: "Альтернативні групи однієї дисципліни",
  INTERNAL_GROUP: "Внутрішня накладка групи — перевірте дані заняття",
};

export function inevitableLabel(isInevitable: boolean | null, coverage: Coverage): string {
  if (isInevitable === true) return "Неминуча за перевіреними даними";
  if (isInevitable === false) return "Можна уникнути іншим поєднанням";
  return coverage === "PARTIAL" ? "Неминучість не встановлено: дані неповні" : "Неминучість не встановлено";
}

export const PLACEMENT_REASON_LABELS: Record<PlacementReason, string> = {
  MAPPING_UNCONFIRMED: "Зіставлення дисципліни не підтверджено",
  PERIOD_UNCONFIRMED: "Період навчання не підтверджено",
  UNRESOLVED_MEMBERSHIP: "Невідомо, до яких груп належить заняття",
  UNRESOLVED_DUPLICATE: "Є невирішений дубль заняття",
  UNSUPPORTED_LESSON_MODEL: "Такий тип заняття не підтримується",
  MISSING_DAY: "Не вказано день",
  MISSING_TIME: "Не вказано час",
  INVALID_TIME: "Час вказано некоректно",
  MISSING_WEEKS: "Не вказано тижні",
  AMBIGUOUS_DATA: "Дані неоднозначні, потрібне уточнення",
};

/** `PLACEABLE`-заняття без придатних тижнів: за `api.md` backend таких не віддає, тож це захисний текст. Причини нейтральні. */
export const PLACEABLE_UNUSABLE_TEXT = (weekCount: number): string =>
  `Заняття позначено як придатне до розміщення, але день, час або тижні відсутні чи поза межами семестру (1–${weekCount}): у календарі не показується.`;

/** Межі сервісу в HTML-звіті (`api.md` §14, НП-5, НП-9; `epics/06` §6.5). Один перелік для звіту. */
export const REPORT_LIMIT_NOTES: readonly string[] = [
  "Усі показані групи не потрібно відвідувати одночасно: календар і перелік показують заняття всіх знайдених груп, а не особистий план.",
  "Сервіс не має відомостей про вільні місця й не прогнозує конкуренцію; запис у САЗ студент виконує самостійно.",
  "Звіт — знімок на момент формування: він не відновлює сесію й не оновлюється після змін даних.",
];
