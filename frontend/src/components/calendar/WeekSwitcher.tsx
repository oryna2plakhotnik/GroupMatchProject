interface Props {
  week: number;
  weekCount: number;
  onChange: (week: number) => void;
}

const BTN =
  "grid h-8 w-8 place-items-center rounded-ctl border border-line-strong bg-soft text-ink " +
  "enabled:hover:border-accent disabled:cursor-not-allowed disabled:border-line disabled:bg-card disabled:text-muted " +
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/** Перемикач навчального тижня «Тиждень N з M»; лише локальний стан, без запитів. */
export default function WeekSwitcher({ week, weekCount, onChange }: Props) {
  return (
    <div className="inline-flex items-center gap-2 text-[14px]">
      <button type="button" className={BTN} aria-label="Попередній тиждень" disabled={week <= 1} onClick={() => onChange(week - 1)}>
        ‹
      </button>
      <span className="font-mono" aria-live="polite">
        Тиждень {week} з {weekCount}
      </span>
      <button
        type="button"
        className={BTN}
        aria-label="Наступний тиждень"
        disabled={week >= weekCount}
        onClick={() => onChange(week + 1)}
      >
        ›
      </button>
    </div>
  );
}
