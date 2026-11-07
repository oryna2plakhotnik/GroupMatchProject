import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { api, type DisciplineDTO, type GroupDTO, type LessonDTO } from "../api";
import {
  DAY_LABELS,
  DISCIPLINE_STATUS_LABELS,
  DISCIPLINE_TYPE_LABELS,
  GROUP_STATUS_LABELS,
  LESSON_TYPE_LABELS,
} from "../lib/labels";
import { formatWeeks } from "../lib/weeks";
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

function LessonLine({ lesson }: { lesson: LessonDTO }) {
  return (
    <li className="flex flex-wrap gap-x-2">
      <span className="font-medium">{LESSON_TYPE_LABELS[lesson.type ?? ""] ?? "Тип не визначено"}</span>
      <span>
        {lesson.day ? DAY_LABELS[lesson.day] : "день не вказано"}, {lesson.startTime ?? "?"}–{lesson.endTime ?? "?"}
      </span>
      <span>тижні {formatWeeks(lesson.weeks)}</span>
      {lesson.room && <span>ауд. {lesson.room}</span>}
      {lesson.teacher && <span>{lesson.teacher}</span>}
      {lesson.provenance.addedManually && (
        <span className="rounded bg-violet-100 px-1.5 text-xs text-violet-800">Додано вручну</span>
      )}
    </li>
  );
}

export default function DisciplineCard({ discipline, groups, lessons, revision, weekLimit, onChanged }: Props) {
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
    <li className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{discipline.name}</h3>
          <p className="text-sm text-slate-600">
            {discipline.type ? DISCIPLINE_TYPE_LABELS[discipline.type] : "Тип не визначено"}
            {discipline.provenance.addedManually && " · додано вручну"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">{DISCIPLINE_STATUS_LABELS[discipline.status]}</span>
          <span
            className={`rounded px-2 py-0.5 ${discipline.dataComplete ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-900"}`}
          >
            {discipline.dataComplete ? "Дані повні" : "Дані неповні"}
          </span>
        </div>
      </div>

      {lectures.length > 0 && (
        <div className="mt-3 text-sm">
          <p className="text-slate-600">Спільні лекції (для всіх груп):</p>
          <ul className="mt-1 space-y-1 pl-2">
            {lectures.map((l) => (
              <LessonLine key={l.id} lesson={l} />
            ))}
          </ul>
        </div>
      )}

      {groups.length > 0 ? (
        <ul className="mt-3 space-y-2 text-sm">
          {groups.map((g) => {
            const own = g.lessonIds.map((id) => lessonById.get(id)).filter((l): l is LessonDTO => Boolean(l));
            return (
              <li key={g.id} className="rounded border border-slate-100 bg-slate-50 p-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">Група {g.name}</span>
                  <span className="text-xs text-slate-600">{GROUP_STATUS_LABELS[g.status]}</span>
                  {g.provenance.addedManually && (
                    <span className="rounded bg-violet-100 px-1.5 text-xs text-violet-800">Додано вручну</span>
                  )}
                </div>
                {own.length > 0 ? (
                  <ul className="mt-1 space-y-1 pl-2">
                    {own.map((l) => (
                      <LessonLine key={l.id} lesson={l} />
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-amber-900">Занять немає: додайте заняття, інакше дані дисципліни неповні.</p>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-slate-600">Груп і занять ще немає. Розклади додаються в наступній версії — поки що додайте їх вручну.</p>
      )}

      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="mt-3 text-sm text-indigo-700 hover:underline"
        aria-expanded={open}
      >
        {open ? "Сховати форми" : "Додати групу або заняття вручну"}
      </button>

      {open && (
        <div className="mt-2">
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              addGroup.mutate(groupName);
            }}
          >
            <input
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Назва групи, напр. 2"
              aria-label="Назва групи"
              className="rounded border border-slate-300 px-2 py-1 text-sm"
            />
            <button
              type="submit"
              disabled={addGroup.isPending}
              className="rounded bg-indigo-600 px-3 py-1.5 text-sm text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              Додати групу
            </button>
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
    </li>
  );
}
