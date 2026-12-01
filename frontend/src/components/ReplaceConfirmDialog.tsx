import type { ReplacementImpactDTO } from "../api";
import { effectsNote, impactLines } from "../lib/replacementImpact";
import ConfirmDialog from "../ui/ConfirmDialog";
import ErrorNote from "./ErrorNote";

interface Props {
  /** `null` — діалог закрито. */
  impact: ReplacementImpactDTO | null;
  sourceType: "INP" | "SCHEDULE";
  /** Триває мутація: підтвердження `aria-disabled` (фокус не губиться). */
  busy: boolean;
  /** Помилка повторного запиту (412, конфлікт покоління тощо). */
  error?: unknown;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Попередження перед заміною опрацьованого файлу (US-05.2, 8.4): правки до записів цього файлу буде втрачено.
 * Нічого не відбувається без явного підтвердження; «Скасувати» лишає поточні дані.
 */
export default function ReplaceConfirmDialog({ impact, sourceType, busy, error, onConfirm, onCancel }: Props) {
  const lines = impact ? impactLines(impact) : [];
  return (
    <ConfirmDialog
      open={impact !== null}
      title="Замінити файл?"
      confirmLabel="Замінити й втратити правки"
      confirmBusy={busy}
      onCancel={onCancel}
      onConfirm={() => {
        if (!busy) onConfirm();
      }}
    >
      {impact && (
        <>
          <p>Правки, які залежать від цього файлу, буде втрачено:</p>
          {lines.length > 0 && (
            <ul className="mt-2 list-disc pl-[18px]">
              {lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
          <p className="mt-2">{effectsNote(sourceType)}</p>
          <p className="mt-2">Правки до інших файлів збережуться. Скасування залишає поточні дані без змін.</p>
          <ErrorNote error={error} />
        </>
      )}
    </ConfirmDialog>
  );
}
