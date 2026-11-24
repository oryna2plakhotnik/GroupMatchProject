import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api, type FileDTO, type FileUploadItem } from "../api";
import {
  FILE_NAME_NOT_STORED_NOTE,
  matchUploadItems,
  namesByFileId,
  scheduleTitle,
  tooManyFilesMessage,
  uploadPositionLabel,
} from "../lib/scheduleFiles";
import { fileStatusView } from "../lib/status";
import Alert from "../ui/Alert";
import Button, { buttonClass } from "../ui/Button";
import Card from "../ui/Card";
import Icon from "../ui/Icon";
import StatusChip from "../ui/StatusChip";
import ErrorNote from "./ErrorNote";

const ACCEPT =
  ".xlsx,.docx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet," +
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Рядок результату: підписи зафіксовано в момент відповіді, щоб пізніші заміни їх не переписали. */
interface UploadResult {
  key: string;
  text: string;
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
  const [selected, setSelected] = useState<File[]>([]);
  const [pickerKey, setPickerKey] = useState(0);
  const [names, setNames] = useState<Record<string, string>>({});
  const [results, setResults] = useState<UploadResult[]>([]);

  const upload = useMutation({
    mutationFn: (chosen: File[]) => api.uploadSchedules(chosen, revision),
    onMutate: () => setResults([]),
    onSuccess: ({ response, clientFileIds }, chosen) => {
      const chosenNames = chosen.map((f) => f.name);
      const items = response.data.items;
      const known = { ...names, ...namesByFileId(clientFileIds, chosenNames, items) };
      setNames(known);
      setResults(
        matchUploadItems(clientFileIds, items).map(({ position, item }) => ({
          key: item.clientFileId,
          text: resultText(`${uploadPositionLabel(position)} (${chosenNames[position]})`, item, schedules, known),
        })),
      );
      setSelected([]);
    },
    onSettled: () => {
      setPickerKey((k) => k + 1);
      onChanged();
    },
  });

  const tooMany = tooManyFilesMessage(selected.length);
  const nameUnknown = schedules.some((f) => !names[f.id]);
  const rememberName = (fileId: string, name: string) => setNames((prev) => ({ ...prev, [fileId]: name }));

