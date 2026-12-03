import type { FileDTO, FileUploadItem } from "../api";
import { filesWord, matchUploadItems, scheduleRowLabels, scheduleTitle, uploadPositionLabel } from "./scheduleFiles";
import { fileStatusView } from "./status";

/** Підпис повтору за структурованим кодом `DUPLICATE_FILE` (як підписи станів у labels.ts): серверний текст не розбирається. */
export const DUPLICATE_HEADING = "Файл уже додано";
export const DUPLICATE_HEADING_PLURAL = "Файли вже додано";
export const UNKNOWN_RESULT_HEADING = "Результат невідомий";

/** Рядок «Результату завантаження»; підписи фіксуються в момент відповіді, щоб пізніші заміни їх не переписали. */
export interface UploadResultLine {
  key: string;
  /** Повний текст (підпис «Файл N із вашого завантаження» і серверне повідомлення); у компактному блоці не показується. */
  text: string;
  /**
   * `true` для рядків, чия інформація не видна в картках файлів: повтор (`ALREADY_PRESENT`) і невідомий результат.
   * Рядок про створений файл (`CREATED`) дублює картку (назва, статус), тому поля не має.
   */
  needsAttention?: true;
  /** Заголовок компактного повідомлення (лише для рядків, що потребують уваги). */
  heading?: string;
  /** Короткий рядок «вибрана назва — Розклад N»: пов'язує вибраний файл з уже доданим розкладом. */
  detail?: string;
}

/** Рядки, які варто показати окремим блоком: решту вже показують картки файлів. */
export const linesNeedingAttention = (lines: UploadResultLine[]): UploadResultLine[] =>
  lines.filter((l) => l.needsAttention);

/**
 * Короткий підсумок для допоміжних технологій (WCAG 4.1.3): картки файлів не є живою областю, а компактний блок
 * показує лише повтори й невідомі результати, тож успішне додавання інакше ніде не оголошується.
 * `null`, якщо жодного файлу не створено.
 */
export function uploadSummary(items: FileUploadItem[]): string | null {
  const createdFiles = items.flatMap((item) => (item.outcome === "CREATED" ? [item.file] : []));
  if (createdFiles.length === 0) return null;
  const failed = createdFiles.filter((f) => f.status === "FAILED").length;
  const head = `Додано ${createdFiles.length} ${filesWord(createdFiles.length)}`;
  return failed > 0 ? `${head}, не опрацьовано ${failed}.` : `${head}.`;
}

export interface AttentionGroup {
  heading: string;
  details: string[];
}

/** Групує повідомлення за заголовком, зберігаючи порядок вибору; кілька повторів — один заголовок у множині. */
export function attentionGroups(lines: UploadResultLine[]): AttentionGroup[] {
  const groups = new Map<string, string[]>();
  for (const line of linesNeedingAttention(lines)) {
    const heading = line.heading ?? UNKNOWN_RESULT_HEADING;
    groups.set(heading, [...(groups.get(heading) ?? []), line.detail ?? line.text]);
  }
  return [...groups].map(([heading, details]) => ({
    heading: heading === DUPLICATE_HEADING && details.length > 1 ? DUPLICATE_HEADING_PLURAL : heading,
    details,
  }));
}

/**
 * Рядки результату в порядку вибраних файлів (Епік 4 §6.5). Повтор указує, який саме «Розклад N» збігся: серед уже
 * наявних файлів або щойно створених у цьому самому запиті. Текст повтору — з сервера (`warning.message`).
 */
export function uploadResultLines(
  clientFileIds: string[],
  chosenNames: string[],
  items: FileUploadItem[],
  schedules: FileDTO[],
  names: Record<string, string>,
): UploadResultLine[] {
  const known = new Map(schedules.map((f) => [f.id, f]));
  for (const item of items) if (item.outcome === "CREATED") known.set(item.file.id, item.file);

  const byPosition = new Map(matchUploadItems(clientFileIds, items).map(({ position, item }) => [position, item]));
  return clientFileIds.map((clientFileId, position) => {
    const chosen = chosenNames[position] ?? "";
    const label = `${uploadPositionLabel(position)} (${chosen})`;
    const item = byPosition.get(position);
    if (!item) {
      return {
        key: clientFileId,
        text: `${label}: результат невідомий. Оновіть сторінку й перевірте перелік розкладів.`,
        needsAttention: true,
        heading: UNKNOWN_RESULT_HEADING,
        detail: `${chosen} — оновіть сторінку й перевірте перелік розкладів`,
      };
    }
    if (item.outcome === "CREATED") {
      const status = fileStatusView(item.file.status).label.toLowerCase();
      return { key: clientFileId, text: `${label}: додано як «${item.file.filename}» — ${status}.` };
    }
    // Заголовок — за кодом (структурованим полем), для невідомого коду — серверний текст як є.
    const code: string = item.warning.code;
    const heading = code === "DUPLICATE_FILE" ? DUPLICATE_HEADING : item.warning.message;
    const existing = known.get(item.existingFileId);
    if (!existing) {
      return { key: clientFileId, text: `${label}: ${item.warning.message}`, needsAttention: true, heading, detail: chosen };
    }
    const title = scheduleTitle(existing.filename, names[existing.id]);
    const failed = existing.status === "FAILED";
    const hint = failed
      ? ` Його не вдалося опрацювати: замініть його кнопкою «Замінити» у рядку «${title}» нижче.`
      : "";
    const slot = scheduleRowLabels(existing.filename, chosen).slot ?? existing.filename;
    return {
      key: clientFileId,
      text: `${label}: ${item.warning.message} Це «${title}».${hint}`,
      needsAttention: true,
      heading,
      detail: `${chosen} — ${slot}${failed ? " (не опрацьовано, замініть його нижче)" : ""}`,
    };
  });
}
