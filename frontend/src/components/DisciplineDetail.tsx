import { useRef, useState } from "react";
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
import { disciplineSources } from "../lib/disciplineSource";
import { duplicateClusters, withClusterPeers } from "../lib/duplicates";
import { groupProgress, lessonsCountLabel } from "../lib/groupSummary";
import { CONFIRM_LABELS, DAY_SHORT_LABELS, DISCIPLINE_TYPE_LABELS } from "../lib/labels";
import { emptyDisciplineNote } from "../lib/mapping";
import { disciplineActions, groupActions } from "../lib/menuActions";
import {
  dataCompleteView,
  disciplineStatusView,
  groupStatusView,
  MANUAL_VIEW,
  manuallyEditedView,
} from "../lib/status";
import { useBusy } from "../lib/useBusy";
import Alert from "../ui/Alert";
import Button from "../ui/Button";
import Card from "../ui/Card";
import Chip from "../ui/Chip";
import Icon from "../ui/Icon";
import Menu from "../ui/Menu";
import StatusChip from "../ui/StatusChip";
import AttendanceButton, { useAttendanceToggle } from "./AttendanceButton";
import DeleteDialog, { type DeleteTarget } from "./DeleteDialog";
import DisciplineEditForm from "./DisciplineEditForm";
import DuplicateResolution from "./DuplicateResolution";
import ErrorNote from "./ErrorNote";
import GroupConfirmButton from "./GroupConfirmButton";
import GroupRenameForm from "./GroupRenameForm";
import LessonForm from "./LessonForm";
import LessonTable, { type LessonTableRow } from "./LessonTable";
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
  onChanged: () => void | Promise<unknown>;
}

