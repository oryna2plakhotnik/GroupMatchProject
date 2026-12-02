// Що показує /check за станом завантаження. Помилка фонового оновлення (наприклад, після невдалої зміни, коли мережа
// лежить) не підміняє сторінку помилкою, якщо дані вже є: інакше всі форми розмонтувалися б і чернетки зникли.

export interface CheckViewInput {
  /** Перше завантаження ще триває (даних немає). */
  pending: boolean;
  hasData: boolean;
  hasError: boolean;
  /** ІНП опрацьовано: перевіряти є що. */
  inpReady: boolean;
  /** Триває запуск аналізу. */
  runnerBusy: boolean;
}

export interface CheckView {
  kind: "loading" | "error" | "redirect" | "waiting" | "page";
  /** Дані є, але останнє оновлення не вдалося: показати банер, а не підміняти сторінку. */
  refreshError: boolean;
}

export function checkView({ pending, hasData, hasError, inpReady, runnerBusy }: CheckViewInput): CheckView {
  if (!hasData) return { kind: pending ? "loading" : "error", refreshError: false };
  if (!inpReady) return { kind: "redirect", refreshError: false };
  if (runnerBusy) return { kind: "waiting", refreshError: false };
  return { kind: "page", refreshError: hasError };
}
