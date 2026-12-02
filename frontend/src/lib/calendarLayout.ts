import type { LessonDTO } from "../api";

/** «HH:mm» → хвилини від початку доби. Без `Date`/UTC (`api.md` §1). */
export function toMinutes(time: string): number {
  const [h, m] = time.split(":");
  return Number(h) * 60 + Number(m);
}

export interface TimedEvent {
  id: string;
  startTime: string;
  endTime: string;
}

export interface PlacedEvent<T extends TimedEvent> {
  event: T;
  /** Номер смуги всередині кластера одночасних подій (з 0). */
  lane: number;
  /** Кількість смуг кластера, до якого належить подія. */
  laneCount: number;
}

/**
 * Розкладає події одного дня по смугах. Події, що перекриваються в часі, отримують різні смуги;
 * суміжні (кінець = початок) не перекриваються. Результат не залежить від порядку входу.
 */
export function layoutDay<T extends TimedEvent>(events: readonly T[]): PlacedEvent<T>[] {
  return layoutClusters(events).flat();
}

/** Те саме, що `layoutDay`, але з розбиттям на кластери одночасних подій (одна комірка календаря — один кластер). */
export function layoutClusters<T extends TimedEvent>(events: readonly T[]): PlacedEvent<T>[][] {
  const sorted = [...events].sort(
    (a, b) =>
      toMinutes(a.startTime) - toMinutes(b.startTime) ||
      toMinutes(a.endTime) - toMinutes(b.endTime) ||
      a.id.localeCompare(b.id),
  );
  const result: PlacedEvent<T>[][] = [];
  let cluster: PlacedEvent<T>[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;

  const flush = () => {
    for (const p of cluster) p.laneCount = laneEnds.length;
    if (cluster.length > 0) result.push(cluster);
    cluster = [];
    laneEnds = [];
  };

  for (const event of sorted) {
    const start = toMinutes(event.startTime);
    const end = toMinutes(event.endTime);
    if (cluster.length > 0 && start >= clusterEnd) flush();
    let lane = laneEnds.findIndex((e) => e <= start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(end);
    } else {
      laneEnds[lane] = end;
    }
    clusterEnd = cluster.length === 0 ? end : Math.max(clusterEnd, end);
    cluster.push({ event, lane, laneCount: 0 });
  }
  flush();
  return result;
}

/** Заняття з підтвердженими розміщенням, днем і часом. */
export type PlacedLesson = LessonDTO & { day: number; startTime: string; endTime: string };

const isPlaceable = (l: LessonDTO): l is PlacedLesson =>
  l.calendarPlacement.status === "PLACEABLE" && l.day !== null && l.startTime !== null && l.endTime !== null;

/** Заняття сітки обраного тижня: лише `PLACEABLE`, чиї `weeks` містять тиждень. Невідомі тижні не означають «щотижня». */
export function lessonsForWeek(lessons: readonly LessonDTO[], week: number): PlacedLesson[] {
  return lessons.filter((l): l is PlacedLesson => isPlaceable(l) && l.weeks !== null && l.weeks.includes(week));
}

/**
 * `PLACEABLE`-заняття, яке не можна показати в жодному тижні сітки: немає дня чи часу, `weeks` порожні/`null`
 * або всі тижні поза `1..weekCount`. За `api.md` («Розміщення») backend таких не повертає, але заняття не має
 * губитися непомітно, тому воно йде в секцію «Не вдалося розмістити». Частково коректні тижні заняття не виключають.
 */
export function placementIssues(lessons: readonly LessonDTO[], weekCount: number): LessonDTO[] {
  return lessons.filter((l) => {
    if (l.calendarPlacement.status !== "PLACEABLE") return false;
    if (!isPlaceable(l)) return true;
    return !hasUsableWeek(l, weekCount);
  });
}

/** Є хоча б один придатний тиждень (ціле в `1..weekCount`): єдина умова для `placementIssues` і `visibleDays`. */
export function hasUsableWeek(l: LessonDTO, weekCount: number): boolean {
  return (l.weeks ?? []).some((w) => Number.isInteger(w) && w >= 1 && w <= weekCount);
}

/** Обраний тиждень у межах `1..weekCount`: після зміни джерела (меншої кількості тижнів) стан не лишається поза межами. */
export function clampWeek(week: number, weekCount: number): number {
  return Math.min(Math.max(1, Math.trunc(week) || 1), Math.max(1, weekCount));
}

/** Пн–пт показуються завжди; сб і нд — лише за наявності `PLACEABLE`-заняття цього дня в будь-якому тижні. */
export function visibleDays(lessons: readonly LessonDTO[], weekCount?: number): number[] {
  const days = [1, 2, 3, 4, 5];
  // З `weekCount` заняття, що йде в «Не вдалося розмістити» (немає придатних тижнів), порожньої колонки не створює.
  const shown = (l: LessonDTO) =>
    isPlaceable(l) &&
    (weekCount === undefined || hasUsableWeek(l, weekCount));
  for (const d of [6, 7]) {
    if (lessons.some((l) => shown(l) && l.day === d)) days.push(d);
  }
  return days;
}

export function groupByDay(lessons: readonly LessonDTO[]): Map<number, LessonDTO[]> {
  const map = new Map<number, LessonDTO[]>();
  for (const l of lessons) {
    if (l.day === null) continue;
    const list = map.get(l.day);
    if (list) list.push(l);
    else map.set(l.day, [l]);
  }
  return map;
}

/** Вісь часу: від найранішого початку до найпізнішого кінця; `null`, якщо немає розміщених занять. */
export function timeAxis(lessons: readonly LessonDTO[]): { startMinutes: number; endMinutes: number } | null {
  let start = Infinity;
  let end = -Infinity;
  for (const l of lessons) {
    if (!isPlaceable(l)) continue;
    start = Math.min(start, toMinutes(l.startTime));
    end = Math.max(end, toMinutes(l.endTime));
  }
  return Number.isFinite(start) ? { startMinutes: start, endMinutes: end } : null;
}

/**
 * Порожні місця в клітинках одного рядка сітки: клітинки вирівнюються за найповнішою, щоб заняття повністю покривали
 * свою клітинку, а пунктирна рамка лишалась лише там, де заняття немає.
 */
export function emptySlots(counts: readonly number[]): number[] {
  const max = Math.max(0, ...counts);
  return counts.map((count) => max - count);
}

/**
 * Скільки записів не вдалося розмістити: `UNPLACED`-заняття, `PLACEABLE`-заняття без придатних тижнів і нерозібрані
 * записи. Один підрахунок для переліку й для рішення, чи показувати блок.
 */
export function unplacedCount(lessons: readonly LessonDTO[], recordCount: number, weekCount: number): number {
  const unplaced = lessons.filter((l) => l.calendarPlacement.status === "UNPLACED").length;
  return unplaced + placementIssues(lessons, weekCount).length + recordCount;
}

/**
 * Тиждень, на який перекинути календар, коли обрано дисципліну: якщо в поточному тижні її заняття вже є — він же;
 * інакше перший тиждень (у межах `1..weekCount`), де вона зустрічається; якщо розміщених занять із тижнями немає —
 * поточний. Невідомі тижні не означають «щотижня», тож такі заняття тиждень не визначають.
 */
export function weekForDiscipline(lessons: readonly LessonDTO[], disciplineId: string, currentWeek: number, weekCount: number): number {
  const own = lessons.filter((l) => l.disciplineId === disciplineId);
  if (lessonsForWeek(own, currentWeek).length > 0) return currentWeek;
  const weeks = own
    .filter(isPlaceable)
    .flatMap((l) => l.weeks ?? [])
    .filter((w) => Number.isInteger(w) && w >= 1 && w <= weekCount);
  return weeks.length > 0 ? Math.min(...weeks) : currentWeek;
}
