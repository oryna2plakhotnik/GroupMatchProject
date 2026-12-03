import { useMutation } from "@tanstack/react-query";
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
import { api } from "../api";
import { canDeclareNoClasses } from "../lib/confirmUi";
import { disciplineSources } from "../lib/disciplineSource";
import { duplicateClusters, withClusterPeers } from "../lib/duplicates";
import { firstExistingId, removalFocusCandidates } from "../lib/focusReturn";
import { groupProgress, lessonsCountLabel } from "../lib/groupSummary";
import {
  CONFIRM_LABELS,
  DAY_SHORT_LABELS,
  DISCIPLINE_TYPE_LABELS,
} from "../lib/labels";
import { canPickManually, type MappingLike } from "../lib/manualMapping";
import { emptyDisciplineNote } from "../lib/mapping";
import {
  disciplineActions,
  groupActions,
  groupConfirmAction,
} from "../lib/menuActions";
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
import BulkConfirmButton from "./BulkConfirmButton";
import GroupRenameForm from "./GroupRenameForm";
import GuardedModal from "./GuardedModal";
import LessonForm from "./LessonForm";
import ManualMappingPicker from "./ManualMappingPicker";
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
  /** Підтверджені зіставлення сесії й назви дисциплін: для ручного вибору відповідника (E8). */
  mappings?: MappingLike[];
  disciplineNames?: Record<string, string>;
  /** Позиція у відфільтрованому списку («2 з 7») для рядка під заголовком. */
  positionLabel?: string;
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
  mappings = [],
  disciplineNames = {},
  positionLabel,
  onChanged,
}: Props) {
  // Ручне додавання й редагування заняття — в модальних вікнах; практичне, спільне для кількох груп, показано під
  // кожною з них, тож відкривач запам'ятовується разом із заняттям.
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<LessonTableRow | null>(null);
  const lastEditing = useRef<LessonTableRow | null>(null);
  const busy = useBusy();
  // Індивідуальне підтвердження або скасування з меню групи (раніше — видима кнопка в рядку групи).
  const confirmGroup = useMutation({
    mutationFn: (g: GroupDTO) =>
      api.confirmGroup(g.id, g.status !== "COMPLETE", revision),
    // Мутація лишається в очікуванні, доки дані не оновлено: наступний запит не піде зі старою ревізією.
    onSuccess: async () => {
      await onChanged();
    },
    onError: onChanged,
  });
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  // Куди повернути фокус після видалення: сусід, запасний елемент, заголовок (тригер видаленого вже не існує).
  const [deleteRestore, setDeleteRestore] = useState<(string | null)[]>([null]);
  const heading = useRef<HTMLHeadingElement>(null);
  const addLessonId = `add-lesson-${discipline.id}`;
  /** Фокус на першому наявному кандидаті (id елемента), інакше на заголовку деталей (`null`). */
  const focusFirst = (candidates: readonly (string | null)[]) => () =>
    requestAnimationFrame(() => {
      const id = firstExistingId(
        candidates,
        (candidate) => document.getElementById(candidate) !== null,
      );
      if (id === undefined) return;
      (id === null ? heading.current : document.getElementById(id))?.focus();
    });
  const requestLessonDelete = (
    row: LessonTableRow,
    rows: LessonTableRow[],
    fallbackIds: string[],
  ) => {
    setDeleteRestore(
      removalFocusCandidates(
        row.buttonId,
        rows.map((r) => r.buttonId),
        fallbackIds,
      ),
    );
    setDeleteTarget({
      kind: "lesson",
      lessonId: row.lesson.id,
      label: lessonLabel(row.lesson),
    });
  };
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
  const manualPicker = canPickManually(discipline.status, courses.length) && (
    <ManualMappingPicker
      discipline={discipline}
      courses={courses}
      mappings={mappings}
      disciplineNames={disciplineNames}
      revision={revision}
      onChanged={onChanged}
    />
  );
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
    onSelect:
      action.id === "edit-type-semester"
        ? () => setEditOpen(true)
        : () => attendance.mutate(),
  }));

  // Відкриває модальне вікно додавання групи чи заняття (поетапно: група — окремим кроком усередині форми).
  const addToggle = (variant: "primary" | "link") => (
    <Button
      id={addLessonId}
      variant={variant}
      size={variant === "primary" ? "sm" : undefined}
      icon="plus"
      onClick={() => setOpen(true)}
      aria-haspopup="dialog"
    >
      Додати групу або заняття вручну
    </Button>
  );

  const tableProps = {
    files,
    showSources: sources.length > 1,
    busy,
    labelOf: lessonLabel,
    onEdit: (row: LessonTableRow) => {
      lastEditing.current = row;
      setEditing(row);
    },
  };

  return (
    <Card as="article" className="space-y-3.5">
      <div className="min-w-0 space-y-2">
        <p className="text-small text-muted">
          {discipline.type
            ? DISCIPLINE_TYPE_LABELS[discipline.type]
            : "Тип не визначено"}
          {positionLabel && ` · ${positionLabel}`}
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
              <StatusChip
                view={{
                  ...mappingView,
                  label: `Відповідник: ${mappingView.label}`,
                }}
              />
              <StatusChip
                view={{
                  ...completeView,
                  label: `Повнота: ${completeView.label}`,
                }}
              />
            </>
          )}
          {discipline.provenance.addedManually && (
            <StatusChip view={MANUAL_VIEW} />
          )}
          {edited && <StatusChip view={edited} />}
        </div>
      </div>

      <div className="space-y-3.5">
        {/* Результат «Немає планових занять» з меню: помилка з'являється тут, поруч із місцем дії. */}
        {!noScheduledClasses && <ErrorNote error={attendance.error} />}

        {!emptyPanel &&
          (noScheduledClasses ? (
            // Повернення регулярних занять — видима дія, а не пункт меню.
            <AttendanceButton
              discipline={discipline}
              revision={revision}
              onChanged={onChanged}
            />
          ) : (
            !canDeclare && (
              // Пункт меню заблоковано, бо є підтверджені групи: пояснюємо, як дійти до дії, а не залишаємо глухий кут.
              <p className="text-small text-muted">
                {CONFIRM_LABELS.noClassesHidden}
              </p>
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
        {discipline.status === "NEEDS_MATCHING_CONFIRMATION" && manualPicker}

        {lectures.length > 0 && (
          <section className="rounded-ctl bg-soft px-4 py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h4 className="text-[15px] font-semibold leading-6">
                Спільні лекції
              </h4>
              <span className="text-small text-muted">
                Обов’язкові для всіх груп
              </span>
            </div>
            <LessonTable
              {...tableProps}
              onDelete={(row, rows) => requestLessonDelete(row, rows, [])}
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

        {duplicateClusters(
          groups,
          withClusterPeers(groups, duplicateGroupIds ?? new Set()),
        ).map((cluster) => (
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
              <h4 className="text-[15px] font-semibold leading-6">
                Академічні групи
              </h4>
              <Chip tone="neu">{`${progress.verified} з ${progress.total} перевірено`}</Chip>
            </div>
            <BulkConfirmButton
              disciplineName={discipline.name}
              groups={groups}
              revision={revision}
              onChanged={onChanged}
            />
            <ErrorNote error={confirmGroup.error} />
            <ul className="space-y-2.5">
              {groups.map((g) => {
                // Спільні лекції прив'язані до кожної групи в даних, але показані один раз над групами.
                const own = g.lessonIds
                  .map((id) => lessonById.get(id))
                  .filter(
                    (l): l is LessonDTO => Boolean(l) && l?.type !== "LECTURE",
                  );
                const incomplete = own.filter(
                  (l) => l.calendarPlacement.status === "UNPLACED",
                ).length;
                return (
                  <li key={g.id} className="rounded-ctl bg-soft px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-[14px] font-semibold leading-5">
                        Група {g.name}
                      </span>
                      <StatusChip view={groupStatusView(g.status)} />
                      {own.length > 0 && (
                        <span className="text-small text-muted">
                          {lessonsCountLabel(own.length)}
                        </span>
                      )}
                      {g.provenance.addedManually && (
                        <StatusChip view={MANUAL_VIEW} />
                      )}
                      {manuallyEditedView(
                        g.provenance.manuallyEditedFields,
                      ) && (
                        <StatusChip
                          view={manuallyEditedView(
                            g.provenance.manuallyEditedFields,
                          )!}
                        />
                      )}
                      <div className="ml-auto flex items-center gap-2">
                        <Menu
                          // На тригер повертається фокус після закриття форми перейменування.
                          id={`rename-group-${g.id}`}
                          label={`Дії з групою ${g.name}: ${discipline.name}`}
                          busy={busy}
                          items={[
                            groupConfirmAction(g, discipline.name),
                            ...groupActions(g.name, discipline.name),
                          ].map((action) => ({
                            ...action,
                            onSelect:
                              action.id === "confirm" ||
                              action.id === "unconfirm"
                                ? () => confirmGroup.mutate(g)
                                : action.id === "rename"
                                  ? () => setRenamingGroupId(g.id)
                                  : () => {
                                      // Після видалення групи фокус іде на меню сусідньої групи, потім на кнопку додавання.
                                      setDeleteRestore(
                                        removalFocusCandidates(
                                          `rename-group-${g.id}`,
                                          groups.map(
                                            (x) => `rename-group-${x.id}`,
                                          ),
                                          [addLessonId],
                                        ),
                                      );
                                      setDeleteTarget({
                                        kind: "group",
                                        groupId: g.id,
                                      });
                                    },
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
                          focusFirst([`rename-group-${g.id}`, null])();
                        }}
                      />
                    )}
                    {incomplete > 0 && (
                      <Alert tone="warn" className="mt-2">
                        Є заняття з неповними даними: {incomplete}. Виправте їх,
                        щоб підтвердити склад занять.
                      </Alert>
                    )}
                    {own.length > 0 ? (
                      <LessonTable
                        {...tableProps}
                        onDelete={(row, rows) =>
                          requestLessonDelete(row, rows, [
                            `rename-group-${g.id}`,
                          ])
                        }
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
                        Занять немає: додайте заняття, інакше дані дисципліни
                        неповні.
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
                <p className="text-[14px] font-semibold leading-5">
                  Підтверджено відсутність планових занять
                </p>
                <p className="text-small text-muted">
                  Під час аналізу вибір групи для цієї дисципліни не
                  вимагатиметься. Якщо заняття з’явилися в розкладі, спершу
                  поверніть регулярні заняття, щоб додавати групи.
                </p>
              </>
            ) : (
              <>
                {hasCourses && (
                  <p className="text-[14px] font-semibold leading-5">
                    Курс не знайдено в доданих розкладах
                  </p>
                )}
                <p className="text-small text-muted">
                  {emptyDisciplineNote(discipline.status, hasCourses)}
                </p>
                {hasCourses && (
                  <p className="text-small text-muted">
                    Можливо, дисципліна читається на іншому факультеті або має
                    іншу назву в розкладі. Відсутність у файлах не означає, що
                    занять немає.
                  </p>
                )}
              </>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {notFound && addToggle("primary")}
              <AttendanceButton
                discipline={discipline}
                revision={revision}
                onChanged={onChanged}
              />
            </div>
            {notFound && manualPicker}
          </div>
        )}

        {groups.length === 0 &&
          !emptyPanel &&
          discipline.status !== "NEEDS_MATCHING_CONFIRMATION" && (
            <p className="text-small text-muted">
              {emptyDisciplineNote(discipline.status, hasCourses)}
            </p>
          )}

        <p className="text-small text-muted">
          Дисципліну ІНП видалити не можна: за потреби змініть її відповідник чи
          дані занять.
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
            <Button
              variant="link"
              icon="chevron-up"
              onClick={() => setEditOpen(false)}
              aria-expanded
            >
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
      </div>
      <GuardedModal
        open={open}
        title="Додати групу або заняття"
        subtitle={discipline.name}
        onClose={() => setOpen(false)}
        restoreFocusTo={focusFirst([addLessonId, null])}
      >
        <LessonForm
          disciplineId={discipline.id}
          groups={groups}
          revision={revision}
          weekLimit={weekLimit}
          onChanged={onChanged}
          onDone={() => setOpen(false)}
        />
      </GuardedModal>
      <GuardedModal
        open={editing !== null}
        title="Редагувати заняття"
        subtitle={editing ? lessonLabel(editing.lesson) : undefined}
        onClose={() => setEditing(null)}
        restoreFocusTo={focusFirst([
          lastEditing.current?.buttonId ?? null,
          null,
        ])}
      >
        {editing && (
          <LessonForm
            lesson={editing.lesson}
            disciplineId={discipline.id}
            groups={groups}
            revision={revision}
            weekLimit={weekLimit}
            onChanged={onChanged}
            onDone={() => setEditing(null)}
          />
        )}
      </GuardedModal>
      <DeleteDialog
        target={deleteTarget}
        groups={groups}
        lessons={lessons}
        revision={revision}
        onChanged={onChanged}
        onClose={(deleted) => {
          setDeleteTarget(null);
          // Тригер видаленого елемента вже не в DOM: фокус іде на сусіда, запасний елемент чи заголовок деталей.
          // Скасування діалогу повертає фокус нативно на тригер меню (його ставить Menu перед дією).
          if (deleted) focusFirst(deleteRestore)();
        }}
      />
    </Card>
  );
}