/** Деталі однієї дисципліни: шапка зі станами, спільні лекції, групи із заняттями, ручні правки (US-06, US-08, US-09). */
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
  onChanged,
}: Props) {
  const [open, setOpen] = useState(false);
  const busy = useBusy();
  // Практичне, спільне для кількох груп, показано під кожною з них: форма відкривається лише там, де натиснули.
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /** Кнопка, що відкрила форму, після закриття знову отримує фокус; після видалення — заголовок деталей. */
  const focusAfter = (id: string | null) => () =>
    requestAnimationFrame(() => (id ? document.getElementById(id) : heading.current)?.focus());
  const lessonLabel = (l: LessonDTO) =>
    `${l.type === "LECTURE" ? "спільна лекція" : l.type === "PRACTICE" ? "практичне" : "тип не визначено"}, ${l.day ? DAY_SHORT_LABELS[l.day] : "день не вказано"} ${l.startTime ?? "?"}`;
  const [editOpen, setEditOpen] = useState(false);
  const edited = manuallyEditedView(discipline.provenance.manuallyEditedFields);
  const lessonById = new Map(lessons.map((l) => [l.id, l]));
  const lectures = lessons.filter((l) => l.type === "LECTURE");
  const sources = disciplineSources([...groups, ...lessons], files);
  // «Немає планових занять» — окремий стан, а не оцінка зіставлення чи повноти: чипи «Відповідник» і «Повнота» не потрібні.
  const noScheduledClasses = discipline.status === "NO_SCHEDULED_CLASSES";
  const notFound = discipline.status === "NOT_FOUND_IN_SCHEDULE";
  const mappingView = disciplineStatusView(discipline.status);
  const completeView = dataCompleteView(discipline.dataComplete);
  const progress = groupProgress(groups);
  // Порожня дисципліна без відповідника чи з підтвердженою відсутністю занять має власну панель з діями.
  const emptyPanel = groups.length === 0 && (notFound || noScheduledClasses);
  const hasCourses = courses.length > 0;
  const canDeclare = canDeclareNoClasses(discipline, groups);
  // «Немає планових занять» з меню використовує ту саму мутацію, що й видима кнопка в панелі стану.
  const attendance = useAttendanceToggle({ discipline, revision, onChanged });
  const disciplineMenu = disciplineActions({
    disciplineName: discipline.name,
    hasSessionSemester: Boolean(sessionSemester),
    status: discipline.status,
    canDeclareNoClasses: canDeclare,
    emptyPanel,
  }).map((action) => ({
    ...action,
    onSelect: action.id === "edit-type-semester" ? () => setEditOpen(true) : () => attendance.mutate(),
  }));

  const addToggle = (variant: "primary" | "link") => (
    <Button
      variant={variant}
      size={variant === "primary" ? "sm" : undefined}
      icon={open ? "chevron-up" : "plus"}
      onClick={() => setOpen(!open)}
      aria-expanded={open}
    >
      {open ? "Сховати форму" : "Додати групу або заняття вручну"}
    </Button>
  );

  const editorFor = (row: LessonTableRow) => (
    <LessonForm
      lesson={row.lesson}
      disciplineId={discipline.id}
      groups={groups}
      revision={revision}
      weekLimit={weekLimit}
      onChanged={onChanged}
      onDone={() => {
        setEditingKey(null);
        focusAfter(row.buttonId)();
      }}
    />
  );

  const tableProps = {
    files,
    showSources: sources.length > 1,
    busy,
    labelOf: lessonLabel,
    editingKey,
    onEdit: (row: LessonTableRow) => setEditingKey(row.editKey),
    onDelete: (l: LessonDTO) => setDeleteTarget({ kind: "lesson", lessonId: l.id, label: lessonLabel(l) }),
    renderEditor: editorFor,
  };

  return (
    <Card as="li" className="space-y-3.5">
      <div className="min-w-0 space-y-2">
        <p className="text-small text-muted">
          {discipline.type ? DISCIPLINE_TYPE_LABELS[discipline.type] : "Тип не визначено"}
          {sources.length > 0 && ` · Джерело: ${sources.join(", ")}`}
        </p>
        <div className="flex items-start justify-between gap-3">
          <h3 ref={heading} tabIndex={-1} className="text-h3 outline-none">
            {discipline.name}
          </h3>
          {disciplineMenu.length > 0 && (
            <Menu
              id={`discipline-menu-${discipline.id}`}
              label={`Дії з дисципліною: ${discipline.name}`}
              busy={busy}
              items={disciplineMenu}
            />
          )}
        </div>
        {/* Два окремі стани: зіставлення з розкладом і повнота даних груп. Підтверджений відповідник не означає повноти. */}
        <div className="flex flex-wrap items-center gap-2">
          {noScheduledClasses ? (
            <StatusChip view={mappingView} />
          ) : (
            <>
              <StatusChip view={{ ...mappingView, label: `Відповідник: ${mappingView.label}` }} />
              <StatusChip view={{ ...completeView, label: `Повнота: ${completeView.label}` }} />
            </>
          )}
          {discipline.provenance.addedManually && <StatusChip view={MANUAL_VIEW} />}
          {edited && <StatusChip view={edited} />}
        </div>
      </div>

      <div className="space-y-3.5">
        {/* Результат «Немає планових занять» з меню: помилка з'являється тут, поруч із місцем дії. */}
        {!noScheduledClasses && <ErrorNote error={attendance.error} />}

        {!emptyPanel &&
          (noScheduledClasses ? (
            // Повернення регулярних занять — видима дія, а не пункт меню.
            <AttendanceButton discipline={discipline} revision={revision} onChanged={onChanged} />
          ) : (
            !canDeclare && (
              // Пункт меню заблоковано, бо є підтверджені групи: пояснюємо, як дійти до дії, а не залишаємо глухий кут.
              <p className="text-small text-muted">{CONFIRM_LABELS.noClassesHidden}</p>
            )
          ))}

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
          <section className="rounded-ctl bg-soft px-4 py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h4 className="text-[15px] font-semibold leading-6">Спільні лекції</h4>
              <span className="text-small text-muted">Обов’язкові для всіх груп</span>
            </div>
            <LessonTable
              {...tableProps}
              caption="Спільні лекції дисципліни"
              visibleHeader
              rows={lectures.map((l) => ({
                lesson: l,
                editKey: `lecture:${l.id}`,
                buttonId: `edit-lesson-lecture-${l.id}`,
              }))}
            />
          </section>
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

        {groups.length > 0 && (
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h4 className="text-[15px] font-semibold leading-6">Академічні групи</h4>
              <Chip tone="neu">{`${progress.verified} з ${progress.total} перевірено`}</Chip>
            </div>
            <ul className="space-y-2.5">
              {groups.map((g) => {
                // Спільні лекції прив'язані до кожної групи в даних, але показані один раз над групами.
                const own = g.lessonIds
                  .map((id) => lessonById.get(id))
                  .filter((l): l is LessonDTO => Boolean(l) && l?.type !== "LECTURE");
                const incomplete = own.filter((l) => l.calendarPlacement.status === "UNPLACED").length;
                return (
                  <li key={g.id} className="rounded-ctl bg-soft px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-[14px] font-semibold leading-5">Група {g.name}</span>
                      <StatusChip view={groupStatusView(g.status)} />
                      {own.length > 0 && <span className="text-small text-muted">{lessonsCountLabel(own.length)}</span>}
                      {g.provenance.addedManually && <StatusChip view={MANUAL_VIEW} />}
                      {manuallyEditedView(g.provenance.manuallyEditedFields) && (
                        <StatusChip view={manuallyEditedView(g.provenance.manuallyEditedFields)!} />
                      )}
                      <div className="ml-auto flex items-start gap-2">
                        <GroupConfirmButton
                          group={g}
                          disciplineName={discipline.name}
                          revision={revision}
                          onChanged={onChanged}
                        />
                        <Menu
                          // На тригер повертається фокус після закриття форми перейменування.
                          id={`rename-group-${g.id}`}
                          label={`Дії з групою ${g.name}: ${discipline.name}`}
                          busy={busy}
                          items={groupActions(g.name, discipline.name).map((action) => ({
                            ...action,
                            onSelect:
                              action.id === "rename"
                                ? () => setRenamingGroupId(g.id)
                                : () => setDeleteTarget({ kind: "group", groupId: g.id }),
                          }))}
                        />
                      </div>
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
                    {incomplete > 0 && (
                      <Alert tone="warn" className="mt-2">
                        Є заняття з неповними даними: {incomplete}. Виправте їх, щоб підтвердити склад занять.
                      </Alert>
                    )}
                    {own.length > 0 ? (
                      <LessonTable
                        {...tableProps}
                        caption={`Заняття групи ${g.name}`}
                        rows={own.map((l) => ({
                          lesson: l,
                          editKey: `${g.id}:${l.id}`,
                          buttonId: `edit-lesson-${g.id}-${l.id}`,
                        }))}
                      />
                    ) : (
                      <p className="mt-1.5 flex items-start gap-2 text-small text-warn-fg">
                        <Icon name="alert" className="mt-0.5" />
                        Занять немає: додайте заняття, інакше дані дисципліни неповні.
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {emptyPanel && (
          <div className="space-y-3 rounded-ctl border border-line bg-soft px-4 py-4">
            {noScheduledClasses ? (
              <>
                <p className="text-[14px] font-semibold leading-5">Підтверджено відсутність планових занять</p>
                <p className="text-small text-muted">
                  Під час аналізу вибір групи для цієї дисципліни не вимагатиметься. Якщо заняття з’явилися в розкладі,
                  спершу поверніть регулярні заняття, щоб додавати групи.
                </p>
              </>
            ) : (
              <>
                {hasCourses && <p className="text-[14px] font-semibold leading-5">Курс не знайдено в доданих розкладах</p>}
                <p className="text-small text-muted">{emptyDisciplineNote(discipline.status, hasCourses)}</p>
                {hasCourses && (
                  <p className="text-small text-muted">
                    Можливо, дисципліна читається на іншому факультеті або має іншу назву в розкладі. Відсутність у
                    файлах не означає, що занять немає.
                  </p>
                )}
              </>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {notFound && addToggle("primary")}
              <AttendanceButton discipline={discipline} revision={revision} onChanged={onChanged} />
            </div>
          </div>
        )}

        {groups.length === 0 && !emptyPanel && discipline.status !== "NEEDS_MATCHING_CONFIRMATION" && (
          <p className="text-small text-muted">{emptyDisciplineNote(discipline.status, hasCourses)}</p>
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
          {!(emptyPanel && notFound) && addToggle("link")}
          {sessionSemester && editOpen && (
            // Відкривається з меню дисципліни («Змінити тип або семестр»); закрити форму можна тут.
            <Button variant="link" icon="chevron-up" onClick={() => setEditOpen(false)} aria-expanded>
              Сховати тип і семестр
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
          // Видалений елемент уже не в DOM: фокус повертається на заголовок деталей, а не губиться.
          if (deleted) focusAfter(null)();
        }}
      />
    </Card>
  );
}
