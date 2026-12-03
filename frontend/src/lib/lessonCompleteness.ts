import type { LessonDTO } from "../api";

/**
 * Чи бракує заняттю відомостей, які студент може виправити (день, час, тижні, належність, період).
 * Нерозвʼязаний дубль (`UNRESOLVED_DUPLICATE`) занять неповним не робить: заняття не розміщене, доки студент не
 * вирішить дубль групи, а правка самого заняття цього не змінює. Причини `UNPLACED` визначає сервер.
 */
export function hasIncompleteData(lesson: LessonDTO): boolean {
  const { status, reasons } = lesson.calendarPlacement;
  return status === "UNPLACED" && reasons.some((reason) => reason !== "UNRESOLVED_DUPLICATE");
}
