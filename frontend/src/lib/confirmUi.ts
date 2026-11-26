import type { DisciplineDTO, DisciplinePatchIn, FileDTO, GroupDTO, Semester } from "../api";
import { DISCIPLINE_TYPE_LABELS, SEMESTER_NAMES } from "./labels";

type DisciplineType = NonNullable<DisciplinePatchIn["type"]>;

/**
 * Відповідь мутації показується лише для актуальної редакції даних: після зміни даних `meta.inputRevision`
 * відповіді менший за поточну ревізію, і підсумок зникає (api.md: `meta.inputRevision` — поточна ревізія сесії).
 */
export function currentResult<T extends { meta: { inputRevision: number } }>(
  response: T | undefined,
  revision: number,
): T | undefined {
  return response && response.meta.inputRevision === revision
    ? response
    : undefined;
}

export type SemesterChange = "NONE" | "PATCH" | "CONFIRM";

/**
 * Що робити при виборі семестру в картці дисципліни (епік 2 §6.6): той самий — нічого; семестр сесії — одразу `PATCH`;
 * інший — спершу діалог підтвердження (дисципліна зникне з переліку цієї сесії). Лише подання: правила перевіряє backend.
 */
export function semesterChange(
  next: string,
  current: string | null,
  session: string,
): SemesterChange {
  if (next === current) return "NONE";
  return next === session ? "PATCH" : "CONFIRM";
}

/** Значення — тип дисципліни з контракту (замість приведення `as`). */
export function isDisciplineType(value: string): value is DisciplineType {
  return Object.prototype.hasOwnProperty.call(DISCIPLINE_TYPE_LABELS, value);
}

/** Значення — семестр з контракту (замість приведення `as`). */
export function isSemester(value: string): value is Semester {
  return Object.prototype.hasOwnProperty.call(SEMESTER_NAMES, value);
}

/**
 * Рядок переліку неопрацьованих файлів. Назва файлу не показується: вона може містити ПІБ чи номер заліковки
 * (AGENTS.md §6); студент розпізнає файл за типом і повідомленням помилки.
 */
export function failedFileLabel(
  file: Pick<FileDTO, "sourceType"> & { error: { message: string } | null },
): string {
  const kind = file.sourceType === "INP" ? "Файл ІНП" : "Файл розкладу";
  return file.error ? `${kind}: ${file.error.message}` : kind;
}

/**
 * Чи пропонувати «Немає планових занять» (US-06, НП-1). Кнопка потрібна, коли підтверджених занять немає
 * (немає груп чи жодна група не `COMPLETE`), і завжди для `NO_SCHEDULED_CLASSES` — повернути регулярні заняття.
 * Інакше один клік вилучив би з розрахунку дисципліну з підтвердженими групами. Лише подання за статусами сервера.
 */
export function canDeclareNoClasses(
  discipline: Pick<DisciplineDTO, "status">,
  groups: Pick<GroupDTO, "status">[],
): boolean {
  return (
    discipline.status === "NO_SCHEDULED_CLASSES" ||
    !groups.some((g) => g.status === "COMPLETE")
  );
}
