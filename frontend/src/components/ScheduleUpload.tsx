import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type FileDTO } from "../api";
import {
  FILE_NAME_NOT_STORED_NOTE,
  MAX_FILES_PER_REQUEST,
  namesByFileId,
  scheduleRowLabels,
  scheduleTitle,
  tooManyFilesMessage,
} from "../lib/scheduleFiles";
import { linesNeedingAttention, uploadResultLines, type UploadResultLine } from "../lib/uploadResults";
import { fileStatusView } from "../lib/status";
import { useBusy } from "../lib/useBusy";
import { canReplace } from "../lib/replacementImpact";
import { useReplaceFile } from "../lib/useReplaceFile";
import Alert from "../ui/Alert";
import { buttonClass } from "../ui/Button";
import Card from "../ui/Card";
import Chip from "../ui/Chip";
import Icon from "../ui/Icon";
import ErrorNote from "./ErrorNote";
import FileName from "./FileName";
import ReplaceConfirmDialog from "./ReplaceConfirmDialog";

/** Перелік довший за це число згортається до перших `COLLAPSED_SHOWN` файлів (макет: «Переглянути всі файли (ще 3)»). */
const COLLAPSE_AFTER = 3;
const COLLAPSED_SHOWN = 2;

const ACCEPT =
  ".xlsx,.docx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet," +
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Українське слово «файл» після числа (1 файл, 2–4 файли, 5+ файлів). */
function filesWord(n: number): string {
  const last = n % 10;
  if (n % 100 >= 11 && n % 100 <= 14) return "файлів";
  if (last === 1) return "файл";
  return last >= 2 && last <= 4 ? "файли" : "файлів";
}

interface Props {
  files: FileDTO[];
  revision: number;
  /** ІНП опрацьовано: крок перевірки доступний, туди можна вести по ручне додавання. */
  inpReady: boolean;
  onChanged: () => void;
}

/**
 * Додавання розкладів і заміна файлу, який не вдалося опрацювати (US-04, US-05.1; Епік 4 §6.5).
 * Назви вибраних файлів живуть лише в стані цієї сторінки: на сервер, у localStorage чи логи вони не потрапляють
 * (§14 п. 10). Стани, причини й тексти помилок визначає сервер.
 */
