import { useState } from "react";
import type {
  DisciplineDTO,
  FileDTO,
  GroupDTO,
  LessonDTO,
  MappingCandidateDTO,
  ScheduleCourseDTO,
  UnresolvedRecordDTO,
} from "../api";
import { DAY_LABELS, DISCIPLINE_TYPE_LABELS, LESSON_TYPE_LABELS } from "../lib/labels";
import { emptyDisciplineNote, lessonSources, unplacedReasonLabels } from "../lib/mapping";
import { dataCompleteView, disciplineStatusView, groupStatusView, MANUAL_VIEW } from "../lib/status";
import { formatWeeks } from "../lib/weeks";
import Alert from "../ui/Alert";
import Button from "../ui/Button";
import Card from "../ui/Card";
import Chip from "../ui/Chip";
import Icon from "../ui/Icon";
import StatusChip from "../ui/StatusChip";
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
  revision: number;
  weekLimit: number;
  onChanged: () => void | Promise<unknown>;
}

/** Рядок заняття: на desktop — таблична сітка, на mobile — тип і час окремими рядками, решта в рядок. */
function LessonLine({ lesson, files }: { lesson: LessonDTO; files: FileDTO[] }) {
  const optional = "text-muted empty:hidden md:text-ink md:empty:block";
  const unplaced = lesson.calendarPlacement.status === "UNPLACED";
  const sources = lessonSources(lesson.provenance, files);
  const weeks = formatWeeks(lesson.weeks);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-0.5 py-2 text-[14px] leading-5 md:grid md:grid-cols-[130px_190px_90px_minmax(0,1fr)] md:gap-y-0.5 md:py-1.5">
      <span className="basis-full font-semibold md:basis-auto">
        {LESSON_TYPE_LABELS[lesson.type ?? ""] ?? "Тип не визначено"}
      </span>
      <span className="basis-full font-mono text-[13px] md:basis-auto">
        {lesson.day ? DAY_LABELS[lesson.day] : "день не вказано"}, {lesson.startTime ?? "?"}–{lesson.endTime ?? "?"}
      </span>
      <span className={optional}>{lesson.weeks && lesson.weeks.length > 0 ? `тижні ${weeks}` : weeks}</span>
      <span className={optional}>{lesson.room ? `ауд. ${lesson.room}` : null}</span>
      {/* Викладач і мітки — другим рядком на desktop (як у макеті): у двоколонковій сторінці одного рядка замало. */}
      {(lesson.teacher || lesson.provenance.addedManually || unplaced) && (
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1 md:col-span-full">
          {lesson.teacher && <span className="text-muted">{lesson.teacher}</span>}
          {lesson.provenance.addedManually && <StatusChip view={MANUAL_VIEW} />}
          {unplaced && (
            <Chip tone="warn" icon="alert">
              Не розміщено
            </Chip>
          )}
        </span>
      )}
      {(sources.length > 0 || unplaced) && (
        <span className="basis-full text-small text-muted md:col-span-full">
          {sources.length > 0 && `Джерело: ${sources.join(", ")}`}
          {sources.length > 0 && unplaced && " · "}
          {unplaced && `у календарі не показується: ${unplacedReasonLabels(lesson.calendarPlacement.reasons).join("; ")}`}
        </span>
      )}
    </li>
  );
}

export default function DisciplineCard({
  discipline,
  groups,
  lessons,
  candidates,
  courses,
  files,
  unresolved,
  revision,
  weekLimit,
  onChanged,
}: Props) {
  const [open, setOpen] = useState(false);
  const lessonById = new Map(lessons.map((l) => [l.id, l]));
  const lectures = lessons.filter((l) => l.type === "LECTURE");

  return (
    <Card as="li" className="space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-h3">{discipline.name}</h3>
          <p className="text-small text-muted">
            {discipline.type ? DISCIPLINE_TYPE_LABELS[discipline.type] : "Тип не визначено"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip view={disciplineStatusView(discipline.status)} />
          <StatusChip view={dataCompleteView(discipline.dataComplete)} />
          {discipline.provenance.addedManually && <StatusChip view={MANUAL_VIEW} />}
        </div>
      </div>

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
        <div>
          <p className="text-small text-muted">Спільні лекції (обов’язкові для всіх груп)</p>
          <ul>
            {lectures.map((l) => (
              <LessonLine key={l.id} lesson={l} files={files} />
            ))}
          </ul>
        </div>
      )}

      {groups.length > 0 ? (
        <ul className="space-y-2.5">
          {groups.map((g) => {
            // Спільні лекції прив'язані до кожної групи в даних, але показані один раз над групами.
            const own = g.lessonIds
              .map((id) => lessonById.get(id))
              .filter((l): l is LessonDTO => Boolean(l) && l?.type !== "LECTURE");
            return (
              <li key={g.id} className="rounded-ctl border border-line bg-soft px-4 py-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-[14px] font-semibold leading-5">Група {g.name}</span>
                  <StatusChip view={groupStatusView(g.status)} />
                  {g.provenance.addedManually && <StatusChip view={MANUAL_VIEW} />}
                </div>
                {own.length > 0 ? (
                  <ul className="mt-1">
                    {own.map((l) => (
                      <LessonLine key={l.id} lesson={l} files={files} />
                    ))}
                  </ul>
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
      ) : discipline.status === "NO_SCHEDULED_CLASSES" ? (
        <p className="text-small text-muted">Регулярних занять немає: вибір групи не потрібен.</p>
      ) : discipline.status === "NEEDS_MATCHING_CONFIRMATION" ? null : (
        <p className="text-small text-muted">{emptyDisciplineNote(discipline.status, courses.length > 0)}</p>
      )}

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

      <div>
        <Button variant="link" icon={open ? "chevron-up" : "plus"} onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? "Сховати форму" : "Додати групу або заняття вручну"}
        </Button>
      </div>

      {open && (
        <LessonForm
          disciplineId={discipline.id}
          groups={groups}
          revision={revision}
          weekLimit={weekLimit}
          onChanged={onChanged}
        />
      )}
    </Card>
  );
}
