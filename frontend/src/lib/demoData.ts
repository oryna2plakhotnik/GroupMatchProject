import { api, sessionStore, type FileUploadItem, type Semester } from "../api";

// «Спробувати на демо-даних» (епік 7, 7.3): нова сесія й завантаження знеособлених демо-файлів звичайним API.
// Бізнес-логіки немає: зіставлення, підтвердження й аналіз студент виконує сам. Секрет сесії нікуди не виводиться.

/** Семестр демо-файлів: розклад і ІНП-зразок — весна 2025–2026 (`backend/tests/fixtures/README.md`). */
export const DEMO_SEMESTER: Semester = "SPRING";

/** Копії фікстур у `frontend/public/demo/`; збіг перевіряє `backend/tests/test_demo_files_match_fixtures.py`. */
export const DEMO_FILES = {
  inp: "/demo/inp_sample_2025_2026.pdf",
  schedule: "/demo/schedule_sample.xlsx",
};

export interface DemoDeps {
  fetchFile: (url: string) => Promise<File>;
  createSession: typeof api.createSession;
  storeSession: (id: string) => void;
  /** Поточна сесія браузера: після невдачі її повертають, а без неї — очищають нову. */
  currentSession?: () => string | null;
  clearSession?: () => void;
  uploadInp: typeof api.uploadInp;
  uploadSchedules: typeof api.uploadSchedules;
}

/** Перші байти файла за розширенням: SPA-rewrite може віддати `index.html` із 200 замість відсутнього файла. */
const SIGNATURES: Record<string, string> = { pdf: "%PDF", xlsx: "PK" };

export async function fetchStatic(url: string): Promise<File> {
  const failed = (reason: string) => new Error(`Не вдалося завантажити демо-файл. ${reason}`);
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store" });
  } catch {
    throw failed("Перевірте з’єднання й спробуйте ще раз.");
  }
  if (!res.ok) throw failed("Спробуйте ще раз пізніше.");
  const blob = await res.blob();
  const signature = SIGNATURES[url.split(".").pop() ?? ""];
  if (signature && (await blob.slice(0, signature.length).text()) !== signature) {
    throw failed("Файл на сервері пошкоджений або відсутній.");
  }
  return new File([blob], url.split("/").pop() ?? "demo");
}

/** `POST /files` повертає 200 і для файла, який не розібрано: помилка лежить у `status = FAILED` (api.md §9.1). */
function assertNotFailed(items: FileUploadItem[]): void {
  for (const item of items) {
    if (item.outcome === "CREATED" && item.file.status === "FAILED") {
      throw new Error(item.file.error?.message ?? "Демо-файл не вдалося опрацювати.");
    }
  }
}

const defaultDeps: DemoDeps = {
  fetchFile: fetchStatic,
  createSession: api.createSession,
  storeSession: sessionStore.set,
  currentSession: sessionStore.get,
  clearSession: sessionStore.clear,
  uploadInp: api.uploadInp,
  uploadSchedules: api.uploadSchedules,
};

/**
 * Файли беруться до створення сесії: недоступний демо-файл не залишає порожньої сесії. Далі — `POST /sessions`,
 * `POST /files` (ІНП), `POST /files` (розклад) з актуальною ревізією вхідних даних.
 */
export async function startDemo(deps: DemoDeps = defaultDeps): Promise<void> {
  const inp = await deps.fetchFile(DEMO_FILES.inp);
  const schedule = await deps.fetchFile(DEMO_FILES.schedule);

  const previous = deps.currentSession?.() ?? null;
  const session = await deps.createSession(DEMO_SEMESTER);
  deps.storeSession(session.data.sessionId);

  try {
    const inpResult = await deps.uploadInp(inp, session.meta.inputRevision);
    assertNotFailed(inpResult.data.items);
    const scheduleResult = await deps.uploadSchedules([schedule], inpResult.meta.inputRevision);
    assertNotFailed(scheduleResult.response.data.items);
  } catch (error) {
    // Без цього браузер лишився б із порожньою сесією, а сторінка старту повела б на /check і сховала б помилку.
    if (previous) deps.storeSession(previous);
    else deps.clearSession?.();
    throw error;
  }
}

/** Знімок файлів сесії (`id@покоління`): будь-яка заміна, додавання чи видалення файла його змінює. */
export function fileSnapshot(files: readonly { id: string; generation: number }[]): string {
  return files
    .map((f) => `${f.id}@${f.generation}`)
    .sort()
    .join("|");
}

/** Банер «це демо-дані» лишається, лише поки файли такі, як одразу після завантаження демо (знімок ще не зроблено — показуємо). */
export function demoBannerVisible(
  isDemo: boolean,
  snapshot: string | null,
  files: readonly { id: string; generation: number }[],
): boolean {
  return isDemo && (snapshot === null || snapshot === fileSnapshot(files));
}
