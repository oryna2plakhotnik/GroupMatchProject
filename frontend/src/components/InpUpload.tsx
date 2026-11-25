import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { api, type FileDTO } from "../api";
import { fileStatusView } from "../lib/status";
import Alert from "../ui/Alert";
import Button, { buttonClass } from "../ui/Button";
import Card from "../ui/Card";
import Icon from "../ui/Icon";
import StatusChip from "../ui/StatusChip";
import ErrorNote from "./ErrorNote";

interface Props {
  file: FileDTO | undefined;
  revision: number;
  onChanged: () => void;
}

/** Додавання ІНП і заміна файлу, який не вдалося опрацювати (US-04, US-05.1). */
export default function InpUpload({ file, revision, onChanged }: Props) {
  const [selected, setSelected] = useState<File | null>(null);
  const [shownName, setShownName] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async (chosen: File): Promise<void> => {
      if (file) await api.replaceFile(file.id, chosen, file.generation, revision);
      else await api.uploadInp(chosen, revision);
    },
    onSuccess: (_, chosen) => {
      setShownName(chosen.name);
      setSelected(null);
      onChanged();
    },
    onError: onChanged,
  });

  const canUpload = !file || file.status === "FAILED";

  return (
    <Card className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-h3">1. Ваш ІНП (PDF)</h2>
        {file && <StatusChip view={fileStatusView(file.status)} />}
      </div>
      <p className="text-small text-muted">Файл індивідуального навчального плану із САЗ.</p>

      {file && (
        <div className="flex items-center gap-3 rounded-ctl border border-line bg-soft px-3.5 py-3">
          <Icon name="file" size={20} className="text-accent" />
          <span className="min-w-0 break-words font-mono text-small">{shownName ?? file.filename}</span>
        </div>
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

      {canUpload && (
        <form
          className="flex flex-wrap items-center gap-4 rounded-card border border-dashed border-line-strong bg-soft p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (selected) mutation.mutate(selected);
          }}
        >
          <Icon name="upload" size={20} className="text-accent" />
          <div className="min-w-0 flex-1 basis-60">
            <p className="break-words text-small font-semibold">
              {selected ? selected.name : file ? "Замініть файл" : "Оберіть PDF з експорту САЗ"}
            </p>
            <p className="text-small text-muted">
              Лише текстовий PDF з експорту САЗ. Скани й фото не підтримуються. Розклади додаються нижче.
            </p>
          </div>
          <label
            className={`${buttonClass({ variant: "secondary" })} cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}
          >
            Обрати файл
            <input
              type="file"
              accept="application/pdf,.pdf"
              aria-label="Файл ІНП (PDF)"
              className="sr-only"
              onChange={(e) => setSelected(e.target.files?.[0] ?? null)}
            />
          </label>
          <Button type="submit" disabled={!selected} loading={mutation.isPending}>
            {mutation.isPending ? "Обробляємо…" : file ? "Замінити файл" : "Додати ІНП"}
          </Button>
        </form>
      )}
      <ErrorNote error={mutation.error} />
    </Card>
  );
}
