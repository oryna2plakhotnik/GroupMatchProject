import { Fragment, useRef, useState, type ReactNode } from "react";
import type {
  DisciplineDTO,
  FileDTO,
  GroupDTO,
  LessonDTO,
  MappingCandidateDTO,
  ScheduleCourseDTO,
  Semester,
  UnresolvedRecordDTO,
} from "../api";
import { canDeclareNoClasses } from "../lib/confirmUi";
import { useBusy } from "../lib/useBusy";
import {
  CONFIRM_LABELS,
  DAY_SHORT_LABELS,
  DISCIPLINE_TYPE_LABELS,
  EDIT_TOGGLE_OPEN,
  LESSON_TYPE_LABELS,
} from "../lib/labels";
import { emptyDisciplineNote, lessonSources, unplacedReasonLabels } from "../lib/mapping";
import {
  dataCompleteView,
  disciplineStatusView,
  groupStatusView,
  MANUAL_VIEW,
  manuallyEditedView,
} from "../lib/status";
import { formatWeeks } from "../lib/weeks";
import Alert from "../ui/Alert";
import Button from "../ui/Button";
import Card from "../ui/Card";
import Chip from "../ui/Chip";
import Icon from "../ui/Icon";
import StatusChip from "../ui/StatusChip";
import AttendanceButton from "./AttendanceButton";
import DeleteDialog, { type DeleteTarget } from "./DeleteDialog";
import DisciplineEditForm from "./DisciplineEditForm";
import { duplicateClusters, withClusterPeers } from "../lib/duplicates";
import DuplicateResolution from "./DuplicateResolution";
import GroupConfirmButton from "./GroupConfirmButton";
import GroupRenameForm from "./GroupRenameForm";
import LessonForm from "./LessonForm";
import MappingBlock from "./MappingBlock";

interface Props {
  discipline: DisciplineDTO;
  groups: GroupDTO[];
  lessons: LessonDTO[];
  /** Кандидати зіставлення цієї дисципліни (`InputDTO.mappingCandidates`). */
  candidates: MappingCandidateDTO[];
  /** Усі курси чинних розкладів сесії: за ними підписуються кандидати. */
  courses: ScheduleCourseDTO[];
  files: FileDTO[];
  /** Записи розкладу цієї дисципліни, які ще не можна включити до занять. */
  unresolved: UnresolvedRecordDTO[];
  /** Групи, які сервер позначив нерозв'язаним дублем (`UNRESOLVED_DUPLICATE` у `InputDTO.issues`). */
  duplicateGroupIds?: ReadonlySet<string>;
  revision: number;
  weekLimit: number;
  /** Семестр сесії: потрібен формі типу й семестру. Без нього форма не показується. */
  sessionSemester?: Semester;
  /** Початково згорнута: лишається заголовок зі станом, решту можна розгорнути (фільтр «Потребують дій» на /check). */
  collapsedByDefault?: boolean;
  onChanged: () => void | Promise<unknown>;
}

/**
 * Рядок заняття: тип, день і час, аудиторія, тижні, викладач, мітки та джерело — в один рядок, що переноситься
 * лише коли не вміщується (на вузькому екрані). Група — один блок на всю ширину, а не колонка: так заняття
 * не розпадається на кілька рядків.
 */
