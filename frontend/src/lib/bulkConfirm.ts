import { ApiError } from "../api";

export interface BulkGroup {
  id: string;
  status: string;
}

export interface BulkConfirmResult {
  /** Групи, підтверджені цим запуском. */
  confirmed: string[];
  /** Групи, які сервер відхилив як неповні (409 GROUP_INCOMPLETE): лишаються непідтвердженими. */
  skipped: string[];
  /** Для кожної пропущеної групи — коди прогалин із `details[].code` відповіді (порожньо, якщо сервер їх не назвав). */
  skippedReasons: Record<string, string[]>;
  /** Групи, до яких не дійшло через зупинку (разом із тією, що її спричинила). */
  remaining: string[];
  /** Помилка, що зупинила цикл (мережа, 5xx, 412, інший 409); `undefined`, якщо пройдено всі групи. */
  stoppedBy?: unknown;
  /** Остання відома ревізія даних. */
  revision: number;
}

/**
 * Масове підтвердження складу занять груп дисципліни без нового endpoint: послідовні `PUT /groups/{id}/confirmation`.
 * Запити не паралельні, бо кожен іде з `If-Match` і нова ревізія приходить у відповіді попереднього.
 * Пропускається лише `409 GROUP_INCOMPLETE`; будь-яка інша помилка зупиняє цикл, успішні підтвердження лишаються.
 * Правила повноти групи, як і раніше, перевіряє сервер.
 */
export async function bulkConfirm(options: {
  groups: readonly BulkGroup[];
  revision: number;
  confirm: (groupId: string, revision: number) => Promise<{ revision: number }>;
}): Promise<BulkConfirmResult> {
  const candidates = options.groups.filter((g) => g.status === "UNCHECKED_MISSING_DATA");
  const result: BulkConfirmResult = {
    confirmed: [],
    skipped: [],
    skippedReasons: {},
    remaining: [],
    revision: options.revision,
  };
  for (const [index, group] of candidates.entries()) {
    try {
      const done = await options.confirm(group.id, result.revision);
      result.revision = done.revision;
      result.confirmed.push(group.id);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409 && error.code === "GROUP_INCOMPLETE") {
        result.skipped.push(group.id);
        result.skippedReasons[group.id] = error.details.map((item) => item.code);
        continue;
      }
      result.stoppedBy = error;
      result.remaining = candidates.slice(index).map((g) => g.id);
      return result;
    }
  }
  return result;
}

/**
 * Підсумок показуємо, лише поки дані не змінились інакше, ніж цим запуском: після нього ревізія дорівнює `result.revision`.
 * Інша зміна (наприклад, підтвердження групи з меню) піднімає ревізію, і підсумок уже не відповідає даним.
 */
export function isBulkResultCurrent(result: BulkConfirmResult | undefined, revision: number): boolean {
  return result !== undefined && result.revision === revision;
}
