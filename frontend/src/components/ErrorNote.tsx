import { ApiError } from "../api";

/** Повідомлення про помилку без технічних подробиць: текст і деталі з ErrorObject. */
export default function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  const apiError = error instanceof ApiError ? error : null;
  const message = apiError?.message ?? "Не вдалося виконати дію.";
  return (
    <div role="alert" className="mt-2 rounded border border-red-200 bg-red-50 p-2 text-sm text-red-800">
      <p>{message}</p>
      {apiError && apiError.details.length > 0 && (
        <ul className="mt-1 list-disc pl-5">
          {apiError.details.map((d) => (
            <li key={`${d.path}-${d.code}`}>{d.message}</li>
          ))}
        </ul>
      )}
      {apiError?.code === "INPUT_REVISION_MISMATCH" && <p className="mt-1">Дані оновлено — перевірте їх і повторіть дію.</p>}
    </div>
  );
}