function LessonLine({
  lesson,
  files,
  label,
  buttonId,
  busy,
  onEdit,
  onDelete,
}: {
  lesson: LessonDTO;
  files: FileDTO[];
  /** Короткий опис заняття для доступних назв кнопок. */
  label: string;
  /** Унікальний `id` кнопки «Змінити»: заняття може бути показане під кількома групами. */
  buttonId: string;
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const edited = manuallyEditedView(lesson.provenance.manuallyEditedFields);
  const unplaced = lesson.calendarPlacement.status === "UNPLACED";
  const sources = lessonSources(lesson.provenance, files);
  const weeks = formatWeeks(lesson.weeks);
  return (
    <li className="py-1.5 text-[14px] leading-5">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1.5">
        <span className="font-semibold">{LESSON_TYPE_LABELS[lesson.type ?? ""] ?? "Тип не визначено"}</span>
        <span className="font-mono text-[13px]">
          {lesson.day ? DAY_SHORT_LABELS[lesson.day] : "день не вказано"} {lesson.startTime ?? "?"}–
          {lesson.endTime ?? "?"}
        </span>
        {lesson.room && <span className="text-[13px] text-muted">ауд. {lesson.room}</span>}
        <span className="text-[13px] text-muted">{lesson.weeks && lesson.weeks.length > 0 ? `тижні ${weeks}` : weeks}</span>
        {lesson.teacher && <span className="text-[13px] text-muted">{lesson.teacher}</span>}
        {lesson.provenance.addedManually && <StatusChip view={MANUAL_VIEW} />}
        {edited && <StatusChip view={edited} />}
        <span className="inline-flex items-center gap-3">
          <Button id={buttonId} variant="link" busy={busy} onClick={onEdit} aria-label={`Змінити заняття: ${label}`}>
            Змінити
          </Button>
          <Button variant="link" busy={busy} onClick={onDelete} aria-label={`Видалити заняття: ${label}`} className="!text-err-fg">
            Видалити
          </Button>
        </span>
        {unplaced && (
          <Chip tone="warn" icon="alert">
            Не розміщено
          </Chip>
        )}
        {(sources.length > 0 || unplaced) && (
          // Джерело (і причина, якщо заняття не розміщено) — окремим рядком під основним.
          <div className="flex basis-full flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
            {sources.length > 0 && (
              <span className="inline-flex items-center gap-1">
                <Icon name="file" size={14} />
                <span className="sr-only">Джерело: </span>
                {sources.join(", ")}
              </span>
            )}
            {unplaced && <span>у календарі не показується: {unplacedReasonLabels(lesson.calendarPlacement.reasons).join("; ")}</span>}
          </div>
        )}
      </div>
    </li>
  );
}

export default function DisciplineDetail({
  discipline,
  groups,
  lessons,
  candidates,
  courses,
  files,
  unresolved,
  duplicateGroupIds,
  revision,
  weekLimit,
  sessionSemester,
  collapsedByDefault = false,
  onChanged,
}: Props) {
  const [open, setOpen] = useState(false);
  const busy = useBusy();
  // Практичне, спільне для кількох груп, показано під кожною з них: форма відкривається лише там, де натиснули.
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /** Кнопка, що відкрила форму, після закриття знову отримує фокус; після видалення — заголовок картки. */
  const focusAfter = (id: string | null) => () =>
    requestAnimationFrame(() => (id ? document.getElementById(id) : heading.current)?.focus());
  const lessonLabel = (l: LessonDTO) =>
    `${l.type === "LECTURE" ? "спільна лекція" : l.type === "PRACTICE" ? "практичне" : "тип не визначено"}, ${l.day ? DAY_SHORT_LABELS[l.day] : "день не вказано"} ${l.startTime ?? "?"}`;
  const [editOpen, setEditOpen] = useState(false);
  const edited = manuallyEditedView(discipline.provenance.manuallyEditedFields);
  const [expanded, setExpanded] = useState(!collapsedByDefault);
  const bodyId = `discipline-${discipline.id}-body`;
  const lessonById = new Map(lessons.map((l) => [l.id, l]));
  const lectures = lessons.filter((l) => l.type === "LECTURE");

  return (
    <Card as="li" className="space-y-3.5">
      {/* Праворуч нагорі завжди чип повноти даних і стрілка розгортання. Назва й статус зіставлення — зліва: на desktop
          статус стоїть біля назви, а за довгої назви переходить на новий рядок; на mobile (`max-sm:contents`) він завжди
          окремим рядком на всю ширину під назвою, щоб текст чипа не ламався в вузькій колонці. */}
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 sm:flex-nowrap">
        <div className="max-sm:contents sm:flex sm:min-w-0 sm:flex-1 sm:flex-wrap sm:items-start sm:gap-x-3 sm:gap-y-2">
          <div className="min-w-0 max-w-full max-sm:flex-1">
            <h3 ref={heading} tabIndex={-1} className="text-h3 outline-none">
              {discipline.name}
            </h3>
            <p className="text-small text-muted">
              {discipline.type ? DISCIPLINE_TYPE_LABELS[discipline.type] : "Тип не визначено"}
              {!expanded && ` · груп: ${groups.length}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 max-sm:order-3 max-sm:basis-full">
            <StatusChip view={disciplineStatusView(discipline.status)} />
            {discipline.provenance.addedManually && <StatusChip view={MANUAL_VIEW} />}
            {edited && <StatusChip view={edited} />}
          </div>
        </div>
        {/* Висота 24 px = висоті першого рядка заголовка: чип і стрілка стоять на його рівні, а не посередині блоку. */}
        <div className="flex h-6 shrink-0 items-center gap-2 max-sm:order-2">
          {(() => {
            const view = dataCompleteView(discipline.dataComplete);
            return (
              <Chip tone={view.tone} icon={view.icon}>
                {/* На вузькому екрані — коротко («Повні»/«Неповні»), щоб лишалось місце для назви. */}
                <span className="sm:hidden">{discipline.dataComplete ? "Повні" : "Неповні"}</span>
                <span className="hidden sm:inline">{view.label}</span>
              </Chip>
            );
          })()}
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={bodyId}
            aria-label={`${expanded ? "Згорнути" : "Розгорнути"} дисципліну: ${discipline.name}`}
            onClick={() => setExpanded(!expanded)}
            className="-my-1 grid h-8 w-8 place-items-center rounded-ctl text-muted hover:bg-soft hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            <Icon name={expanded ? "chevron-up" : "chevron-down"} size={20} />
          </button>
        </div>
      </div>

      <div id={bodyId} hidden={!expanded} className="space-y-3.5">
        {canDeclareNoClasses(discipline, groups) ? (
          <AttendanceButton discipline={discipline} revision={revision} onChanged={onChanged} />
        ) : (
          // Кнопку приховано, бо є підтверджені групи: пояснюємо, як дійти до дії, а не залишаємо глухий кут.
          <p className="text-small text-muted">{CONFIRM_LABELS.noClassesHidden}</p>
        )}

        {discipline.status === "NEEDS_MATCHING_CONFIRMATION" && (
          <MappingBlock
            discipline={discipline}
            candidates={candidates}
            courses={courses}
            revision={revision}
            onChanged={onChanged}
          />
        )}

        {lectures.length > 0 && (
          // Спільна лекція — окремий блок того ж вигляду, що й групи (макет).
          <div className="rounded-ctl bg-soft px-4 py-3">
            <p className="text-small text-muted">Спільні лекції (обов’язкові для всіх груп)</p>
            <ul className="mt-1">
              {lectures.map((l) => (
                <Fragment key={l.id}>
                  <LessonLine
                    lesson={l}
                    files={files}
                    label={lessonLabel(l)}
                    buttonId={`edit-lesson-lecture-${l.id}`}
                    busy={busy}
                    onEdit={() => setEditingKey(`lecture:${l.id}`)}
                    onDelete={() => setDeleteTarget({ kind: "lesson", lessonId: l.id, label: lessonLabel(l) })}
                  />
                  {editingKey === `lecture:${l.id}` && (
                    <LessonEditSlot>
                      <LessonForm
                        lesson={l}
                        disciplineId={discipline.id}
                        groups={groups}
                        revision={revision}
                        weekLimit={weekLimit}
                        onChanged={onChanged}
                        onDone={() => {
                          setEditingKey(null);
                          focusAfter(`edit-lesson-lecture-${l.id}`)();
                        }}
                      />
                    </LessonEditSlot>
                  )}
                </Fragment>
              ))}
            </ul>
          </div>
        )}

        {duplicateClusters(groups, withClusterPeers(groups, duplicateGroupIds ?? new Set())).map((cluster) => (
          <DuplicateResolution
            key={cluster.groupIds.join("|")}
            cluster={cluster}
            disciplineName={discipline.name}
            revision={revision}
            onChanged={onChanged}
          />
        ))}

        {groups.length > 0 ? (
          <ul className="space-y-2.5">
            {groups.map((g) => {
              // Спільні лекції прив'язані до кожної групи в даних, але показані один раз над групами.
              const own = g.lessonIds
                .map((id) => lessonById.get(id))
                .filter((l): l is LessonDTO => Boolean(l) && l?.type !== "LECTURE");
              return (
                <li key={g.id} className="rounded-ctl bg-soft px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-[14px] font-semibold leading-5">Група {g.name}</span>
                    <StatusChip view={groupStatusView(g.status)} />
                    {g.provenance.addedManually && <StatusChip view={MANUAL_VIEW} />}
                    {manuallyEditedView(g.provenance.manuallyEditedFields) && (
                      <StatusChip view={manuallyEditedView(g.provenance.manuallyEditedFields)!} />
                    )}
                    <Button
                      id={`rename-group-${g.id}`}
                      variant="link"
                      busy={busy}
                      onClick={() => setRenamingGroupId(g.id)}
                      aria-label={`Змінити групу ${g.name}: ${discipline.name}`}
                    >
                      Змінити
                    </Button>
                    <Button
                      variant="link"
                      busy={busy}
                      onClick={() => setDeleteTarget({ kind: "group", groupId: g.id })}
                      aria-label={`Видалити групу ${g.name}: ${discipline.name}`}
                      className="!text-err-fg"
                    >
                      Видалити
                    </Button>
                  </div>
                  {renamingGroupId === g.id && (
                    <GroupRenameForm
                      group={g}
                      revision={revision}
                      onChanged={onChanged}
                      onDone={() => {
                        setRenamingGroupId(null);
                        focusAfter(`rename-group-${g.id}`)();
                      }}
                    />
                  )}
                  {own.length > 0 ? (
                    <ul className="mt-1">
                      {own.map((l) => (
                        <Fragment key={l.id}>
                          <LessonLine
                            lesson={l}
                            files={files}
                            label={lessonLabel(l)}
                            buttonId={`edit-lesson-${g.id}-${l.id}`}
                            busy={busy}
                            onEdit={() => setEditingKey(`${g.id}:${l.id}`)}
                            onDelete={() => setDeleteTarget({ kind: "lesson", lessonId: l.id, label: lessonLabel(l) })}
                          />
                          {editingKey === `${g.id}:${l.id}` && (
                            <LessonEditSlot>
                              <LessonForm
                                lesson={l}
                                disciplineId={discipline.id}
                                groups={groups}
                                revision={revision}
                                weekLimit={weekLimit}
                                onChanged={onChanged}
                                onDone={() => {
                                  setEditingKey(null);
                                  focusAfter(`edit-lesson-${g.id}-${l.id}`)();
                                }}
                              />
                            </LessonEditSlot>
                          )}
                        </Fragment>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1.5 flex items-start gap-2 text-small text-warn-fg">
                      <Icon name="alert" className="mt-0.5" />
                      Занять немає: додайте заняття, інакше дані дисципліни неповні.
                    </p>
                  )}
                  <GroupConfirmButton
                    group={g}
                    disciplineName={discipline.name}
                    revision={revision}
                    onChanged={onChanged}
                  />
                </li>
              );
            })}
          </ul>
        ) : discipline.status === "NO_SCHEDULED_CLASSES" ? (
          <p className="text-small text-muted">Регулярних занять немає: вибір групи не потрібен.</p>
        ) : discipline.status === "NEEDS_MATCHING_CONFIRMATION" ? null : (
          <p className="text-small text-muted">{emptyDisciplineNote(discipline.status, courses.length > 0)}</p>
        )}

        <p className="text-small text-muted">
          Дисципліну ІНП видалити не можна: за потреби змініть її відповідник чи дані занять.
        </p>

        {unresolved.length > 0 && (
          <Alert tone="warn" title="Не вдалося розмістити записи розкладу">
            <ul className="mt-1 list-disc pl-[18px]">
              {unresolved.map((record) => (
                <li key={record.id}>
                  {record.message} ({record.location})
                </li>
              ))}
            </ul>
          </Alert>
        )}

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Button variant="link" icon={open ? "chevron-up" : "plus"} onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? "Сховати форму" : "Додати групу або заняття вручну"}
          </Button>
          {sessionSemester && (
            <Button
              variant="link"
              icon={editOpen ? "chevron-up" : "pencil"}
              onClick={() => setEditOpen(!editOpen)}
              aria-expanded={editOpen}
            >
              {editOpen ? "Сховати тип і семестр" : EDIT_TOGGLE_OPEN}
            </Button>
          )}
        </div>

        {editOpen && sessionSemester && (
          <DisciplineEditForm
            discipline={discipline}
            sessionSemester={sessionSemester}
            revision={revision}
            onChanged={onChanged}
          />
        )}

        {open && (
          <LessonForm
            disciplineId={discipline.id}
            groups={groups}
            revision={revision}
            weekLimit={weekLimit}
            onChanged={onChanged}
          />
        )}
      </div>
      <DeleteDialog
        target={deleteTarget}
        groups={groups}
        lessons={lessons}
        revision={revision}
        onChanged={onChanged}
        onClose={(deleted) => {
          setDeleteTarget(null);
          // Видалений елемент уже не в DOM: фокус повертається на заголовок картки, а не губиться.
          if (deleted) focusAfter(null)();
        }}
      />
    </Card>
  );
}

function LessonEditSlot({ children }: { children: ReactNode }) {
  return <li className="my-2 list-none">{children}</li>;
}
