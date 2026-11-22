import { ApiError } from "../api";
import { uniqueByMessage } from "../lib/errorDetails";
import Alert from "../ui/Alert";

/** Повідомлення про помилку без технічних подробиць: текст і деталі з ErrorObject. */
export default function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  const apiError = error instanceof ApiError ? error : null;
  const message = apiError?.message ?? "Не вдалося виконати дію.";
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
