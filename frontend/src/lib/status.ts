import type { IconName } from "../ui/Icon";
import type { Tone } from "../ui/Chip";
import {
  DISCIPLINE_STATUS_LABELS,
  FILE_STATUS_LABELS,
  GROUP_STATUS_LABELS,
  MATCH_KIND_LABELS,
  READINESS_LABELS,
} from "./labels";

/** Вигляд стану: тон, іконка й підпис. Самі стани визначає backend (api.md §3), тут лише подання. */
export interface StatusView {
  tone: Tone;
  icon: IconName;
  label: string;
}

const UNKNOWN: Omit<StatusView, "label"> = { tone: "neu", icon: "info" };

function pick(
  map: Record<string, Omit<StatusView, "label">>,
  labels: Record<string, string>,
  value: string,
): StatusView {
  return { ...(map[value] ?? UNKNOWN), label: labels[value] ?? value };
}

const FILE: Record<string, Omit<StatusView, "label">> = {
  PROCESSING: { tone: "neu", icon: "spinner" },
  PROCESSED: { tone: "ok", icon: "check-circle" },
  PROCESSED_WITH_WARNINGS: { tone: "warn", icon: "alert" },
  FAILED: { tone: "err", icon: "x-circle" },
};

// «Неперевірена» — не помилка, а відсутність перевірки: нейтральний тон, не червоний.
const GROUP: Record<string, Omit<StatusView, "label">> = {
  COMPLETE: { tone: "ok", icon: "check-circle" },
  UNCHECKED_MISSING_DATA: { tone: "neu", icon: "dashed" },
};

const DISCIPLINE: Record<string, Omit<StatusView, "label">> = {
  CONFIRMED: { tone: "info", icon: "check-circle" },
  NEEDS_MATCHING_CONFIRMATION: { tone: "warn", icon: "link" },
  NOT_FOUND_IN_SCHEDULE: { tone: "neu", icon: "search" },
  NO_SCHEDULED_CLASSES: { tone: "neu", icon: "minus-circle" },
};

const READINESS: Record<string, Omit<StatusView, "label">> = {
  EMPTY: { tone: "neu", icon: "dashed" },
  PARTIAL: { tone: "warn", icon: "alert" },
  FULL: { tone: "ok", icon: "check-circle" },
};

// Схожа назва — привід перевірити, а не рекомендація: тон попередження, не «успіх».
const MATCH_KIND: Record<string, Omit<StatusView, "label">> = {
  EXACT: { tone: "info", icon: "link" },
  APPROXIMATE: { tone: "warn", icon: "link" },
};

export const matchKindView = (kind: string) => pick(MATCH_KIND, MATCH_KIND_LABELS, kind);
export const fileStatusView = (status: string) => pick(FILE, FILE_STATUS_LABELS, status);
export const groupStatusView = (status: string) => pick(GROUP, GROUP_STATUS_LABELS, status);
export const disciplineStatusView = (status: string) => pick(DISCIPLINE, DISCIPLINE_STATUS_LABELS, status);
export const readinessView = (readiness: string) => pick(READINESS, READINESS_LABELS, readiness);

export const dataCompleteView = (complete: boolean): StatusView =>
  complete
    ? { tone: "ok", icon: "check-circle", label: "Дані повні" }
    : { tone: "warn", icon: "alert", label: "Дані неповні" };

/** Чип даних спільних лекцій; «не перевірено» — нейтральний, як неперевірена група. */
export const lecturesDataView = (state: "COMPLETE" | "INCOMPLETE" | "UNCHECKED"): StatusView =>
  state === "UNCHECKED"
    ? { tone: "neu", icon: "dashed", label: "Дані лекцій: не перевірено" }
    : scopedDataCompleteView("лекцій", state === "COMPLETE");

/** Чип повноти з назвою предмета («Дані дисципліни: повні», «Дані лекцій: неповні»): однакові чипи поруч розрізняються. */
export const scopedDataCompleteView = (scope: string, complete: boolean): StatusView => ({
  ...dataCompleteView(complete),
  label: `Дані ${scope}: ${complete ? "повні" : "неповні"}`,
});

export const MANUAL_VIEW: StatusView = { tone: "man", icon: "pencil", label: "Додано вручну" };

/** ІНП опрацьовано (з попередженнями чи без): можна переходити до перевірки даних. */
export const isInpReady = (status: string | undefined) => status === "PROCESSED" || status === "PROCESSED_WITH_WARNINGS";

const MANUAL_EDITED_VIEW: StatusView = { tone: "man", icon: "pencil", label: "Змінено вручну" };

/** Позначка «Змінено вручну» для дисципліни, якщо студент виправив тип чи семестр (US-08). */
export const manuallyEditedView = (manuallyEditedFields: string[]): StatusView | null =>
  manuallyEditedFields.length > 0 ? MANUAL_EDITED_VIEW : null;
