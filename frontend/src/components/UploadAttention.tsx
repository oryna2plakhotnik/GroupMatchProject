import { attentionGroups, type UploadResultLine } from "../lib/uploadResults";
import Alert from "../ui/Alert";

/**
 * Компактні повідомлення про результат завантаження, що не видно в картках файлів (повтор, невідомий результат).
 * Один заголовок на групу й один короткий рядок «вибрана назва — Розклад N» на файл, тож пакетне завантаження
 * лишається читабельним. Повний текст рядків (з серверним повідомленням) зберігається в `UploadResultLine.text`.
 */
export default function UploadAttention({ lines }: { lines: UploadResultLine[] }) {
  const groups = attentionGroups(lines);
  return (
    <div className="space-y-2">
      {groups.map((g) => (
        <Alert key={g.heading} tone="info" title={g.heading}>
          {g.details.length === 1 ? (
            <p>{g.details[0]}</p>
          ) : (
            <ul className="mt-1 space-y-1">
              {g.details.map((d, i) => (
                <li key={`${i}-${d}`}>{d}</li>
              ))}
            </ul>
          )}
        </Alert>
      ))}
    </div>
  );
}
