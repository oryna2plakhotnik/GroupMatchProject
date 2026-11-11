import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { api, type GroupDTO, type LessonCreateIn } from "../api";
import { DAY_LABELS } from "../lib/labels";
import { parseWeeks } from "../lib/weeks";
import ErrorNote from "./ErrorNote";

interface Props {
  disciplineId: string;
  groups: GroupDTO[];
  revision: number;
  weekLimit: number;
  onChanged: () => void;
}

const field = "rounded border border-slate-300 px-2 py-1 text-sm";

/** Ручне додавання практичного або спільної лекції (US-09.2). Правила перевіряє backend. */
export default function LessonForm({ disciplineId, groups, revision, weekLimit, onChanged }: Props) {
  const [type, setType] = useState<LessonCreateIn["type"]>("PRACTICE");
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [day, setDay] = useState(1);
  const [startTime, setStartTime] = useState("08:30");
  const [endTime, setEndTime] = useState("09:50");
  const [weeksText, setWeeksText] = useState(`1-${weekLimit}`);
  const [room, setRoom] = useState("");
  const [teacher, setTeacher] = useState("");
  const [weeksError, setWeeksError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (lesson: LessonCreateIn) => api.addLesson(disciplineId, lesson, revision),
    onSuccess: () => {
      setGroupIds([]);
      onChanged();
    },
    onError: onChanged,
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const weeks = parseWeeks(weeksText);
    if (!weeks) {
      setWeeksError("Вкажіть тижні діапазоном або переліком номерів, наприклад 1-14 або 1,3,5.");
      return;
    }
    setWeeksError(null);
    mutation.mutate({
      type,
      groupIds: type === "PRACTICE" ? groupIds : [],
      day,
      startTime,
      endTime,
      weeks,
      room: room.trim() || null,
      teacher: teacher.trim() || null,
    });
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-2 rounded border border-dashed border-slate-300 p-3">
      <p className="text-sm font-medium">Додати заняття вручну</p>
      <div className="flex flex-wrap gap-3 text-sm">
        <label className="flex items-center gap-1">
          <input type="radio" checked={type === "PRACTICE"} onChange={() => setType("PRACTICE")} /> Практичне
        </label>
        <label className="flex items-center gap-1">
          <input type="radio" checked={type === "LECTURE"} onChange={() => setType("LECTURE")} /> Спільна лекція
        </label>
      </div>

      {type === "PRACTICE" ? (
        <fieldset className="text-sm">
          <legend className="text-slate-600">Групи</legend>
          {groups.length === 0 && <p className="text-slate-500">Спочатку додайте групу.</p>}
          <div className="flex flex-wrap gap-3">
            {groups.map((g) => (
              <label key={g.id} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={groupIds.includes(g.id)}
                  onChange={(e) =>
                    setGroupIds(e.target.checked ? [...groupIds, g.id] : groupIds.filter((id) => id !== g.id))
                  }
                />
                {g.name}
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <p className="text-sm text-slate-600">Лекція обов’язкова для всіх груп дисципліни.</p>
      )}

      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col">
          День
          <select className={field} value={day} onChange={(e) => setDay(Number(e.target.value))}>
            {DAY_LABELS.slice(1).map((label, i) => (
              <option key={label} value={i + 1}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col">
          Початок
          <input type="time" className={field} value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
        </label>
        <label className="flex flex-col">
          Кінець
          <input type="time" className={field} value={endTime} onChange={(e) => setEndTime(e.target.value)} required />
        </label>
        <label className="flex flex-col">
          Тижні (1–{weekLimit})
          <input className={field} value={weeksText} onChange={(e) => setWeeksText(e.target.value)} placeholder="1-14 або 1,3,5" />
        </label>
        <label className="flex flex-col">
          Аудиторія
          <input className={field} value={room} onChange={(e) => setRoom(e.target.value)} placeholder="необов’язково" />
        </label>
        <label className="flex flex-col">
          Викладач
          <input className={field} value={teacher} onChange={(e) => setTeacher(e.target.value)} placeholder="необов’язково" />
        </label>
        <button
          type="submit"
          disabled={mutation.isPending}
          className="rounded bg-indigo-600 px-3 py-1.5 text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          Додати заняття
        </button>
      </div>
      {weeksError && (
        <p role="alert" className="text-sm text-red-800">
          {weeksError}
        </p>
      )}
      <ErrorNote error={mutation.error} />
    </form>
  );
}
