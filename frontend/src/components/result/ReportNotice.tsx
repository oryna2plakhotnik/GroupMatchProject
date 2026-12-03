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
 * відступу між шапкою й контентом (`absolute`, батьківський блок сторінки — `relative`), тож його поява не зсуває решту
 * сторінки. Проміжок у `Layout` — 24 px (мобільний) і 32 px (md+); банер заввишки 26 px центровано в ньому (3 px зверху й
 * знизу на desktop). Успіх анонсується ввічливо (`role="status"`), помилка — `role="alert"`.
 */
export default function ReportNotice({ note, onDismiss }: Props) {
  const t = TONES[note.tone];
  return (
    <div className="absolute inset-x-0 bottom-full z-20 mb-[-1px] md:mb-[3px]">
      <div
        role={note.tone === "ok" ? "status" : note.tone === "err" ? "alert" : undefined}
        className={`flex items-center gap-2 rounded-ctl border px-3 py-0.5 text-[13px] leading-5 ${t.box}`}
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
          className="-mr-1 grid h-5 w-5 shrink-0 place-items-center rounded text-[15px] leading-none hover:bg-black/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
    </div>
  );
}
