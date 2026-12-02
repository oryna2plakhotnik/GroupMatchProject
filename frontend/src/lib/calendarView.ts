import type {
  AnalysisDTO,
  CalendarOverlapDTO,
  DisciplineDTO,
  GroupAnalysis,
  GroupDTO,
  InputDTO,
  LessonDTO,
  UnresolvedRecordDTO,
} from "../api";
import type { LabelContext } from "./analysisLabels";
import type { CalendarSource } from "./analysisView";
import { DAY_SHORT_LABELS } from "./labels";

/** Дані для календаря поза `CalendarSource`: назви, статуси груп, нерозміщені записи й межі тижнів. Лише подання. */
export interface CalendarContext {
  disciplines: DisciplineDTO[];
  groups: GroupDTO[];
  unresolvedRecords: UnresolvedRecordDTO[];
  effectiveWeekCount: number;
  /** `null` — немає чинного аналізу, позначок допустимості немає. */
  groupAnalysis: GroupAnalysis[] | null;
  labelCtx: LabelContext | null;
}

/**
 * Контекст календаря з того самого джерела, що й заняття (epics/05 §6.3): для чинного COMPLETED — каталог результату
 * з позначками допустимості, інакше актуальний `InputDTO` без жодних позначок. Каталоги різних редакцій не змішуються.
 */
export function buildCalendarContext(input: InputDTO, analysis: AnalysisDTO | null, source: CalendarSource): CalendarContext {
  const details = source.kind === "ANALYSIS" ? analysis?.details : null;
  if (analysis && details) {
    const { catalog } = details;
    return {
      disciplines: catalog.disciplines,
      groups: catalog.groups,
      unresolvedRecords: catalog.unresolvedRecords,
      effectiveWeekCount: details.period.effectiveWeekCount,
      groupAnalysis: details.groupCategories,
      labelCtx: { mode: details.disciplineAnalysis[0]?.classificationMode ?? "GLOBAL", coverage: analysis.coverage },
    };
  }
  return {
    disciplines: input.disciplines,
    groups: input.groups,
    unresolvedRecords: input.unresolvedRecords,
    effectiveWeekCount: input.period.effectiveWeekCount,
    groupAnalysis: null,
    labelCtx: null,
  };
}

/**
 * Колір події за станом самого заняття (без «вибраної» й «альтернативної»): `ok` — перетинів немає (огляд повний),
 * `warn` — перетин із `calendarOverlaps`, `internal` — накладка в групі, `neu` — група неповна, `plain` — не встановлено.
 */
export type EventTone = "ok" | "neu" | "warn" | "internal" | "plain";

/**
 * Іконка тону: стан не передається лише кольором (епік 5 §7). `internal` має власну, відмінну від `neu` і `warn`.
 * `ok` без іконки (рішення авторки: зелена галочка прибрана): стан «без перетину» читається з лівої смуги й `aria-label`.
 */
export function toneIcon(tone: EventTone): { name: "alert" | "info" | "dashed"; className: string } | null {
  switch (tone) {
    case "warn":
      return { name: "alert", className: "text-warn-fg" };
    case "internal":
      return { name: "info", className: "text-warn-fg" };
    case "neu":
      return { name: "dashed", className: "text-muted" };
    default:
      return null;
  }
}

/** Стабільний ключ перетину: та сама пара занять може мати кілька перетинів (різні види й тижні). */
export function overlapKey(o: CalendarOverlapDTO): string {
  return `${o.lessonIds.join("|")}|${o.kind}|${o.day}|${o.overlapStartTime}|${o.weeks.join(",")}`;
}

export function groupName(ctx: CalendarContext, groupId: string): string {
  return ctx.groups.find((g) => g.id === groupId)?.name ?? groupId;
}

export function disciplineName(ctx: CalendarContext, disciplineId: string): string {
  return ctx.disciplines.find((d) => d.id === disciplineId)?.name ?? disciplineId;
}

/** «Гр. А1» або «спільна лекція: групи А1, А2». */
export function groupsLabel(ctx: CalendarContext, lesson: LessonDTO): string {
  const names = lesson.groupIds.map((id) => groupName(ctx, id));
  if (lesson.type === "LECTURE" && names.length > 1) return `спільна лекція: групи ${names.join(", ")}`;
  if (lesson.type === "LECTURE") return `лекція: група ${names.join(", ")}`;
  return names.length === 1 ? `Гр. ${names[0]}` : `групи ${names.join(", ")}`;
}

/** «1 заняття», «2 заняття», «5 занять»: кількість занять тижня біля заголовка календаря. */
export function lessonsCountLabel(n: number): string {
  const last = n % 10;
  const tens = n % 100;
  if (last === 1 && tens !== 11) return `${n} заняття`;
  if (last >= 2 && last <= 4 && (tens < 12 || tens > 14)) return `${n} заняття`;
  return `${n} занять`;
}

/** Підпис на картці події: лекція — просто «лекція» (групи видно в деталях), практичне — «Гр. А1». */
export function eventSubtitle(ctx: CalendarContext, lesson: LessonDTO): string {
  return lesson.type === "LECTURE" ? "лекція" : groupsLabel(ctx, lesson);
}

