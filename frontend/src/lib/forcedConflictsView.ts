import type { AnalysisDetails, CalendarOverlapDTO } from "../api";
import { disciplineName, groupName } from "./analysisView";
import { lessonWhat } from "./disciplineCardView";

// Скорочене подання блоку «Неминучий за будь-якої групи» (`forcedConflicts`, api.md §8, ADR-0011 п. 3).
// Лише підписи з DTO й каталогу: чи неминучий перетин і які пари входять до блоку, визначає backend.

export interface ForcedConflictGroupView {
  groupId: string;
  groupName: string;
  /** Підписи заняття, з яким перетинається група: «Дисципліна (лекція)», «Дисципліна (гр. 1)». Без повторів. */
  withLessons: string[];
}

export interface ForcedConflictView {
  disciplineId: string;
  disciplineName: string;
  groups: ForcedConflictGroupView[];
}

type Catalog = AnalysisDetails["catalog"];

const UNKNOWN_LESSON = "невідоме заняття";

/** Підпис заняття, як у переліку перетинів: «Назва дисципліни (лекція | група)». */
function lessonTitle(catalog: Catalog, lessonId: string): string {
  const lesson = catalog.lessons.find((l) => l.id === lessonId);
  if (!lesson) return UNKNOWN_LESSON;
  return `${disciplineName(catalog, lesson.disciplineId)} (${lessonWhat(lesson, catalog)})`;
}

/**
 * Заняття пари, що не належить дисципліні блоку: саме з ним перетинається група. Порядок id у парі не важить.
 * Невідомий id (немає в каталозі) вважається чужим заняттям, а підпис — нейтральним.
 */
function otherLessons(catalog: Catalog, disciplineId: string, pair: readonly [string, string]): string[] {
  const ownerOf = (id: string) => catalog.lessons.find((l) => l.id === id)?.disciplineId;
  return pair.filter((id) => ownerOf(id) !== disciplineId).map((id) => lessonTitle(catalog, id));
}

export function forcedConflictViews(details: Pick<AnalysisDetails, "forcedConflicts" | "catalog">): ForcedConflictView[] {
  const { catalog } = details;
  return details.forcedConflicts.map((block) => ({
    disciplineId: block.disciplineId,
    disciplineName: disciplineName(catalog, block.disciplineId),
    groups: block.groups.map((g) => ({
      groupId: g.groupId,
      groupName: groupName(catalog, g.groupId),
      withLessons: [...new Set(g.overlapLessonIds.flatMap((pair) => otherLessons(catalog, block.disciplineId, pair)))],
    })),
  }));
}

/** Запис пари в `calendarOverlaps` (порядок id не важить): з нього звіт бере день, час і тижні. Немає — `undefined`. */
export function overlapOfPair(overlaps: readonly CalendarOverlapDTO[], pair: readonly [string, string]): CalendarOverlapDTO | undefined {
  return overlaps.find((o) => (o.lessonIds[0] === pair[0] && o.lessonIds[1] === pair[1]) || (o.lessonIds[0] === pair[1] && o.lessonIds[1] === pair[0]));
}
