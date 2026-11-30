import type { AnalysisDTO } from "../api";
import type { ExportUnavailableReason } from "../lib/analysisView";

// Чисті правила екрана «Збереження звіту» (`epics/06` §6.4, §6.7).

const pad = (n: number) => String(n).padStart(2, "0");

/** `groupmatch-zvit-<семестр>-<YYYY-MM-DD>.html`: без ідентифікаторів сесії чи результату. */
export function reportFileName(semester: string, date: Date): string {
  return `groupmatch-zvit-${semester.toLowerCase()}-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.html`;
}

/** Свіжий `GET /analysis` збігається з показаним результатом: той самий запис, редакція й час завершення. */
export function isSameResult(shown: AnalysisDTO, fresh: AnalysisDTO): boolean {
  return shown.id === fresh.id && shown.inputRevision === fresh.inputRevision && shown.calculatedAt === fresh.calculatedAt;
}

export function exportBlockedMessage(reason: ExportUnavailableReason): string {
  return reason === "OUTDATED"
    ? "Дані змінено — запустіть аналіз ще раз"
    : "Підсумковий звіт формується лише для завершеного аналізу";
}

export const REPORT_CHANGED_MESSAGE = "Результат оновився — перегляньте його й збережіть ще раз";

/** Завантаження рядка як файлу: Blob, тимчасове `<a download>` і `revokeObjectURL`. Лише в браузері. */
export function downloadHtml(html: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Завантаження стартує асинхронно: звільняємо URL із затримкою, щоб не обірвати його в частини браузерів.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
