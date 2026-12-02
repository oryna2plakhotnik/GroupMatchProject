import { useEffect, useId, useRef, type ReactNode } from "react";

interface Props {
  open: boolean;
  title: string;
  subtitle?: string;
  /** Спроба закрити (Esc, ×, клік по фону): вікно саме не закривається, рішення — за власником (див. GuardedModal). */
  onRequestClose: () => void;
  /** Триває збереження: «×» недоступна (aria-disabled), але лишається в фокусі. */
  closeBusy?: boolean;
  /** Куди повернути фокус, якщо елемент, що відкрив вікно, зник (наприклад, після видалення). */
  restoreFocusTo?: () => void;
  children: ReactNode;
}

const FOCUSABLE =
  'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Модальне вікно форми на нативному <dialog> (showModal: фокус-пастка, неактивний фон). Вміст монтується лише
 * відкритим. Початковий фокус — на першому полі форми, а не на «×». Після закриття нативний `close()` повертає
 * фокус на елемент, що відкрив вікно; якщо його вже немає, викликається `restoreFocusTo`. Esc і клік по фону лише
 * просять закрити (`onRequestClose`), щоб власник міг захистити незбережені дані.
 */
export default function Modal({ open, title, subtitle, onRequestClose, closeBusy, restoreFocusTo, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      (body.current?.querySelector<HTMLElement>(FOCUSABLE) ?? heading.current)?.focus();
    }
    if (!open && dialog.open) {
      dialog.close();
      if (restoreFocusTo) {
        requestAnimationFrame(() => {
          const active = document.activeElement;
          if (!active || active === document.body) restoreFocusTo();
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- реагуємо лише на відкриття й закриття
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onRequestClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onRequestClose();
      }}
      // Відступи — на внутрішніх блоках: клік у padding самого <dialog> інакше вважався б кліком по фону.
      className="m-auto w-[640px] max-w-[calc(100%-32px)] rounded-card border border-line-strong bg-card p-0 text-ink backdrop:bg-black/60"
    >
      <div className="flex max-h-[calc(100vh-32px)] flex-col">
        <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
          <div className="min-w-0">
            <h2 id={titleId} ref={heading} tabIndex={-1} className="text-h2 outline-none">
              {title}
            </h2>
            {subtitle && <p className="text-small text-muted">{subtitle}</p>}
          </div>
          <button
            type="button"
            aria-label="Закрити"
            aria-disabled={closeBusy || undefined}
            onClick={() => !closeBusy && onRequestClose()}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-ctl text-muted hover:bg-soft hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent aria-disabled:cursor-not-allowed"
          >
            <span aria-hidden="true" className="text-[20px] leading-none">
              ×
            </span>
          </button>
        </div>
        <div ref={body} className="overflow-y-auto px-6 py-5">
          {open && children}
        </div>
      </div>
    </dialog>
  );
}
