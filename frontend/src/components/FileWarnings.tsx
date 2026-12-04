import type { FileDTO } from "../api";

/**
 * Попередження опрацювання файлу на /add: компактні рядки в рамці токенів попередження — так само, як причина помилки
 * в неопрацьованого файлу. Без заголовка й без місця в файлі («Аркуш 1, рядок 23»): що саме уточнити, студент побачить
 * на кроці перевірки.
 */
export default function FileWarnings({ warnings }: { warnings: FileDTO["warnings"] }) {
  return (
    <>
      {warnings.map((w, i) => (
        <p key={i} className="rounded-ctl border border-warn-bd px-2.5 py-1.5 text-xs leading-4 text-warn-fg">
          {w.message}
        </p>
      ))}
    </>
  );
}
