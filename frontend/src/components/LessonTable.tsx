import { Fragment } from "react";
import type { FileDTO, LessonDTO } from "../api";
import { DAY_SHORT_LABELS, LESSON_TYPE_LABELS } from "../lib/labels";
import { lessonSources, unplacedReasonLabels } from "../lib/mapping";
import { hasIncompleteData } from "../lib/lessonCompleteness";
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
  onEdit: (row: LessonTableRow) => void;
  /** Усі рядки таблиці передаються, щоб після видалення повернути фокус на сусіда. */
  onDelete: (row: LessonTableRow, rows: LessonTableRow[]) => void;
}

const COLUMNS = ["Тип", "День і час", "Аудиторія", "Тижні", "Викладач"] as const;
const SPAN = COLUMNS.length + 1;

/**
 * Невідоме не заповнюється припущеннями: порожнє поле — просто «—», а читачам екрана лишається пояснення
 * (`label`; за замовчуванням «не вказано»).
 */
function Empty({ label = "не вказано" }: { label?: string }) {
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">{label}</span>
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
  onEdit,
  onDelete,
}: Props) {
  return (
    // Без внутрішньої прокрутки: вузькі колонки (тип, викладач, тижні) переносять текст, а не розширюють таблицю.
    <div>
      <table className="w-full border-collapse text-left text-[14px] leading-5">
        <caption className="sr-only">{caption}</caption>
        <thead className={visibleHeader ? "text-small text-muted" : "sr-only"}>
          <tr>
            {COLUMNS.map((column) => (
              <th key={column} scope="col" className="py-1.5 pr-3 font-medium">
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
            // «Виправити» лише коли заняттю бракує даних; дубль знімає рішення щодо групи, а не правка заняття.
            const incomplete = hasIncompleteData(lesson);
            const sources = showSources ? lessonSources(lesson.provenance, files) : [];
            const label = labelOf(lesson);
            return (
              <Fragment key={row.editKey}>
                <tr className="border-t border-line align-middle">
                  <td className="py-2 pr-3">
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
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-1 text-[13px] text-muted">
                        <Icon name="file" size={14} />
                        <span className="sr-only">Джерело: </span>
                        {/* Назва файлу в одному рядку: переноситься лише між файлами. */}
                        {sources.map((name, index) => (
                          <span key={name} className="whitespace-nowrap">
                            {name}
                            {index < sources.length - 1 ? "," : ""}
                          </span>
                        ))}
                      </p>
                    )}
                  </td>
                  <td className="whitespace-nowrap py-2 pr-3 font-mono text-[13px]">
                    {`${lesson.day ? DAY_SHORT_LABELS[lesson.day] : "день не вказано"} ${lesson.startTime ?? "?"}–${lesson.endTime ?? "?"}`}
                  </td>
                  <td className="whitespace-nowrap py-2 pr-3 font-mono text-[13px] text-muted">{lesson.room ?? <Empty />}</td>
                  <td className="py-2 pr-3 font-mono text-[13px] text-muted">
                    {lesson.weeks && lesson.weeks.length > 0 ? formatWeeks(lesson.weeks) : <Empty label="тижні не вказано" />}
                  </td>
                  <td className="py-2 pr-3 text-[13px] text-muted">{lesson.teacher ?? <Empty />}</td>
                  <td className="whitespace-nowrap py-2 text-right">
                    <span className="inline-flex items-center gap-2">
                      {incomplete && (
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
                        id={incomplete ? `${row.buttonId}-menu` : row.buttonId}
                        label={`Дії із заняттям: ${label}`}
                        busy={busy}
                        items={lessonActions(label).map((action) => ({
                          ...action,
                          onSelect: action.id === "edit" ? () => onEdit(row) : () => onDelete(row, rows),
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
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
