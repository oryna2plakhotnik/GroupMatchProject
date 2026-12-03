/**
 * Підписи файлів розкладів на /add (Епік 4 §6.5, §14 п. 10; рішення Т1 від 24.11).
 *
 * Назва вибраного файлу може містити ПІБ, тому сервер її не зберігає (`FileDTO.filename` — «Розклад N.xlsx»), а UI
 * тримає її лише в стані сторінки: не в localStorage, не на сервері. Дві нумерації не змішуються: «Файл N» — порядок
 * файлу в поточному запиті, «Розклад N» — номер слота з підпису сервера.
 */

/** Не більше файлів в одному запиті POST /files (overview.md §8); остаточно перевіряє сервер. */
export const MAX_FILES_PER_REQUEST = 10;

export const FILE_NAME_NOT_STORED_NOTE =
  "Назву вашого файлу сервер не зберігає. Після перезавантаження чи на іншому пристрої видно лише номер. " +
  "Для заміни виберіть виправлений файл.";

export const uploadPositionLabel = (index: number): string => `Файл ${index + 1} із вашого завантаження`;

const SERVER_EXTENSION = /\.(xlsx|docx)$/;

/** Підпис у переліку: «Розклад N.xlsx» або, поки назва є в стані сторінки, «Розклад N (назва)». */
export function scheduleTitle(filename: string, chosenName?: string | null): string {
  if (!chosenName) return filename;
  return `${filename.replace(SERVER_EXTENSION, "")} (${chosenName})`;
}

/** Підписи компактного рядка: назва (вибрана, поки відома, інакше з сервера) і окремо «Розклад N» (лише за відомої назви). */
export function scheduleRowLabels(filename: string, chosenName?: string | null): { name: string; slot: string | null } {
  if (!chosenName) return { name: filename, slot: null };
  return { name: chosenName, slot: filename.replace(SERVER_EXTENSION, "") };
}

export function tooManyFilesMessage(count: number): string | null {
  if (count <= MAX_FILES_PER_REQUEST) return null;
  return (
    `Вибрано файлів: ${count}. За один раз можна додати не більше ${MAX_FILES_PER_REQUEST}: ` +
    "виберіть частину й додайте решту наступним завантаженням."
  );
}

interface UploadItemLike {
  clientFileId: string;
  outcome: "CREATED" | "ALREADY_PRESENT";
  file?: { id: string };
}

/** Результати сервера в порядку маніфесту запиту; `position` — індекс файлу в ньому. */
export function matchUploadItems<T extends UploadItemLike>(
  clientFileIds: string[],
  items: T[],
): { position: number; item: T }[] {
  const byClientId = new Map(items.map((item) => [item.clientFileId, item]));
  return clientFileIds.flatMap((clientFileId, position) => {
    const item = byClientId.get(clientFileId);
    return item ? [{ position, item }] : [];
  });
}

/** Назви вибраних файлів для щойно створених записів: `FileDTO.id → назва` (лише стан сторінки). */
export function namesByFileId<T extends UploadItemLike>(
  clientFileIds: string[],
  names: string[],
  items: T[],
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const { position, item } of matchUploadItems(clientFileIds, items)) {
    if (item.outcome === "CREATED" && item.file) result[item.file.id] = names[position];
  }
  return result;
}

/** «1 прихований файл», «2 приховані файли», «5 прихованих файлів». */
function hiddenFiles(n: number): string {
  const last = n % 10;
  const form =
    n % 100 >= 11 && n % 100 <= 14
      ? "прихованих файлів"
      : last === 1
        ? "прихований файл"
        : last >= 2 && last <= 4
          ? "приховані файли"
          : "прихованих файлів";
  return `${n} ${form}`;
}

/** Попередження про проблемні файли у згорнутій частині переліку; `null`, якщо таких немає. */
export function hiddenFilesNotice(failed: number, warned: number): string | null {
  if (failed + warned === 0) return null;
  const sentences = [
    failed > 0 && `${hiddenFiles(failed)} не опрацьовано.`,
    warned > 0 && `${hiddenFiles(warned)} опрацьовано з попередженнями.`,
    "Розгорніть список, щоб переглянути причини.",
  ];
  return sentences.filter(Boolean).join(" ");
}