  return (
    <Card className="space-y-3.5">
      <h2 className="text-h3">Розклади (XLSX, DOCX)</h2>

      <div role="status">
        {results.length > 0 && (
          <Alert tone="info" title="Результат завантаження">
            <ul className="mt-1 space-y-1">
              {results.map((r) => (
                <li key={r.key}>{r.text}</li>
              ))}
            </ul>
          </Alert>
        )}
      </div>

      {schedules.length > 0 && (
        <ul className="space-y-3">
          {schedules.map((file) => (
            <ScheduleRow
              key={file.id}
              file={file}
              name={names[file.id]}
              revision={revision}
              inpReady={inpReady}
              onReplaced={rememberName}
              onChanged={onChanged}
            />
          ))}
        </ul>
      )}
      {nameUnknown && <p className="text-small text-muted">{FILE_NAME_NOT_STORED_NOTE}</p>}

      <form
        className="flex flex-wrap items-center gap-4 rounded-card border border-dashed border-line-strong bg-soft p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (selected.length > 0 && !tooMany) upload.mutate(selected);
        }}
      >
        <Icon name="upload" size={20} className="text-accent" />
        <div className="min-w-0 flex-1 basis-60">
          <p className="break-words text-small font-semibold">
            {selected.length > 0 ? selected.map((f) => f.name).join(", ") : "Оберіть файли розкладів"}
          </p>
          <p id="schedule-upload-hint" className="text-small text-muted">
            XLSX або DOCX погодженого шаблону розкладу. Можна вибрати кілька файлів, але не більше 10 за раз. DOCX
            поки не підтримується: такий файл буде відхилено з поясненням.
          </p>
        </div>
        <label
          className={`${buttonClass({ variant: "secondary" })} cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}
        >
          Обрати файли
          <input
            key={pickerKey}
            type="file"
            multiple
            accept={ACCEPT}
            aria-label="Обрати файли розкладів (XLSX, DOCX)"
            aria-describedby="schedule-upload-hint"
            className="sr-only"
            onChange={(e) => setSelected(Array.from(e.target.files ?? []))}
          />
        </label>
        <Button
          type="submit"
          disabled={selected.length === 0 || tooMany !== null}
          loading={upload.isPending}
          aria-describedby={tooMany ? "schedule-upload-limit" : undefined}
        >
          {upload.isPending ? "Обробляємо…" : "Додати розклади"}
        </Button>
      </form>
      <div role="status" id="schedule-upload-limit">
        {tooMany && <Alert tone="warn">{tooMany}</Alert>}
      </div>
      <ErrorNote error={upload.error} />
    </Card>
  );
}

/** Підпис одного результату; текст повтору бере сервер (`warning.message`). */
function resultText(label: string, item: FileUploadItem, schedules: FileDTO[], names: Record<string, string>): string {
  if (item.outcome === "CREATED") {
    const status = fileStatusView(item.file.status).label.toLowerCase();
    return `${label}: додано як «${item.file.filename}» — ${status}.`;
  }
  const existing = schedules.find((f) => f.id === item.existingFileId);
  if (!existing) return `${label}: ${item.warning.message}`;
  const title = scheduleTitle(existing.filename, names[existing.id]);
  const hint =
    existing.status === "FAILED"
      ? ` Його не вдалося опрацювати: замініть його кнопкою «Замінити файл» у рядку «${title}» нижче.`
      : "";
  return `${label}: ${item.warning.message} Це «${title}».${hint}`;
}

interface RowProps {
  file: FileDTO;
  name: string | undefined;
  revision: number;
  inpReady: boolean;
  onReplaced: (fileId: string, name: string) => void;
  onChanged: () => void;
}

function ScheduleRow({ file, name, revision, inpReady, onReplaced, onChanged }: RowProps) {
  const title = scheduleTitle(file.filename, name);
  return (
    <li className="space-y-2.5 rounded-card border border-line p-4">
      <div className="flex flex-wrap items-center gap-3">
        <Icon name="file" size={20} className="text-accent" />
        <span className="break-words font-semibold">{title}</span>
        <StatusChip view={fileStatusView(file.status)} />
      </div>

      {file.error && (
        <Alert tone="err" title="Причина">
          {file.error.message}
        </Alert>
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

      {file.status === "FAILED" && (
        <div className="flex flex-wrap items-start gap-4">
          <ReplaceButton file={file} title={title} revision={revision} onReplaced={onReplaced} onChanged={onChanged} />
          <span className="text-small text-muted">
            {inpReady ? (
              <>
                Або додайте групи й заняття вручну на кроці{" "}
                <Link to="/check" className="font-semibold text-accent underline">
                  перевірки даних
                </Link>
                .
              </>
            ) : (
              "Або додайте групи й заняття вручну на кроці перевірки даних, коли ІНП буде опрацьовано."
            )}
          </span>
        </div>
      )}
    </li>
  );
}

interface ReplaceProps {
  file: FileDTO;
  title: string;
  revision: number;
  onReplaced: (fileId: string, name: string) => void;
  onChanged: () => void;
}

/** Заміна FAILED-розкладу (PUT /files/{id}); сервер не перевіряє, що це «той самий» розклад (§6.5). */
function ReplaceButton({ file, title, revision, onReplaced, onChanged }: ReplaceProps) {
  const [pickerKey, setPickerKey] = useState(0);
  const replace = useMutation({
    mutationFn: (chosen: File) => api.replaceFile(file.id, chosen, file.generation, revision),
    onSuccess: (_, chosen) => onReplaced(file.id, chosen.name),
    // Поле скидається й після помилки, щоб той самий файл можна було вибрати знову (повтор після 412).
    onSettled: () => {
      setPickerKey((k) => k + 1);
      onChanged();
    },
  });

  return (
    <div className="space-y-2">
      <label
        className={`${buttonClass({ variant: "secondary", size: "sm" })} ${
          replace.isPending ? "pointer-events-none opacity-60" : "cursor-pointer"
        } focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}
      >
        {replace.isPending ? "Обробляємо…" : "Замінити файл"}
        <input
          key={pickerKey}
          type="file"
          accept={ACCEPT}
          aria-label={`Замінити файл: ${title}`}
          className="sr-only"
          disabled={replace.isPending}
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            if (chosen) replace.mutate(chosen);
          }}
        />
      </label>
      <ErrorNote error={replace.error} />
    </div>
  );
}
