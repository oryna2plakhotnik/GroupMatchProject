import type { ReactNode } from "react";
import type { BarView } from "../../lib/bottomBar";
import Icon from "../../ui/Icon";

interface Props {
  view: BarView;
  /** Відкрити діалог неопрацьованих файлів. */
  onOpenFiles: () => void;
  /** Ліва дія («Додати дані»): посилання з захистом незбережених змін. */
  leading: ReactNode;
  /** Основні дії: підтвердження переліку й запуск аналізу. */
  actions: ReactNode;
}

/** Нижня панель основних дій перевірки даних. Закріплена знизу, не перекриває вміст. */
export default function CheckBottomBar({ view, onOpenFiles, leading, actions }: Props) {
  return (
    <section
      aria-label="Основні дії"
      className="sticky bottom-0 z-10 -mx-4 border-t border-line bg-card px-4 py-3 md:-mx-6 md:px-6"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {leading}
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-small">
          {view.filesLabel && (
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={onOpenFiles}
              className="inline-flex items-center gap-1.5 rounded-full bg-warn-bg px-3 py-1 text-xs font-medium text-warn-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <Icon name="alert" size={14} />
              {view.filesLabel}
            </button>
          )}
          <span className="font-mono text-muted">{view.completeness}</span>
          {view.hint && (
            <span aria-live="polite" className="text-muted">
              {view.hint}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">{actions}</div>
      </div>
    </section>
  );
}
