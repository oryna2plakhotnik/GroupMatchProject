// Підписи для значень контракту (api.md §3). Статуси визначає backend; тут лише текст.

export const SEMESTER_NAMES: Record<string, string> = {
  AUTUMN: "Осінній",
  SPRING: "Весняний",
  SUMMER: "Літній",
};

/** Уточнення до назви семестру (на вузькому екрані лишається лише для читачів екрана). */
export const SEMESTER_QUALIFIERS: Record<string, string | undefined> = { SUMMER: "ДПВС" };

/** Короткі назви семестрів для плашки в шапці. */
export const SEMESTER_SHORT_LABELS: Record<string, string> = {
  AUTUMN: "Осінь",
  SPRING: "Весна",
  SUMMER: "Літо",
};

export const STANDARD_WEEKS_HINT: Record<string, number> = { AUTUMN: 14, SPRING: 15, SUMMER: 6 };

export const DISCIPLINE_TYPE_LABELS: Record<string, string> = {
  MANDATORY: "Нормативна",
  ELECTIVE_PROFESSIONAL: "Вибіркова (професійна)",
  ELECTIVE_FREE_CHOICE: "Вибіркова (вільного вибору)",
};

export const DISCIPLINE_STATUS_LABELS: Record<string, string> = {
  CONFIRMED: "Підтверджено",
  NEEDS_MATCHING_CONFIRMATION: "Підтвердьте відповідник",
  NOT_FOUND_IN_SCHEDULE: "Не знайдено в розкладах",
  NO_SCHEDULED_CLASSES: "Немає планових занять (підтверджено студентом)",
};

export const FILE_STATUS_LABELS: Record<string, string> = {
  PROCESSING: "Опрацьовується",
  PROCESSED: "Опрацьовано",
  PROCESSED_WITH_WARNINGS: "Опрацьовано з попередженнями",
  FAILED: "Не опрацьовано",
};

export const GROUP_STATUS_LABELS: Record<string, string> = {
  COMPLETE: "Дані повні",
  UNCHECKED_MISSING_DATA: "Неперевірена",
};

export const MATCH_KIND_LABELS: Record<string, string> = {
  EXACT: "Точний збіг назви",
  APPROXIMATE: "Схожа назва — перевірте",
};

/** Причини, чому заняття не можна розмістити в календарі (`CalendarPlacementDTO.reasons`, api.md §3). */
export const UNPLACED_REASON_LABELS: Record<string, string> = {
  MAPPING_UNCONFIRMED: "зіставлення не підтверджено",
  PERIOD_UNCONFIRMED: "період розкладу не підтверджено",
  UNRESOLVED_MEMBERSHIP: "невідомо, до яких груп належить",
  UNRESOLVED_DUPLICATE: "є нерозв’язаний дубль",
  UNSUPPORTED_LESSON_MODEL: "тип заняття не підтримується",
  MISSING_DAY: "не вказано день",
  MISSING_TIME: "не вказано час",
  INVALID_TIME: "некоректний час",
  MISSING_WEEKS: "не вказано тижні",
  AMBIGUOUS_DATA: "неоднозначні дані",
};

export const LESSON_TYPE_LABELS: Record<string, string> = {
  LECTURE: "Лекція (спільна)",
  PRACTICE: "Практичне",
};

export const DAY_LABELS = ["", "Понеділок", "Вівторок", "Середа", "Четвер", "П’ятниця", "Субота", "Неділя"];

/** Скорочені назви днів для рядка заняття (індекс — номер дня, 1 = понеділок). */
export const DAY_SHORT_LABELS = ["", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"];

export const READINESS_LABELS: Record<string, string> = {
  EMPTY: "Дисциплін обраного семестру ще немає",
  PARTIAL: "Дані неповні",
  FULL: "Дані повні",
};

/** Заголовки блоку прогалин за кодами `InputIssue.code` і статусом файлів (епік 2 §6.4). */
export const ISSUE_GROUP_LABELS = {
  missingSchedule: "Дисципліни без даних",
  incompleteGroup: "Неперевірені групи",
  periodUnconfirmed: "Не визначено семестр",
  failedFiles: "Неопрацьовані файли",
  other: "Інше",
} as const;

/** Підпис кнопки, що відкриває форму типу й семестру дисципліни (картка дисципліни і підказка в блоці прогалин). */
export const EDIT_TOGGLE_OPEN = "Змінити тип або семестр";

export const CONFIRM_LABELS = {
  groupConfirm: "Підтвердити склад занять",
  groupCancel: "Скасувати підтвердження",
  bulkConfirm: "Підтвердити розклад",
  bulkHint: "Групи з неповними або некоректними даними лишаться непідтвердженими.",
  noClasses: "Немає планових занять",
  regular: "Повернути регулярні заняття",
  noClassesHidden:
    "Щоб позначити «Немає планових занять», спершу скасуйте підтвердження груп цієї дисципліни.",
  planList: "Підтвердити перелік дисциплін",
  periodHint: `Спершу вкажіть семестр: відкрийте картку дисципліни з невизначеним семестром (див. «Не визначено семестр» нижче) і виберіть семестр через «${EDIT_TOGGLE_OPEN}». Поки такі дисципліни є, перелік підтвердити не можна.`,
  partial: "Аналіз буде частковим: для дисциплін і груп із неповними даними результат матиме часткове покриття.",
} as const;

/** Рядок над помилкою індивідуального підтвердження групи: нейтральний щодо напряму (підтвердити чи скасувати). */
export function groupConfirmErrorLabel(groupName: string | undefined): string {
  return groupName ? `Група ${groupName}: не вдалося змінити підтвердження.` : "Не вдалося змінити підтвердження групи.";
}