export default function ScheduleUpload({ files, revision, inpReady, onChanged }: Props) {
  const schedules = files.filter((f) => f.sourceType === "SCHEDULE");
  const [showAll, setShowAll] = useState(false);
  const [limitMessage, setLimitMessage] = useState<string | null>(null);
  // Вибір, зроблений під час триваючої обробки, відкидається: кажемо про це, а не мовчимо.
  const [ignored, setIgnored] = useState(false);
  const [names, setNames] = useState<Record<string, string>>({});
  const [results, setResults] = useState<UploadResultLine[]>([]);

  const upload = useMutation({
    mutationFn: (chosen: File[]) => api.uploadSchedules(chosen, revision),
    onMutate: () => setResults([]),
    onSuccess: ({ response, clientFileIds }, chosen) => {
      const chosenNames = chosen.map((f) => f.name);
      const items = response.data.items;
      const known = { ...names, ...namesByFileId(clientFileIds, chosenNames, items) };
      setNames(known);
      setResults(uploadResultLines(clientFileIds, chosenNames, items, schedules, known));
    },
    onSettled: onChanged,
  });

  // Одночасно — один запит, що змінює вхід (будь-яка мутація сесії, не лише завантаження): інакше другий отримає 412
  // (повторне рев'ю PR #152, дрібні 3–4). Вибір файлів блокується, запит не піде зі старою ревізією.
  const busy = useBusy();
  useEffect(() => {
    if (!busy) setIgnored(false);
  }, [busy]);

  // Довгий перелік згортається до перших файлів, щоб блок лишався компактним. Сховані файли з помилкою не губляться:
  // про них каже постійна сповістка над кнопкою розгортання.
  const collapsible = schedules.length > COLLAPSE_AFTER;
  const collapsed = collapsible && !showAll;
  const visible = collapsed ? schedules.slice(0, COLLAPSED_SHOWN) : schedules;
  const hiddenCount = schedules.length - visible.length;
  const hiddenFiles = schedules.slice(visible.length);
  const hiddenFailedCount = hiddenFiles.filter((f) => f.status === "FAILED").length;
  const hiddenWarnedCount = hiddenFiles.filter((f) => f.status !== "FAILED" && f.warnings.length > 0).length;
  const nameUnknown = schedules.some((f) => !names[f.id]);
  // Рядок про створений файл дублює його картку; окремо лишаються повтори й невідомі результати (§6.5).
  const attention = linesNeedingAttention(results);

  // Після успішної заміни підказки останнього результату («замініть його…») вже неактуальні.
  const onReplaced = (fileId: string, name: string) => {
    setNames((prev) => ({ ...prev, [fileId]: name }));
    setResults([]);
  };

  return (
    <Card className="flex flex-col space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-h3">2. Розклади факультетів</h2>
        {schedules.length > 0 && (
          <Chip tone="neu">
            {schedules.length} {filesWord(schedules.length)}
          </Chip>
        )}
      </div>
      <p id="schedule-upload-hint" className="text-small text-muted">
        XLSX або DOCX (до {MAX_FILES_PER_REQUEST} за раз)
      </p>

      {/* Початковий стан: кнопка притиснута донизу картки й вирівнюється з кнопкою ІНП. */}
      <div className={schedules.length === 0 ? "!mt-auto pt-3.5" : undefined}>
        <label
          aria-disabled={busy || undefined}
          className={`${buttonClass({ variant: "tonal", block: true })} h-11 ${
            busy ? "pointer-events-none aria-disabled:text-muted" : "cursor-pointer"
          } focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}
        >
          {upload.isPending ? <Icon name="spinner" /> : <Icon name="upload" size={18} />}
          {upload.isPending ? "Обробляємо…" : schedules.length > 0 ? "Додати розклади" : "Завантажити розклади"}
          <input
            type="file"
            multiple
            accept={ACCEPT}
            aria-describedby="schedule-upload-hint schedule-upload-limit"
            className="sr-only"
            onChange={(e) => {
              const chosen = Array.from(e.target.files ?? []);
              // Поле скидається без перемонтування й без `disabled`: фокус лишається на кнопці (WCAG 2.4.3),
              // а ті самі файли можна вибрати знову. Ім'я поля — видимий текст кнопки (WCAG 2.5.3).
              e.target.value = "";
              if (chosen.length === 0) return;
              if (busy) {
                setIgnored(true);
                return;
              }
              // Вибір одразу запускає завантаження; завелику кількість файлів перевіряємо тут, до відправки.
              const message = tooManyFilesMessage(chosen.length);
              setLimitMessage(message);
              if (!message) upload.mutate(chosen);
            }}
          />
        </label>
      </div>
      <div role="status" id="schedule-upload-limit" className="empty:!mt-0 has-[>.sr-only:only-child]:!mt-0">
        {limitMessage && <Alert tone="warn">{limitMessage}</Alert>}
        {ignored && busy ? (
          <p className="text-small text-muted">
            Зачекайте, поки завершиться обробка: вибрані файли не додано, виберіть їх ще раз.
          </p>
        ) : (
          // Лише для допоміжних технологій: видимий рядок змінював би висоту картки (і сусідньої) на час обробки.
          // Візуально стан видно з неактивної кнопки.
          busy && <p className="sr-only">Зачекайте, поки завершиться інша дія з даними.</p>
        )}
      </div>
      <div role="status" className="empty:!mt-0">
        {attention.length > 0 && (
          <Alert tone="info" title="Результат завантаження">
            <ul className="mt-1 space-y-1">
              {attention.map((r) => (
                <li key={r.key}>{r.text}</li>
              ))}
            </ul>
          </Alert>
        )}
      </div>

      {schedules.length > 0 && (
        <ul id="schedule-files-list" className="space-y-3">
          {visible.map((file) => (
            <ScheduleRow
              key={file.id}
              file={file}
              name={names[file.id]}
              revision={revision}
              inpReady={inpReady}
              busy={busy}
              onReplaced={onReplaced}
              onChanged={onChanged}
            />
          ))}
        </ul>
      )}
      {hiddenFailedCount + hiddenWarnedCount > 0 && (
        <Alert tone="warn">
          Серед схованих файлів:{" "}
          {[
            hiddenFailedCount > 0 && `не опрацьовано — ${hiddenFailedCount}`,
            hiddenWarnedCount > 0 && `з попередженнями — ${hiddenWarnedCount}`,
          ]
            .filter(Boolean)
            .join(", ")}
          . Розгорніть список, щоб переглянути причини.
        </Alert>
      )}
      {nameUnknown && <p className="text-small text-muted">{FILE_NAME_NOT_STORED_NOTE}</p>}
      {collapsible && (
        <button
          type="button"
          aria-expanded={showAll}
          aria-controls="schedule-files-list"
          onClick={() => setShowAll(!showAll)}
          className="inline-flex items-center gap-1 self-start rounded text-small font-semibold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {showAll ? "Згорнути список" : `Переглянути всі файли (ще ${hiddenCount})`}
          <Icon name={showAll ? "chevron-up" : "chevron-down"} size={18} />
        </button>
      )}

      <ErrorNote error={upload.error} />
    </Card>
  );
}

/** Колір тексту стану в рядку файлу: стан передається ще й іконкою та підписом, не лише кольором. */
const STATUS_TEXT: Record<string, string> = { ok: "text-ok-fg", warn: "text-warn-fg", err: "text-err-fg" };

interface RowProps {
  file: FileDTO;
  name: string | undefined;
  revision: number;
  inpReady: boolean;
  /** Триває інше завантаження чи заміна: ревізія ось-ось зміниться, тож заміна чекає (рев'ю PR #152). */
  busy: boolean;
  onReplaced: (fileId: string, name: string) => void;
  onChanged: () => void;
}

function ScheduleRow({ file, name, revision, inpReady, busy, onReplaced, onChanged }: RowProps) {
  const title = scheduleTitle(file.filename, name);
  const failed = file.status === "FAILED";
  // «Не опрацьовано» — червоне (помилка), «Опрацьовано з попередженнями» — жовте: кольори не повинні зливатися.
  const statusView = fileStatusView(file.status);
  const { name: shownName, slot } = scheduleRowLabels(file.filename, name);
  const statusText = STATUS_TEXT[statusView.tone] ?? "text-muted";
  return (
    <li className="space-y-2 rounded-ctl border border-line bg-soft px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Icon name={statusView.icon} size={18} className={statusText} />
        <div className="min-w-32 flex-1">
          <FileName name={shownName} className="text-xs font-semibold" />
          <p className={`text-xs ${statusText}`}>{slot ? `${slot} · ${statusView.label}` : statusView.label}</p>
        </div>
        {!failed && canReplace(file) && (
          <ReplaceButton
            file={file}
            title={title}
            revision={revision}
            busy={busy}
            onReplaced={onReplaced}
            onChanged={onChanged}
            processed
          />
        )}
      </div>

      {failed && (
        // Повідомлення й «Замінити» в одному рядку; стан очікування й помилка заміни переносяться під нього (basis-full).
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-ctl border border-err-bd bg-err-bg px-2.5 py-1.5 text-xs leading-4 text-err-fg">
          <span className="flex min-w-0 flex-1 items-start gap-2">
            <Icon name="x-circle" size={16} className="mt-0.5" />
            {file.error?.message ?? "Файл не вдалося опрацювати."}
          </span>
          <ReplaceButton
            file={file}
            title={title}
            revision={revision}
            busy={busy}
            onReplaced={onReplaced}
            onChanged={onChanged}
          />
          <p className="basis-full">
            {inpReady ? (
              <>
                Або додайте групи й заняття вручну на кроці{" "}
                <Link to="/check" className="font-semibold underline">
                  перевірки даних
                </Link>
                .
              </>
            ) : (
              "Або додайте групи й заняття вручну на кроці перевірки даних, коли ІНП буде опрацьовано."
            )}
          </p>
        </div>
      )}

      {file.warnings.length > 0 && (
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
    </li>
  );
}

interface ReplaceProps {
  file: FileDTO;
  title: string;
  revision: number;
  busy: boolean;
  onReplaced: (fileId: string, name: string) => void;
  onChanged: () => void;
  /** Опрацьований файл: підпис «Завантажити новий файл» і нейтральний колір (для FAILED — «Замінити файл», червоний). */
  processed?: boolean;
}

/**
 * Заміна розкладу (PUT /files/{id}); сервер не перевіряє, що це «той самий» розклад (§6.5). Для опрацьованого файлу,
 * від якого залежать правки, сервер вимагає підтвердження втрати (8.4): діалог показує наслідки, повтор — лише за явною дією.
 */
export function ReplaceButton({ file, title, revision, busy, onReplaced, onChanged, processed = false }: ReplaceProps) {
  const replace = useReplaceFile({
    file,
    revision,
    onChanged,
    onReplaced: (chosen) => onReplaced(file.id, chosen.name),
  });
  const waiting = busy && !replace.isPending;
  const waitingId = `replace-wait-${file.id}`;

  return (
    <>
      <label
        aria-disabled={busy || undefined}
        className={`inline-flex min-h-6 shrink-0 items-center rounded text-xs font-semibold underline ${
          replace.isPending || busy ? "text-muted" : processed ? "text-accent" : "text-err-fg"
        } ${
          replace.isPending || busy ? "pointer-events-none" : "cursor-pointer"
        } focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}
      >
        {replace.isPending ? "Обробляємо…" : "Замінити"}
        <input
          type="file"
          accept={ACCEPT}
          aria-label={`Замінити файл: ${title}`}
          className="sr-only"
          aria-describedby={waiting ? waitingId : undefined}
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            // Без `disabled`: фокус лишається на полі (WCAG 2.4.3); вибір під час іншої мутації відкидається.
            e.target.value = "";
            if (chosen && !busy) replace.start(chosen);
          }}
        />
      </label>
      {waiting && (
        <p id={waitingId} className="basis-full text-small">
          Зачекайте, поки завершиться інше завантаження чи заміна.
        </p>
      )}
      <div className="basis-full empty:hidden">
        <ErrorNote error={replace.pending ? null : replace.error} />
      </div>
      <ReplaceConfirmDialog
        impact={replace.pending?.impact ?? null}
        sourceType="SCHEDULE"
        busy={busy}
        error={replace.error}
        onConfirm={replace.confirm}
        onCancel={replace.cancel}
      />
    </>
  );
}
