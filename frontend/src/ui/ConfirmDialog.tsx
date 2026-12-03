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
  /** Небезпечна дія (видалення, відхилення змін): діалог оголошується як alertdialog з описом наслідків. */
  alert?: boolean;
  children: ReactNode;
}

/**
 * Діалог підтвердження на нативному <dialog>: showModal дає фокус-пастку й Esc без залежностей.
 * «Скасувати» стоїть першою, тож початковий фокус потрапляє на безпечну дію. Якщо діалог зникає з DOM, поки він
 * відкритий, фокус повертається на елемент, що був у фокусі до його відкриття.
 */
export default function ConfirmDialog({
  open,
  title,
  confirmLabel,
  cancelLabel = "Скасувати",
  onConfirm,
  onCancel,
  confirmBusy,
  cancelBusy,
  alert = false,
  children,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const bodyId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      opener.current = document.activeElement as HTMLElement | null;
      dialog.showModal();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Розмонтування відкритого діалогу не повертає фокус само: робимо це вручну, якщо відкривач ще існує.
  useEffect(() => {
    const dialog = ref.current;
    return () => {
      if (dialog?.open) {
        dialog.close();
        if (opener.current?.isConnected) opener.current.focus();
      }
    };
  }, []);

  return (
    <dialog
      ref={ref}
      role={alert ? "alertdialog" : undefined}
      aria-labelledby={titleId}
      aria-describedby={alert ? bodyId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onCancel();
      }}
      // Відступ — на внутрішньому блоці: клік у padding самого <dialog> інакше вважався б кліком по фону й закривав діалог.
      className="m-auto w-[480px] max-w-[calc(100%-32px)] rounded-card border border-line-strong bg-card p-0 text-ink backdrop:bg-page/80"
    >
      <div className="flex flex-col gap-4 p-6">
        <h2 id={titleId} className="text-h2">
          {title}
        </h2>
        <div id={bodyId} className="text-body text-muted">
          {children}
        </div>
        <div className="flex justify-end gap-3">
          <Button variant="secondary" busy={cancelBusy} onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button busy={confirmBusy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
