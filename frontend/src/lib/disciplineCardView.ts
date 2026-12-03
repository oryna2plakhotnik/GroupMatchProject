import type { CalendarOverlapDTO, DisciplineAnalysis, GroupAnalysis, LessonDTO } from "../api";
import type { IconName } from "../ui/Icon";
import type { Tone } from "../ui/Chip";
import type { Catalog } from "../components/result/catalog";
import { groupLabel } from "./groupLabel";
import { DAY_SHORT_LABELS } from "./labels";

// Скорочене подання картки дисципліни в правій колонці `/result`: заголовок, коротка мітка, підпис і рядки «заняття → стан».
// Лише подання: категорії, допустимість груп і перетини обчислює backend; тут вони стискаються до кількох слів.
// Повні пояснення, умови замін і пакети лишаються в розгортуваному блоці картки.

type Category = NonNullable<DisciplineAnalysis["category"]>;

export interface CardChip {
  label: string;
  tone: Tone;
  icon: IconName;
}

/** `plain` — колір основного тексту (як назва групи). */
export type RowTone = "ok" | "err" | "muted" | "plain";

/** Один рядок = одне заняття: перетин може бути лише в одного з кількох занять групи. */
export interface CardRow {
  key: string;
  /** Блок рядків: усі лекції разом, кожна група окремо — між блоками картка робить відступ. */
  block: string;
  /** «Лекція» або «Гр. 1». */
  title: string;
  /** «Пн 10:00» або пояснення, коли часу немає. */
  time: string;
  /** День і початок окремо — щоб вирівняти їх по колонках; `null`, коли час невідомий (тоді показується `time`). */
  day: string | null;
  start: string | null;
  /** Короткий стан справа: «без перетину», «перетин» або «не перевірено». */
  status: string;
  tone: RowTone;
  /** Дисципліни, з якими перетинається заняття; виводяться окремим рядком під заняттям. */
  conflictWith: string[];
}

export interface CardView {
  chip: CardChip | null;
  subtitle: string;
  rows: CardRow[];
}

const CATEGORY_CHIPS: Record<Category, CardChip> = {
  ONLY_COMPATIBLE: { label: "Єдина сумісна", tone: "ok", icon: "check-circle" },
  LINKED: { label: "Пов’язані", tone: "man", icon: "link" },
  INDEPENDENT: { label: "Альт. є", tone: "info", icon: "sliders" },
  NO_CONFLICT_FREE_GROUP: { label: "Перетин", tone: "err", icon: "alert" },
};

/** «група» за числівником: 1 група, 2–4 групи, 5+ груп. */
function groupCount(n: number): string {
  const last = n % 10;
  const tens = n % 100;
  if (last === 1 && tens !== 11) return `${n} група`;
  if (last >= 2 && last <= 4 && (tens < 12 || tens > 14)) return `${n} групи`;
  return `${n} груп`;
}

function typeLabel(type: "MANDATORY" | "ELECTIVE_PROFESSIONAL" | "ELECTIVE_FREE_CHOICE" | null | undefined): string | null {
  if (type === "MANDATORY") return "Обов’язкова";
  if (type === "ELECTIVE_PROFESSIONAL" || type === "ELECTIVE_FREE_CHOICE") return "Вибіркова";
  return null;
}

// Номер групи, за яким може йти помітка джерела («1 (Розклад 2)»).
const NUMBERED_GROUP = /^\d+( \(.*\))?$/;

export const groupTitle = (name: string) => (NUMBERED_GROUP.test(name) ? `Гр. ${name}` : name);

function lessonTime(l: LessonDTO): string {
  if (l.day === null || l.startTime === null) return "час не вказано";
  return `${DAY_SHORT_LABELS[l.day]} ${l.startTime}`;
}

/** Чим є заняття: «лекція» або назва групи («гр. 1»; нерозривний пробіл, щоб «гр.» і номер не розривались між рядками). */
export function lessonWhat(lesson: LessonDTO, catalog: Catalog): string {
  if (lesson.type === "LECTURE") return "лекція";
  const names = lesson.groupIds
    .map((id) => catalog.groups.find((g) => g.id === id))
    .filter((g): g is NonNullable<typeof g> => !!g)
    .map((g) => groupLabel(g));
  return names.length > 0 ? names.map((n) => (NUMBERED_GROUP.test(n) ? `гр.\u00A0${n}` : n)).join(", ") : "заняття";
}

interface BuildArgs {
  analysis: DisciplineAnalysis;
  groups: GroupAnalysis[];
  catalog: Catalog;
  overlaps: CalendarOverlapDTO[];
  overviewComplete: boolean;
}

