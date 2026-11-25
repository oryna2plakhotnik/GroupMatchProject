/**
 * Подання зіставлення розкладу з дисциплінами ІНП на /check (Епік 4 §6.5).
 *
 * Кандидатів, статуси й причини визначає лише backend (`domain/matching.py`, `domain/effective.py`).
 * Тут тільки відбір для показу, порядок і підписи; жодного бізнес-правила.
 */
import { ApiError } from "../api";
import type { FileDTO, MappingCandidateDTO, ProvenanceDTO, ScheduleCourseDTO } from "../api";
import { UNPLACED_REASON_LABELS } from "./labels";

/** Порядок показу: точний збіг перед схожою назвою. Рекомендацією це не є: підтверджує завжди студент. */
const KIND_ORDER: Record<string, number> = { EXACT: 0, APPROXIMATE: 1 };

/** Кандидати цієї дисципліни (один на `matchKind`), EXACT перед APPROXIMATE. Вхідний масив не змінюється. */
export function candidatesFor(disciplineId: string, candidates: MappingCandidateDTO[]): MappingCandidateDTO[] {
  return candidates
    .filter((c) => c.disciplineId === disciplineId)
    .sort((a, b) => (KIND_ORDER[a.matchKind] ?? 99) - (KIND_ORDER[b.matchKind] ?? 99));
}

/** Назви курсів кандидата в порядку `courseRecordIds`; невідомий курс пропускається. */
export function candidateCourseNames(candidate: MappingCandidateDTO, courses: ScheduleCourseDTO[]): string[] {
  const byId = new Map(courses.map((c) => [c.id, c.name]));
  return candidate.courseRecordIds.flatMap((id) => {
    const name = byId.get(id);
    return name === undefined ? [] : [name];
  });
}

/**
 * Файли-джерела запису: `FileDTO.filename` («Розклад N.xlsx»), без повторів, у порядку появи.
 * Назва файлу студента сюди не потрапляє (може містити ПІБ; Епік 4 §14 п. 10).
 */
export function lessonSources(provenance: ProvenanceDTO, files: FileDTO[]): string[] {
  const byId = new Map(files.map((f) => [f.id, f.filename]));
  const names: string[] = [];
  for (const { fileId } of provenance.sources) {
    const name = byId.get(fileId);
    if (name !== undefined && !names.includes(name)) names.push(name);
  }
  return names;
}

/** Підписи причин `UNPLACED`; невідомий код лишається як є, щоб нова причина backend не зникла мовчки. */
export function unplacedReasonLabels(reasons: string[]): string[] {
  return reasons.map((reason) => UNPLACED_REASON_LABELS[reason] ?? reason);
}

/**
 * Текст для дисципліни, у якої немає жодної групи. Для `NEEDS_MATCHING_CONFIRMATION` порожній: там показується
 * блок підтвердження. `hasCourses` — чи є в сесії хоч один курс чинних розкладів (`scheduleCourses`).
 */
export function emptyDisciplineNote(status: string, hasCourses: boolean): string {
  if (status === "NEEDS_MATCHING_CONFIRMATION") return "";
  if (status === "NOT_FOUND_IN_SCHEDULE") {
    return hasCourses
      ? "У доданих розкладах не знайдено відповідника цієї дисципліни. Додайте групи й заняття вручну."
      : "Розклади ще не додано. Додайте їх на кроці «Додавання даних» або додайте групи й заняття вручну.";
  }
  return "У зіставленому курсі розкладу груп і занять немає. Додайте їх вручну.";
}

export const MAPPING_CONFLICT_MESSAGE =
  "Цей курс уже зіставлено з іншою дисципліною. Дані оновлено: перевірте, який відповідник лишився доступним.";

/** Пояснення для помилок підтвердження, які потребують власного тексту; для решти — `undefined` (показує ErrorNote). */
export function mappingErrorMessage(error: unknown): string | undefined {
  return error instanceof ApiError && error.code === "MAPPING_CONFLICT" ? MAPPING_CONFLICT_MESSAGE : undefined;
}
