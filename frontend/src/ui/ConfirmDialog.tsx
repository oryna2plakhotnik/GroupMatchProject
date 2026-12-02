import { useEffect, useId, useRef, type ReactNode } from "react";
import Button from "./Button";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** Дію тимчасово заблоковано (триває мутація): кнопка підтвердження `aria-disabled`, фокус не губиться. */
  confirmBusy?: boolean;
  /** Те саме для «Скасувати», коли закриття діалогу під час запиту заборонено (не мовчки ігнорується). */
  cancelBusy?: boolean;
  /** Небезпечна дія: діалог оголошується як alertdialog. */
  alert?: boolean;
  children: ReactNode;
}

/** Діалог підтвердження на нативному <dialog>: showModal дає фокус-пастку й Esc без залежностей. */
export default function ConfirmDialog({
  open,
  title,
  confirmLabel,
  cancelLabel = "Скасувати",
  onConfirm,
  onCancel,
  confirmBusy,
  cancelBusy,
  children,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onCancel();
      }}
      // Відступ — на внутрішньому блоці: клік у padding самого <dialog> інакше вважався б кліком по фону й закривав діалог.
      className="m-auto w-[480px] max-w-[calc(100%-32px)] rounded-card border border-line bg-card p-0 text-ink backdrop:bg-black/60"
    >
      <div className="flex flex-col gap-4 p-6">
        <h2 id={titleId} className="text-h2">
          {title}
        </h2>
        <div className="text-body text-muted">{children}</div>
        <div className="flex justify-end gap-3">
          <Button variant="secondary" busy={cancelBusy} onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button busy={confirmBusy} onClick={onConfirm}>{confirmLabel}</Button>
        </div>
      </div>
    </dialog>
  );
}
