import { useMutation } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { api, type FileDTO } from "../api";
import { fileStatusView } from "../lib/status";
import { canReplace } from "../lib/replacementImpact";
import { useReplaceFile } from "../lib/useReplaceFile";
import { useBusy } from "../lib/useBusy";
import Alert from "../ui/Alert";
import { buttonClass } from "../ui/Button";
import Card from "../ui/Card";
import Icon from "../ui/Icon";
import StatusChip from "../ui/StatusChip";
import ErrorNote from "./ErrorNote";
import FileName from "./FileName";
import ReplaceConfirmDialog from "./ReplaceConfirmDialog";

interface Props {
  file: FileDTO | undefined;
  revision: number;
  onChanged: () => void;
}

const PICKER_FOCUS =
  "focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent";

/**
 * Додавання ІНП і заміна файлу, який не вдалося опрацювати (US-04, US-05.1).
 * Вибір файлу одразу запускає завантаження: окремої кнопки «Додати» немає (як у макеті).
 */
export default function InpUpload({ file, revision, onChanged }: Props) {
  const [shownName, setShownName] = useState<string | null>(null);
  // Вибір, зроблений під час триваючої обробки, відкидається: кажемо про це, а не мовчимо.
  const [ignored, setIgnored] = useState(false);
  // Будь-яка мутація сесії (не лише завантаження): вибір файлу не надсилає запит зі старою ревізією.
  const busy = useBusy();

  // Перше завантаження (файлу ще немає); заміну наявного файлу веде `useReplaceFile` із підтвердженням втрати правок.
  const mutation = useMutation({
    mutationFn: (chosen: File) => api.uploadInp(chosen, revision),
    onSuccess: (_, chosen) => {
      setShownName(chosen.name);
      onChanged();
    },
    onError: onChanged,
  });
  const replace = useReplaceFile({
    file,
    revision,
    onChanged,
    onReplaced: (chosen) => setShownName(chosen.name),
  });
  const processing = mutation.isPending || replace.isPending;

  useEffect(() => {
    if (!busy) setIgnored(false);
  }, [busy]);

  const failed = file?.status === "FAILED";

  const picker = (className: string, label: ReactNode) => (
    <label
      aria-disabled={busy || undefined}
      className={`${className} ${PICKER_FOCUS} ${busy ? "pointer-events-none aria-disabled:text-muted" : "cursor-pointer"}`}
    >
      {processing && <Icon name="spinner" />}
      {processing ? "Обробляємо…" : label}
      <input
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        onChange={(e) => {
          const chosen = e.target.files?.[0];
          // Поле скидається без перемонтування й без `disabled`: фокус лишається на кнопці (WCAG 2.4.3),
          // а той самий файл можна вибрати знову (повтор після помилки). Ім'я поля — видимий текст кнопки (WCAG 2.5.3).
          e.target.value = "";
          if (!chosen) return;
          if (busy) setIgnored(true);
          else if (file) replace.start(chosen);
          else mutation.mutate(chosen);
        }}
      />
    </label>
  );

  return (
    <Card className="flex flex-col space-y-4">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-h3">1. Ваш ІНП (PDF)</h2>
          {file && <StatusChip view={fileStatusView(file.status)} />}
        </div>
        <p className="text-small text-muted">Файл індивідуального навчального плану із САЗ.</p>
      </div>

      {file && (
        <div className="flex min-h-11 items-center justify-between gap-3 rounded-ctl border border-line bg-soft px-4 py-2">
          <span className="flex min-w-0 flex-1 items-center gap-2.5">
            <Icon name="file" size={20} className="shrink-0 text-accent" />
            <FileName name={shownName ?? file.filename} className="text-xs font-semibold" />
          </span>
          {canReplace(file) && picker(
            "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded text-xs font-semibold text-accent hover:underline",
            // FAILED — виправлення ("Замінити"); опрацьований ІНП можна замінити новим (з підтвердженням втрати правок).
            failed ? (
              <>
                Замінити<span className="sr-only"> файл ІНП</span>
              </>
            ) : (
              "Завантажити новий ІНП"
            ),
          )}
        </div>
      )}

      {file && !failed && canReplace(file) && (
        <p className="text-small text-muted">
          Заміна ІНП скине підтвердження переліку дисциплін і груп зачеплених дисциплін, а поточний результат аналізу
          очиститься. Якщо від цього файлу залежать ваші правки, перед заміною буде попередження.
        </p>
      )}

      {file?.error && (
        <Alert tone="err" title="Причина">
          {file.error.message} Замініть файл текстовим PDF ІНП з САЗ.
        </Alert>
      )}

      {file && file.warnings.length > 0 && (
        <Alert tone="warn" title="Під час опрацювання є попередження">
          <ul className="mt-1 list-disc pl-[18px]">
            {file.warnings.map((w, i) => (
              <li key={i}>
                {w.message}
                {w.location ? ` (${w.location})` : ""}
              </li>
            ))}
          </ul>
        </Alert>
      )}

      {!file && (
        // Кнопка притиснута донизу картки: у початковому стані вона вирівнюється з кнопкою розкладів.
        <div className="!mt-auto pt-4">
          {picker(
            `${buttonClass({ variant: "tonal", block: true })} h-11`,
            <>
              <Icon name="upload" size={18} />
              Завантажити ІНП
            </>,
          )}
        </div>
      )}
      {/* Порожня область стану не повинна додавати проміжок у колонці картки. */}
      <div role="status" className={ignored ? "" : "!mt-0"}>
        {ignored && (
          <p className="text-small text-muted">
            Зачекайте, поки завершиться обробка: файл не додано, виберіть його ще раз.
          </p>
        )}
      </div>
      <ErrorNote error={mutation.error ?? (replace.pending ? null : replace.error)} />
      <ReplaceConfirmDialog
        impact={replace.pending?.impact ?? null}
        sourceType="INP"
        busy={busy}
        error={replace.error}
        onConfirm={replace.confirm}
        onCancel={replace.cancel}
      />
    </Card>
  );
}
