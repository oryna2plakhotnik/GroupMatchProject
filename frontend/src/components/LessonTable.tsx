import { Fragment, type ReactNode } from "react";
import type { FileDTO, LessonDTO } from "../api";
import { DAY_SHORT_LABELS, LESSON_TYPE_LABELS } from "../lib/labels";
import { lessonSources, unplacedReasonLabels } from "../lib/mapping";
import { lessonActions } from "../lib/menuActions";
import { MANUAL_VIEW, manuallyEditedView } from "../lib/status";
import { formatWeeks } from "../lib/weeks";
import Button from "../ui/Button";
import Chip from "../ui/Chip";
import Icon from "../ui/Icon";
import Menu from "../ui/Menu";
import StatusChip from "../ui/StatusChip";

export interface LessonTableRow {
  lesson: LessonDTO;
  /** Ключ рядка й форми редагування: заняття, спільне для кількох груп, показано під кожною з них. */
  editKey: string;
  /** Унікальний `id` кнопки «Змінити» (повернення фокуса після закриття форми). */
  buttonId: string;
}

interface Props {
  rows: LessonTableRow[];
  files: FileDTO[];
  /** Назва таблиці для допоміжних технологій. */
  caption: string;
  /** Заголовки колонок видно лише в таблиці спільних лекцій; в інших вони для читачів екрана. */
  visibleHeader?: boolean;
  /** Файл-джерело біля заняття потрібен, лише коли в дисципліни кілька джерел: інакше він названий у шапці. */
  showSources: boolean;
  busy: boolean;
  labelOf: (lesson: LessonDTO) => string;
  editingKey: string | null;
  onEdit: (row: LessonTableRow) => void;
  onDelete: (lesson: LessonDTO) => void;
  renderEditor: (row: LessonTableRow) => ReactNode;
}

const COLUMNS = ["Тип", "День і час", "Аудиторія", "Тижні", "Викладач"] as const;
const SPAN = COLUMNS.length + 1;

/** Невідоме не заповнюється припущеннями: порожня аудиторія чи викладач — просто «—» (поля необов'язкові). */
function Empty() {
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">не вказано</span>
    </>
  );
}

/**
 * Заняття таблицею: тип, день і час, аудиторія, тижні, викладач, дії. Заняття без підтверджених координат
 * (`UNPLACED`) виділено й підписано причиною; невідомі день, час і тижні лишаються невідомими.
 */
export default function LessonTable({
  rows,
  files,
  caption,
  visibleHeader = false,
  showSources,
  busy,
  labelOf,
  editingKey,
  onEdit,
  onDelete,
  renderEditor,
}: Props) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] border-collapse text-left text-[14px] leading-5">
        <caption className="sr-only">{caption}</caption>
        <thead className={visibleHeader ? "text-small text-muted" : "sr-only"}>
          <tr>
            {COLUMNS.map((column) => (
              <th key={column} scope="col" className="py-1.5 pr-4 font-medium">
                {column}
              </th>
            ))}
            <th scope="col" className="py-1.5 font-medium">
              <span className="sr-only">Дії</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const { lesson } = row;
            const edited = manuallyEditedView(lesson.provenance.manuallyEditedFields);
            const unplaced = lesson.calendarPlacement.status === "UNPLACED";
            const sources = showSources ? lessonSources(lesson.provenance, files) : [];
            const label = labelOf(lesson);
            return (
              <Fragment key={row.editKey}>
                <tr className="border-t border-line align-top">
                  <td className="py-2 pr-4">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-semibold">{LESSON_TYPE_LABELS[lesson.type ?? ""] ?? "Тип не визначено"}</span>
                      {lesson.provenance.addedManually && <StatusChip view={MANUAL_VIEW} />}
                      {edited && <StatusChip view={edited} />}
                      {unplaced && (
                        <Chip tone="warn" icon="alert">
                          Не розміщено
                        </Chip>
                      )}
                    </div>
                    {sources.length > 0 && (
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[13px] text-muted">
                        <Icon name="file" size={14} />
                        <span className="sr-only">Джерело: </span>
                        {sources.join(", ")}
                      </p>
                    )}
                  </td>
                  <td className="whitespace-nowrap py-2 pr-4 font-mono text-[13px]">
                    {`${lesson.day ? DAY_SHORT_LABELS[lesson.day] : "день не вказано"} ${lesson.startTime ?? "?"}–${lesson.endTime ?? "?"}`}
                  </td>
                  <td className="py-2 pr-4 font-mono text-[13px] text-muted">{lesson.room ?? <Empty />}</td>
                  <td className="py-2 pr-4 font-mono text-[13px] text-muted">{formatWeeks(lesson.weeks)}</td>
                  <td className="py-2 pr-4 text-[13px] text-muted">{lesson.teacher ?? <Empty />}</td>
                  <td className="whitespace-nowrap py-2 text-right">
                    <span className="inline-flex items-center gap-2">
                      {unplaced && (
                        // Заняття без повних даних потребує виправлення: головна дія видима, решта — в меню.
                        <Button
                          id={row.buttonId}
                          variant="tonal"
                          size="sm"
                          busy={busy}
                          onClick={() => onEdit(row)}
                          aria-label={`Змінити заняття: ${label}`}
                        >
                          Виправити
                        </Button>
                      )}
                      <Menu
                        // На тригер повертається фокус після закриття форми редагування (`edit-lesson-…`).
                        id={unplaced ? `${row.buttonId}-menu` : row.buttonId}
                        label={`Дії із заняттям: ${label}`}
                        busy={busy}
                        items={lessonActions(label).map((action) => ({
                          ...action,
                          onSelect: action.id === "edit" ? () => onEdit(row) : () => onDelete(lesson),
                        }))}
                      />
                    </span>
                  </td>
                </tr>
                {unplaced && (
                  <tr>
                    <td colSpan={SPAN} className="pb-2 text-[13px] text-warn-fg">
                      у календарі не показується: {unplacedReasonLabels(lesson.calendarPlacement.reasons).join("; ")}
                    </td>
                  </tr>
                )}
                {editingKey === row.editKey && (
                  <tr>
                    <td colSpan={SPAN} className="py-2">
                      {renderEditor(row)}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
