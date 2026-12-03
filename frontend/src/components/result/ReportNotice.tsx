import type { SaveNote } from "../../report/reportFlow";
import Icon, { type IconName } from "../../ui/Icon";

interface Props {
  note: SaveNote;
  onDismiss: () => void;
}

const TONES: Record<SaveNote["tone"], { box: string; icon: IconName }> = {
  ok: { box: "border-ok-bd bg-ok-bg text-ok-fg", icon: "check-circle" },
  warn: { box: "border-warn-bd bg-warn-bg text-warn-fg", icon: "alert" },
  err: { box: "border-err-bd bg-err-bg text-err-fg", icon: "x-circle" },
};

/**
 * Повідомлення про завантаження звіту: компактний банер в один рядок із кнопкою закриття (макет Stitch). Лежить поверх
 * відступу між блоками «Кроки» й «Оцінка сумісності груп» (`absolute` від низу блока кроків, його обгортка — `relative`),
 * тож поява не зсуває решту сторінки. Проміжок `space-y-6` — 24 px; банер заввишки 30 px центровано в ньому (зсув -3px),
 * тож він на 3 px заходить на край кожного з двох блоків. Успіх анонсується ввічливо (`role="status"`), помилка — `role="alert"`.
 */
export default function ReportNotice({ note, onDismiss }: Props) {
  const t = TONES[note.tone];
  return (
    <div className="absolute inset-x-0 top-full z-20 mt-[-3px]">
      <div
        role={note.tone === "ok" ? "status" : note.tone === "err" ? "alert" : undefined}
        className={`flex items-center gap-2 rounded-ctl border px-3 py-1 text-[13px] leading-5 ${t.box}`}
      >
        <Icon name={t.icon} size={16} />
        <span className="min-w-0 flex-1">
          {note.title && <span className="font-semibold">{note.title} </span>}
          <span>{note.text}</span>
        </span>
        <button
          type="button"
          aria-label="Закрити повідомлення"
          onClick={onDismiss}
          className="-mr-1 grid h-6 w-6 shrink-0 place-items-center rounded text-[16px] leading-none hover:bg-black/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
    </div>
  );
}
