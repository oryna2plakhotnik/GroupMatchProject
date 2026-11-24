import type { FileDTO, FileUploadItem } from "../api";
import { matchUploadItems, scheduleTitle, uploadPositionLabel } from "./scheduleFiles";
import { fileStatusView } from "./status";

/** Рядок «Результату завантаження»; підписи фіксуються в момент відповіді, щоб пізніші заміни їх не переписали. */
export interface UploadResultLine {
  key: string;
  text: string;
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
    const label = `${uploadPositionLabel(position)} (${chosenNames[position]})`;
    const item = byPosition.get(position);
    if (!item) {
      return { key: clientFileId, text: `${label}: результат невідомий. Оновіть сторінку й перевірте перелік розкладів.` };
    }
    if (item.outcome === "CREATED") {
      const status = fileStatusView(item.file.status).label.toLowerCase();
      return { key: clientFileId, text: `${label}: додано як «${item.file.filename}» — ${status}.` };
    }
    const existing = known.get(item.existingFileId);
    if (!existing) return { key: clientFileId, text: `${label}: ${item.warning.message}` };
    const title = scheduleTitle(existing.filename, names[existing.id]);
    const hint =
      existing.status === "FAILED"
        ? ` Його не вдалося опрацювати: замініть його кнопкою «Замінити файл» у рядку «${title}» нижче.`
        : "";
    return { key: clientFileId, text: `${label}: ${item.warning.message} Це «${title}».${hint}` };
  });
}
