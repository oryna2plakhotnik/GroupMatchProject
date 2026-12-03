import type { AnalysisDTO } from "../api";
import { exportAvailability, type ExportUnavailableReason } from "../lib/analysisView";
import { clampWeek } from "../lib/calendarLayout";

// Чисті правила завантаження звіту з `/result` (`epics/06` §6.4, §6.7).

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

export interface SaveNote {
  tone: "warn" | "err" | "ok";
  /** Короткий заголовок (для успіху); решта повідомлень — лише `text`. */
  title?: string;
  text: string;
}

export interface SaveReportDeps {
  /** Результат, який бачить студент: свіжий `GET /analysis` має з ним збігатися. */
  shown: AnalysisDTO;
  /** Поточна редакція вхідних даних (`GET /input`). */
  revision: number;
  /** Тиждень календаря, показаний на `/result`; у звіт потрапляє обмеженим кількістю тижнів результату. */
  week: number;
  /** Один свіжий `GET /analysis`: звіт будується лише з нього, не з кешу (`api.md` §12). */
  refetch: () => Promise<AnalysisDTO | null>;
  buildHtml: (analysis: AnalysisDTO, options: { week: number; generatedAt: Date }) => Promise<string> | string;
  download: (html: string, fileName: string) => void;
  now: () => Date;
}

/**
 * Завантаження HTML-звіту: свіжий результат має збігатися з показаним (`isSameResult`) і дозволяти експорт
 * (`exportAvailability`); інакше файл не формується. Повертає повідомлення для студента, не кидає помилок.
 */
export async function saveReport(deps: SaveReportDeps): Promise<SaveNote> {
  try {
    const fresh = await deps.refetch();
    const availability = exportAvailability(fresh, deps.revision);
    if (!fresh || !isSameResult(deps.shown, fresh) || !availability.available) {
      return { tone: "warn", text: availability.available ? REPORT_CHANGED_MESSAGE : exportBlockedMessage(availability.reason) };
    }
    const now = deps.now();
    // Той самий тиждень, що потрапить у файл: звіт обмежує його кількістю тижнів результату.
    const week = clampWeek(deps.week, fresh.details?.period.effectiveWeekCount ?? 1);
    const html = await deps.buildHtml(fresh, { week, generatedAt: now });
    deps.download(html, reportFileName(fresh.details?.period.semester ?? "semester", now));
    return { tone: "ok", title: "Звіт завантажено", text: "HTML-файл збережено на ваш пристрій." };
  } catch {
    return { tone: "err", text: "Не вдалося сформувати звіт. Спробуйте ще раз." };
  }
}

/** Підмножина результату `refetch()` TanStack Query, потрібна для звіту. */
export interface RefetchResult<T> {
  data?: { data: T } | undefined;
  isError: boolean;
}

/**
 * `refetch()` при збої мережі чи 5xx не кидає помилку: повертає `isError` і попередні (кешовані) дані. Такий результат
 * не свіжий, і звіт з нього не будується (`api.md` §12), тож помилку перетворюємо на виняток.
 */
export function freshFromRefetch<T>(result: RefetchResult<T>): T | null {
  if (result.isError) throw new Error("Не вдалося отримати свіжий GET /analysis: результат може бути закешованим.");
  return result.data?.data ?? null;
}

/** Повідомлення про звіт разом із результатом (`calculatedAt`), для якого його показано. */
export interface StoredNote {
  note: SaveNote;
  calculatedAt: string | null;
}

/**
 * Успіх показується лише для того результату, для якого воно з'явилося (після повторного запуску зникає). Попередження
 * й помилка до результату не прив'язані: «Результат оновився» з'являється саме тоді, коли `refetch` приніс інший
 * `calculatedAt`; їх скидають повторний запуск, перевірка стану й закриття банера.
 */
export function noteForResult(stored: StoredNote | null, calculatedAt: string | null): SaveNote | null {
  if (!stored) return null;
  if (stored.note.tone !== "ok") return stored.note;
  return stored.calculatedAt === calculatedAt ? stored.note : null;
}

/** Плавна прокрутка ігнорує `prefers-reduced-motion`: для таких користувачів вона миттєва. */
export function revealScrollBehavior(prefersReducedMotion: boolean): "auto" | "smooth" {
  return prefersReducedMotion ? "auto" : "smooth";
}

/** Попередження й помилку треба показати (прокрутити вгору): файлу немає, а банер може бути поза екраном. */
export function shouldRevealNote(note: SaveNote | null): boolean {
  return note !== null && note.tone !== "ok";
}