/** Перетини заняття з `calendarOverlaps`; з `week` — лише ті, що діють у цьому тижні (фільтр подання, не нова логіка). */
export function overlapsForLesson(source: CalendarSource, lessonId: string, week?: number): CalendarOverlapDTO[] {
  return (source.overlaps ?? []).filter(
    (o) => o.lessonIds.includes(lessonId) && (week === undefined || o.weeks.includes(week)),
  );
}

/** Перетин, який позначається в сітці. `ALTERNATIVE_GROUPS` — нейтральний, не фарбується як перетин варіантів. */
export const isMarkedOverlap = (o: CalendarOverlapDTO) => o.kind !== "ALTERNATIVE_GROUPS";

/**
 * Тон події. Перетини — лише з `calendarOverlaps` (geometry сітки висновків не дає). Колір — стан самого заняття.
 * «Без перетину» (`ok`, зелений) стверджується лише для чинного результату з повним оглядом перетинів і лише там, де
 * зелений не читається як «допустимо»: не для занять недопустимої групи (`NOT_FEASIBLE`) і не за локального аналізу П-1
 * (рев'ю PR #201 №6). В інших випадках — `plain` (нічого не стверджує).
 */
export function lessonTone(source: CalendarSource, ctx: CalendarContext, lesson: LessonDTO, week?: number): EventTone {
  const marked = overlapsForLesson(source, lesson.id, week).filter(isMarkedOverlap);
  // Внутрішня накладка групи — не перетин варіантів: це підказка перевірити дані (US-08, епік 5 §6.7).
  if (marked.some((o) => o.kind === "INTERNAL_GROUP")) return "internal";
  if (marked.length > 0) return "warn";
  const groups = lesson.groupIds.map((id) => ctx.groups.find((g) => g.id === id));
  const analysis = source.kind === "ANALYSIS" ? ctx.groupAnalysis : null;
  const compat = lesson.groupIds.map((id) => analysis?.find((a) => a.groupId === id)?.compatibility);
  if (groups.some((g) => g?.status === "UNCHECKED_MISSING_DATA") || compat.some((c) => c === "UNCHECKED")) return "neu";
  const readsAsAdmissible = compat.some((c) => c === "NOT_FEASIBLE") || ctx.labelCtx?.mode === "LOCAL";
  if (source.kind === "ANALYSIS" && source.overlapOverviewComplete === true && !readsAsAdmissible) return "ok";
  return "plain";
}

/** Порядок і підписи станів у легенді календаря; `plain` нічого не стверджує, тож у легенду не входить. */
export const LEGEND_TONES = ["ok", "neu", "warn", "internal"] as const;
export const LEGEND_LABELS: Record<(typeof LEGEND_TONES)[number], string> = {
  ok: "Без перетину",
  neu: "Не перевірено",
  warn: "Перетин варіантів",
  internal: "Внутрішня накладка групи",
};

/** Стани, що справді є серед занять показаного тижня: легенда пояснює лише їх. */
export function legendTones(
  source: CalendarSource,
  ctx: CalendarContext,
  lessons: readonly LessonDTO[],
  week: number,
): (typeof LEGEND_TONES)[number][] {
  const present = new Set(lessons.map((l) => lessonTone(source, ctx, l, week)));
  return LEGEND_TONES.filter((tone) => present.has(tone));
}

export function lessonTimeLabel(lesson: LessonDTO): string {
  const day = lesson.day ? DAY_SHORT_LABELS[lesson.day] : "день не вказано";
  return `${day} ${lesson.startTime ?? "?"}–${lesson.endTime ?? "?"}`;
}

const TONE_ARIA: Record<EventTone, string> = {
  ok: ", без перетину",
  internal: ", внутрішня накладка групи",
  neu: ", не перевірено",
  warn: ", є перетин варіантів",
  plain: "",
};

/** Повний `aria-label` події календаря: стан передається текстом, а не лише кольором. */
export function eventAriaLabel(source: CalendarSource, ctx: CalendarContext, lesson: LessonDTO, week?: number): string {
  const type = lesson.type === "LECTURE" ? "лекція" : "практичне";
  const tone = lessonTone(source, ctx, lesson, week);
  return `${disciplineName(ctx, lesson.disciplineId)}, ${type}, ${groupsLabel(ctx, lesson)}, ${lessonTimeLabel(lesson)}${TONE_ARIA[tone]}`;
}

/** Усі заняття групи (будь-якого розміщення й тижня), впорядковані за днем і часом; без дублювання спільних лекцій. */
export function lessonsOfGroup(lessons: readonly LessonDTO[], groupId: string): LessonDTO[] {
  return lessons
    .filter((l) => l.groupIds.includes(groupId))
    .sort(
      (a, b) =>
        (a.day ?? 99) - (b.day ?? 99) ||
        (a.startTime ?? "99:99").localeCompare(b.startTime ?? "99:99") ||
        a.id.localeCompare(b.id),
    );
}
