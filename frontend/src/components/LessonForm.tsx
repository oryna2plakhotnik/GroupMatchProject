import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { api, type GroupDTO, type LessonCreateIn } from "../api";
import { DAY_LABELS } from "../lib/labels";
import { LESSON_DURATION_MIN, LESSON_START_PRESETS, addMinutes } from "../lib/lessonTime";
import { parseWeeks } from "../lib/weeks";
import Button from "../ui/Button";
import { Field, Input, Option, Select } from "../ui/Field";
import ErrorNote from "./ErrorNote";

interface Props {
  disciplineId: string;
  groups: GroupDTO[];
  revision: number;
  weekLimit: number;
  onChanged: () => void;
}

/** Ручне додавання практичного або спільної лекції (US-09.2). Правила перевіряє backend. */
export default function LessonForm({ disciplineId, groups, revision, weekLimit, onChanged }: Props) {
  const uid = useId();
  const [type, setType] = useState<LessonCreateIn["type"]>("PRACTICE");
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [day, setDay] = useState(1);
  const [startTime, setStartTime] = useState("08:30");
  const [endTime, setEndTime] = useState("09:50");
  const [endTouched, setEndTouched] = useState(false);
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

  /** Початок змінено: кінець підставляється як +80 хв, доки студент не змінив його вручну. */
  function changeStart(value: string, fromPreset = false) {
    setStartTime(value);
    if (fromPreset) setEndTouched(false);
    if (fromPreset || !endTouched) {
      const end = addMinutes(value, LESSON_DURATION_MIN);
      if (end) setEndTime(end);
    }
  }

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
    <form onSubmit={submit} className="space-y-4 rounded-ctl border border-dashed border-line-strong bg-soft p-4 md:px-5">
      <p className="text-[14px] font-semibold leading-5">Додати заняття вручну</p>

      <div className="flex flex-wrap gap-6" role="radiogroup" aria-label="Тип заняття">
        <Option type="radio" name={`${uid}-type`} checked={type === "PRACTICE"} onChange={() => setType("PRACTICE")}>
          Практичне
        </Option>
        <Option type="radio" name={`${uid}-type`} checked={type === "LECTURE"} onChange={() => setType("LECTURE")}>
          Спільна лекція
        </Option>
      </div>

      {type === "PRACTICE" ? (
        <fieldset>
          <legend className="mb-2 text-small font-medium">Групи</legend>
          {groups.length === 0 && <p className="text-small text-muted">Спочатку додайте групу.</p>}
          <div className="flex flex-wrap gap-5">
            {groups.map((g) => (
              <Option
                key={g.id}
                type="checkbox"
                checked={groupIds.includes(g.id)}
                onChange={(e) =>
                  setGroupIds(e.target.checked ? [...groupIds, g.id] : groupIds.filter((id) => id !== g.id))
                }
              >
                {g.name}
              </Option>
            ))}
          </div>
        </fieldset>
      ) : (
        <p className="text-small text-muted">Лекція обов’язкова для всіх груп дисципліни.</p>
      )}

      <fieldset>
        <legend className="mb-2 text-small font-medium">Типовий початок пари</legend>
        <div className="flex flex-wrap gap-2">
          {LESSON_START_PRESETS.map((time) => (
            <Button
              key={time}
              size="sm"
              variant={startTime === time ? "primary" : "secondary"}
              aria-pressed={startTime === time}
              onClick={() => changeStart(time, true)}
            >
              {time}
            </Button>
          ))}
        </div>
        <p className="mt-1.5 text-small text-muted">Або вкажіть власний час нижче.</p>
      </fieldset>

      <div className="grid items-start gap-4 md:grid-cols-[180px_130px_130px_220px]">
        <Field label="День" htmlFor={`${uid}-day`}>
          <Select id={`${uid}-day`} value={day} onChange={(e) => setDay(Number(e.target.value))}>
            {DAY_LABELS.slice(1).map((label, i) => (
              <option key={label} value={i + 1}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 items-start gap-3 md:contents">
          <Field label="Початок" htmlFor={`${uid}-start`}>
            <Input id={`${uid}-start`} type="time" value={startTime} onChange={(e) => changeStart(e.target.value)} required />
          </Field>
          <Field label="Кінець" htmlFor={`${uid}-end`} hint={`Стандартна пара — ${LESSON_DURATION_MIN} хв`}>
            <Input
              id={`${uid}-end`}
              type="time"
              value={endTime}
              onChange={(e) => {
                setEndTouched(true);
                setEndTime(e.target.value);
              }}
              required
            />
          </Field>
        </div>
        <Field label={`Тижні (1–${weekLimit})`} htmlFor={`${uid}-weeks`} error={weeksError}>
          <Input
            id={`${uid}-weeks`}
            value={weeksText}
            onChange={(e) => setWeeksText(e.target.value)}
            placeholder="1-14 або 1,3,5"
            invalid={Boolean(weeksError)}
          />
        </Field>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Аудиторія" htmlFor={`${uid}-room`}>
          <Input id={`${uid}-room`} value={room} onChange={(e) => setRoom(e.target.value)} placeholder="необов’язково" />
        </Field>
        <Field label="Викладач" htmlFor={`${uid}-teacher`}>
          <Input id={`${uid}-teacher`} value={teacher} onChange={(e) => setTeacher(e.target.value)} placeholder="необов’язково" />
        </Field>
      </div>

      <Button type="submit" loading={mutation.isPending} className="w-full md:w-auto">
        Додати заняття
      </Button>
      <ErrorNote error={mutation.error} />
    </form>
  );
}