export function buildDisciplineCardView({ analysis, groups, catalog, overlaps, overviewComplete }: BuildArgs): CardView {
  const lessonById = new Map(catalog.lessons.map((l) => [l.id, l]));
  const nameOf = (disciplineId: string) => catalog.disciplines.find((d) => d.id === disciplineId)?.name ?? "невідома дисципліна";
  const discipline = catalog.disciplines.find((d) => d.id === analysis.disciplineId);

  /** Перетини заняття; альтернативні групи однієї дисципліни — не перетин (ALTERNATIVE_GROUPS). */
  const overlapOf = (lessonId: string): { conflict: boolean; names: string[] } => {
    let conflict = false;
    const byDiscipline = new Map<string, Set<string>>();
    for (const o of overlaps) {
      if (o.kind === "ALTERNATIVE_GROUPS" || !o.lessonIds.includes(lessonId)) continue;
      conflict = true;
      const other = lessonById.get(o.lessonIds[0] === lessonId ? o.lessonIds[1] : o.lessonIds[0]);
      if (o.kind !== "CROSS_DISCIPLINE" || !other || other.disciplineId === analysis.disciplineId) continue;
      const name = nameOf(other.disciplineId);
      byDiscipline.set(name, (byDiscipline.get(name) ?? new Set()).add(lessonWhat(other, catalog)));
    }
    return { conflict, names: [...byDiscipline].map(([name, what]) => `${name} (${[...what].join(", ")})`) };
  };

  /** «Без перетину» — лише коли огляд перетинів повний і перетину немає; інакше не доведено. Не «вільно»: даних про вільні місця немає. */
  const lessonRow = (key: string, block: string, title: string, l: LessonDTO, checked: boolean, noOverlapLabel = "без перетину", noOverlapTone: RowTone = "ok"): CardRow => {
    const { conflict, names } = overlapOf(l.id);
    const placed = l.day !== null && l.startTime !== null;
    let status = noOverlapLabel;
    let tone: RowTone = noOverlapTone;
    if (conflict) {
      status = "перетин";
      tone = "err";
    } else if (!checked || !placed || !overviewComplete) {
      status = "не перевірено";
      tone = "muted";
    }
    return { key, block, title, time: lessonTime(l), day: placed ? DAY_SHORT_LABELS[l.day!] : null, start: placed ? l.startTime : null, status, tone, conflictWith: names };
  };

  const disciplineLessons = catalog.lessons.filter((l) => l.disciplineId === analysis.disciplineId);
  const rows: CardRow[] = disciplineLessons
    .filter((l) => l.type === "LECTURE")
    // Лекцію студент не обирає: без кольору «ok», лише наявність перетину.
    .map((l) => lessonRow(l.id, "lectures", "Лекція", l, true, "без перетину", "plain"));

  for (const g of groups) {
    const group = catalog.groups.find((x) => x.id === g.groupId);
    const title = groupTitle(group ? groupLabel(group) : "невідома група");
    // Неповна (неперевірена) група не отримує «без перетину»: дані про її заняття можуть бути неповні.
    const checked = g.compatibility !== "UNCHECKED";
    const own = disciplineLessons.filter((l) => l.type !== "LECTURE" && l.groupIds.includes(g.groupId));
    if (own.length === 0) {
      rows.push({ key: g.groupId, block: g.groupId, title, time: "занять немає", day: null, start: null, status: "не перевірено", tone: "muted", conflictWith: [] });
      continue;
    }
    for (const l of own) rows.push(lessonRow(`${g.groupId}-${l.id}`, g.groupId, title, l, checked));
  }

  const qualification =
    analysis.category === null && analysis.qualification
      ? ({
          // Умова Т2: без безумовної «Єдина сумісна» за часткових даних (AGENTS.md §6); без жаргону «П-1».
          ONLY_VERIFIED_OPTION: { label: "Єдина серед перевірених", tone: "warn" },
          UNVERIFIED: { label: "Не враховано", tone: "neu" },
          NOT_FINISHED: { label: "Не завершено", tone: "warn" },
          NO_GROUP_CHOICE: { label: "Без вибору групи", tone: "neu" },
        } as const)[analysis.qualification]
      : null;
  const chip: CardChip | null = analysis.category
    ? CATEGORY_CHIPS[analysis.category]
    : qualification
      ? { label: qualification.label, tone: qualification.tone, icon: "info" }
      : null;

  const subtitle = [typeLabel(discipline?.type), analysis.foundGroupCount > 0 ? groupCount(analysis.foundGroupCount) : null]
    .filter((x): x is string => x !== null)
    .join(" · ");

  return { chip, subtitle, rows };
}
