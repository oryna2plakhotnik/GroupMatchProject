import { ApiError } from "../api";
import { FILE_UNCHANGED_CODES, prefixedMessage, uniqueByMessage } from "../lib/errorDetails";
import Alert from "../ui/Alert";

/**
 * Повідомлення про помилку без технічних подробиць: текст і деталі з ErrorObject. `compact` — для карток завантаження
 * на `/add`: рамка токенів помилки без заливки й іконки, як причина в рядку файлу.
 */
export default function ErrorNote({
  error,
  compact = false,
  prefix,
  texts,
}: {
  error: unknown;
  compact?: boolean;
  /** Для відмови, після якої контракт гарантує незмінність даних: «Файл не змінено: …» (лише для відомих кодів). */
  prefix?: string;
  /** Підписи за кодом помилки замість серверного тексту (наприклад, для ІНП). */
  texts?: Readonly<Record<string, string>>;
}) {
  if (!error) return null;
  const apiError = error instanceof ApiError ? error : null;
  const raw = (apiError?.code && texts?.[apiError.code]) || apiError?.message || "Не вдалося виконати дію.";
  // Префікс лише для кодів, за яких контракт гарантує незмінність файлу; за мережевого збою, 5xx чи невідомої
  // помилки невідомо, чи змінилися дані.
  const unchanged = apiError?.status !== undefined && !!apiError.code && FILE_UNCHANGED_CODES.has(apiError.code);
  const message = prefix && unchanged ? prefixedMessage(prefix, raw) : raw;
  if (compact) {
    return (
      <div role="alert" className="rounded-ctl border border-err-bd px-2.5 py-1.5 text-xs leading-4 text-err-fg">
        <p>{message}</p>
        {apiError && apiError.details.length > 0 && (
          <ul className="mt-1 list-disc pl-[18px]">
            {uniqueByMessage(apiError.details).map((d) => (
              <li key={d.message}>{d.message}</li>
            ))}
          </ul>
        )}
        {apiError?.code === "INPUT_REVISION_MISMATCH" && <p className="mt-1">Дані оновлено — перевірте їх і повторіть дію.</p>}
      </div>
    );
  }
  return (
    <Alert tone="err" className="mt-3">
      <p>{message}</p>
      {apiError && apiError.details.length > 0 && (
        <ul className="mt-1 list-disc pl-[18px]">
          {uniqueByMessage(apiError.details).map((d) => (
            <li key={d.message}>{d.message}</li>
          ))}
        </ul>
      )}
      {apiError?.code === "INPUT_REVISION_MISMATCH" && <p className="mt-1">Дані оновлено — перевірте їх і повторіть дію.</p>}
    </Alert>
  );
}
