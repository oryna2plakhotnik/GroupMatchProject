import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { api, type DisciplineDTO, type GroupDTO, type LessonDTO } from "../api";
import { DAY_LABELS, DISCIPLINE_TYPE_LABELS, LESSON_TYPE_LABELS } from "../lib/labels";
import { dataCompleteView, disciplineStatusView, groupStatusView, MANUAL_VIEW } from "../lib/status";
import { formatWeeks } from "../lib/weeks";
import Button from "../ui/Button";
import Card from "../ui/Card";
import { Field, Input } from "../ui/Field";
import Icon from "../ui/Icon";
import StatusChip from "../ui/StatusChip";
import ErrorNote from "./ErrorNote";
import LessonForm from "./LessonForm";

interface Props {
  discipline: DisciplineDTO;
  groups: GroupDTO[];
  lessons: LessonDTO[];
  revision: number;
  weekLimit: number;
  onChanged: () => void;
}

/** Рядок заняття: на desktop — таблична сітка, на mobile — тип і час окремими рядками, решта в рядок. */
function LessonLine({ lesson }: { lesson: LessonDTO }) {
  const optional = "text-muted empty:hidden md:text-ink md:empty:block";
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-0.5 py-2 text-[14px] leading-5 md:grid md:grid-cols-[150px_170px_110px_90px_minmax(0,1fr)_auto] md:py-1.5">
      <span className="basis-full font-semibold md:basis-auto">
        {LESSON_TYPE_LABELS[lesson.type ?? ""] ?? "Тип не визначено"}
      </span>
      <span className="basis-full md:basis-auto">
        {lesson.day ? DAY_LABELS[lesson.day] : "день не вказано"}, {lesson.startTime ?? "?"}–{lesson.endTime ?? "?"}
      </span>
      <span className={optional}>тижні {formatWeeks(lesson.weeks)}</span>
      <span className={optional}>{lesson.room ? `ауд. ${lesson.room}` : null}</span>
      <span className={optional}>{lesson.teacher || null}</span>
      <span className="empty:hidden md:empty:block">
        {lesson.provenance.addedManually && <StatusChip view={MANUAL_VIEW} />}
      </span>
    </li>
  );
}

export default function DisciplineCard({ discipline, groups, lessons, revision, weekLimit, onChanged }: Props) {
  const uid = useId();
  const [groupName, setGroupName] = useState("");
  const [open, setOpen] = useState(false);
  const lessonById = new Map(lessons.map((l) => [l.id, l]));
  const lectures = lessons.filter((l) => l.type === "LECTURE");

  const addGroup = useMutation({
    mutationFn: (name: string) => api.addGroup(discipline.id, name, revision),
    onSuccess: () => {
      setGroupName("");
      onChanged();
    },
    onError: onChanged,
  });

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

      {lectures.length > 0 && (
        <div>
          <p className="text-small text-muted">Спільні лекції (обов’язкові для всіх груп)</p>
          <ul>
            {lectures.map((l) => (
              <LessonLine key={l.id} lesson={l} />
            ))}
          </ul>
        </div>
      )}

      {groups.length > 0 ? (
        <ul className="space-y-2.5">
          {groups.map((g) => {
            const own = g.lessonIds.map((id) => lessonById.get(id)).filter((l): l is LessonDTO => Boolean(l));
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
                      <LessonLine key={l.id} lesson={l} />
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
      ) : (
        <p className="text-small text-muted">
          Груп і занять ще немає. Розклади додаються в наступній версії — поки що додайте їх вручну.
        </p>
      )}

      <div>
        <Button variant="link" icon={open ? "chevron-up" : "plus"} onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? "Сховати форми" : "Додати групу або заняття вручну"}
        </Button>
      </div>

      {open && (
        <div className="space-y-4">
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              addGroup.mutate(groupName);
            }}
          >
            <div className="w-full sm:w-60">
              <Field label="Назва групи" htmlFor={`${uid}-group`}>
                <Input
                  id={`${uid}-group`}
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="напр. 2"
                />
              </Field>
            </div>
            <Button type="submit" loading={addGroup.isPending}>
              Додати групу
            </Button>
          </form>
          <ErrorNote error={addGroup.error} />
          <LessonForm
            disciplineId={discipline.id}
            groups={groups}
            revision={revision}
            weekLimit={weekLimit}
            onChanged={onChanged}
          />
        </div>
      )}
    </Card>
  );
}
