import type { CloseDecision } from "../lib/closeDecision";
import ConfirmDialog from "../ui/ConfirmDialog";

interface Props {
  decision: Extract<CloseDecision, { kind: "confirm" }> | null;
  /** Підписи форм із незбереженими змінами. */
  labels: string[];
  onStay: () => void;
  onDiscard: () => void;
}

/**
 * Діалог незбережених змін. Безпечна дія «Залишитися» перша й отримує початковий фокус. Діалог не обіцяє відкату
 * того, що вже збережено на сервері: це видно з пояснення про створену групу.
 */
export default function UnsavedChangesDialog({ decision, labels, onStay, onDiscard }: Props) {
  if (!decision) return null;
  return (
    <ConfirmDialog
      open
      alert
      title={decision.title}
      confirmLabel="Відхилити зміни"
      cancelLabel="Залишитися"
      onConfirm={onDiscard}
      onCancel={onStay}
    >
      <p>{decision.message}</p>
      {labels.length > 0 && (
        <ul className="mt-2 list-disc pl-[18px]">
          {labels.map((label) => (
            <li key={label}>{label}</li>
          ))}
        </ul>
      )}
      {decision.createdGroupNotice && <p className="mt-2">{decision.createdGroupNotice}</p>}
    </ConfirmDialog>
  );
}
