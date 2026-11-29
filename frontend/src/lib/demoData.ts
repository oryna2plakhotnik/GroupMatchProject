import { api, sessionStore, type Semester } from "../api";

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
  uploadInp: typeof api.uploadInp;
  uploadSchedules: typeof api.uploadSchedules;
}

async function fetchStatic(url: string): Promise<File> {
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store" });
  } catch {
    throw new Error("Не вдалося завантажити демо-файл. Перевірте з’єднання й спробуйте ще раз.");
  }
  if (!res.ok) throw new Error("Не вдалося завантажити демо-файл. Спробуйте ще раз пізніше.");
  return new File([await res.blob()], url.split("/").pop() ?? "demo");
}

const defaultDeps: DemoDeps = {
  fetchFile: fetchStatic,
  createSession: api.createSession,
  storeSession: sessionStore.set,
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

  const session = await deps.createSession(DEMO_SEMESTER);
  deps.storeSession(session.data.sessionId);

  const inpResult = await deps.uploadInp(inp, session.meta.inputRevision);
  await deps.uploadSchedules([schedule], inpResult.meta.inputRevision);
}
