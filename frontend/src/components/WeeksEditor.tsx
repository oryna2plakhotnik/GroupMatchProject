import { useState } from "react";
import { createPortal } from "react-dom";
import type { PeriodDTO } from "../api";
import Icon from "../ui/Icon";
import GuardedModal from "./GuardedModal";
import SessionWeekCount from "./SessionWeekCount";

interface ContentProps {
  period: PeriodDTO;
  revision: number;
  onChanged: () => void | Promise<unknown>;
}

/**
 * Олівець біля плашки семестру: відкриває діалог зміни кількості навчальних тижнів (`PATCH /session`). Змінюється
 * лише `weekCount`: семестр контракт не дозволяє. Незбережене значення захищає GuardedModal.
 */
export function WeeksEditorContent({ period, revision, onChanged }: ContentProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        id="weeks-editor-open"
        aria-label="Змінити кількість тижнів"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="-mr-1 grid h-5 w-5 place-items-center rounded text-muted hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      >
        <Icon name="pencil" size={13} />
      </button>
      <GuardedModal
        open={open}
        title="Кількість навчальних тижнів"
        subtitle="Семестр змінити не можна"
        onClose={() => setOpen(false)}
      >
        <SessionWeekCount
          key={period.weekCount}
          period={period}
          revision={revision}
          onChanged={onChanged}
          onDone={() => setOpen(false)}
        />
      </GuardedModal>
    </>
  );
}

/** Виносить редактор у шапку через slot; без slot (інші сторінки, до монтування шапки) нічого не показує. */
export default function WeeksEditor({ slot, ...props }: ContentProps & { slot: HTMLElement | null }) {
  return slot ? createPortal(<WeeksEditorContent {...props} />, slot) : null;
}
