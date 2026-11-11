import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { api, type FileDTO } from "../api";
import { FILE_STATUS_LABELS } from "../lib/labels";
import ErrorNote from "./ErrorNote";

interface Props {
  file: FileDTO | undefined;
  revision: number;
  onChanged: () => void;
}

const STATUS_STYLES: Record<string, string> = {
  PROCESSED: "bg-green-100 text-green-800",
  PROCESSED_WITH_WARNINGS: "bg-amber-100 text-amber-900",
  FAILED: "bg-red-100 text-red-800",
  PROCESSING: "bg-slate-100 text-slate-700",
};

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
    <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold">Індивідуальний навчальний план</h2>

      {file && (
        <div className="mt-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{shownName ?? file.filename}</span>
            <span className={`rounded px-2 py-0.5 text-xs ${STATUS_STYLES[file.status]}`}>
              {FILE_STATUS_LABELS[file.status]}
            </span>
          </div>
          {file.error && (
            <p className="mt-2 text-red-800">
              Причина: {file.error.message} Замініть файл текстовим PDF ІНП з САЗ.
            </p>
          )}
          {file.warnings.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-amber-900">
              {file.warnings.map((w, i) => (
                <li key={i}>
                  {w.message}
                  {w.location ? ` (${w.location})` : ""}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {canUpload && (
        <form
          className="mt-3 flex flex-wrap items-center gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (selected) mutation.mutate(selected);
          }}
        >
          <input
            type="file"
            accept="application/pdf,.pdf"
            aria-label="Файл ІНП (PDF)"
            onChange={(e) => setSelected(e.target.files?.[0] ?? null)}
            className="text-sm"
          />
          <button
            type="submit"
            disabled={!selected || mutation.isPending}
            className="rounded bg-indigo-600 px-3 py-1.5 text-sm text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {mutation.isPending ? "Обробляємо…" : file ? "Замінити файл" : "Додати ІНП"}
          </button>
          <p className="w-full text-xs text-slate-500">
            Текстовий PDF з експорту САЗ. Скани й фото не підтримуються. Розклади (XLSX, DOCX) — у наступній версії.
          </p>
        </form>
      )}
      <ErrorNote error={mutation.error} />
    </section>
  );
}
