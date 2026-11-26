import { useMutation } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { api, type GroupDTO, type LessonCreateIn } from "../api";
import { enterAction } from "../lib/formNav";
import { DAY_LABELS } from "../lib/labels";
import { existingGroupIds } from "../lib/lessonGroups";
import { LESSON_START_PRESETS, nextEndState } from "../lib/lessonTime";
import { parseWeeks } from "../lib/weeks";
import Button from "../ui/Button";
import Dropdown from "../ui/Dropdown";
import { Field, Input, Option } from "../ui/Field";
import TimeCombobox from "../ui/TimeCombobox";
import TimeInput from "../ui/TimeInput";
import ErrorNote from "./ErrorNote";

interface Props {
  disciplineId: string;
  groups: GroupDTO[];
  revision: number;
  weekLimit: number;
  /** Оновлення даних сесії; якщо повертає проміс, форма чекає на його завершення. */
  onChanged: () => void | Promise<unknown>;
}

const DAY_OPTIONS = DAY_LABELS.slice(1).map((label, i) => ({ value: String(i + 1), label }));

/**
 * Ручне додавання практичного або спільної лекції (US-09.2). Правила перевіряє backend.
 * Групу для практичного можна додати тут же, у рядку «Групи»: нова група з'являється відміченою.
 */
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
  const [addingGroup, setAddingGroup] = useState(false);
  const [groupName, setGroupName] = useState("");
  const nameInput = useRef<HTMLInputElement>(null);
  const addGroupLink = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  // Окремий від `addGroup.isPending` стан: `reset()` (Esc, «Скасувати», зміна типу) обнуляє `isPending`,
  // хоча запит ще виконується, а дані не оновлено. Доки `syncing`, заняття не надсилається зі старою ревізією.
  const [syncing, setSyncing] = useState(false);

  const addGroup = useMutation({
    mutationFn: (name: string) => api.addGroup(disciplineId, name, revision),
    onMutate: () => setSyncing(true),
    onSettled: () => setSyncing(false),
    // Мутація лишається в стані очікування, доки дані не оновлено: заняття не надсилається зі старою ревізією.
    onSuccess: async ({ data }) => {
      setGroupIds((ids) => [...ids, data.groupId]);
      returnFocus.current = true;
      setAddingGroup(false);
      setGroupName("");
      await onChanged();
    },
    onError: onChanged,
  });

  // Поле назви отримує фокус при відкритті; після закриття фокус повертається на посилання «Додати групу».
  useEffect(() => {
    if (addingGroup) nameInput.current?.focus();
    else if (returnFocus.current) {
      returnFocus.current = false;
      addGroupLink.current?.focus();
    }
  }, [addingGroup]);

  function closeAddGroup() {
    returnFocus.current = true;
    setAddingGroup(false);
    setGroupName("");
    addGroup.reset();
  }

  /** Рядок «Групи» показується лише для практичного: зміна типу закриває поле назви групи. */
  function changeType(next: LessonCreateIn["type"]) {
    setType(next);
    setAddingGroup(false);
    setGroupName("");
    addGroup.reset();
  }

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
    const next = nextEndState({ start: value, currentEnd: endTime, endTouched, fromPreset });
    setEndTime(next.endTime);
    setEndTouched(next.endTouched);
  }

  /**
   * Enter у полях форми переводить фокус до наступного (День → … → Викладач → кнопка), а на чекбоксах і радіо
   * не надсилає форму (правила — `enterAction`). Надсилає форму лише кнопка «Додати заняття».
   */
  function onFormKeyDown(e: React.KeyboardEvent<HTMLFormElement>) {
    const target = e.target as HTMLElement;
    const prefix = `${uid}-`;
    const action = enterAction({
      key: e.key,
      defaultPrevented: e.defaultPrevented,
      composing: e.nativeEvent.isComposing,
      name: target.id.startsWith(prefix) ? target.id.slice(prefix.length) : null,
      inputType: target instanceof HTMLInputElement ? target.type : null,
    });
    if (!action) return;
    e.preventDefault();
    if (action.type === "focus") document.getElementById(`${prefix}${action.name}`)?.focus();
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
      groupIds: type === "PRACTICE" ? existingGroupIds(groupIds, groups) : [],
      day,
      startTime,
      endTime,
      weeks,
      room: room.trim() || null,
      teacher: teacher.trim() || null,
    });
  }

  return (
    <form onSubmit={submit} onKeyDown={onFormKeyDown} className="space-y-4 rounded-ctl border border-dashed border-line-strong bg-soft p-4 md:px-5">
      <p className="text-[14px] font-semibold leading-5">Додати заняття вручну</p>

      <div className="flex flex-wrap gap-6" role="radiogroup" aria-label="Тип заняття">
        <Option type="radio" name={`${uid}-type`} checked={type === "PRACTICE"} onChange={() => changeType("PRACTICE")}>
          Практичне
        </Option>
        <Option type="radio" name={`${uid}-type`} checked={type === "LECTURE"} onChange={() => changeType("LECTURE")}>
          Спільна лекція
        </Option>
      </div>

      {type === "PRACTICE" ? (
        <fieldset>
          <legend className="mb-2 text-small font-medium">Групи</legend>
          <div className="flex min-h-8 flex-wrap items-center gap-x-5 gap-y-2.5">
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
            {addingGroup ? (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
                <Input
                  ref={nameInput}
                  aria-label="Назва групи"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      // Enter додає групу, а не надсилає форму заняття.
                      e.preventDefault();
                      if (!syncing) addGroup.mutate(groupName.trim());
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      closeAddGroup();
                    }
                  }}
                  placeholder="напр. 2"
                  autoComplete="off"
                  className="!h-8 !w-[130px] !px-2.5"
                  invalid={Boolean(addGroup.error)}
                />
                <Button size="sm" loading={addGroup.isPending} disabled={syncing} onClick={() => addGroup.mutate(groupName.trim())}>
                  Додати групу
                </Button>
                <Button variant="link" onClick={closeAddGroup} className="!text-muted">
                  Скасувати
                </Button>
              </div>
            ) : (
              <Button ref={addGroupLink} variant="link" icon="plus" onClick={() => {
                  addGroup.reset();
                  setAddingGroup(true);
                }}>
                Додати групу
              </Button>
            )}
          </div>
          {addingGroup && <ErrorNote error={addGroup.error} />}
        </fieldset>
      ) : (
        <p className="text-small text-muted">Лекція обов’язкова для всіх груп дисципліни.</p>
      )}

      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.25fr)]">
        <Field label="День" htmlFor={`${uid}-day`}>
          <Dropdown
            id={`${uid}-day`}
            value={String(day)}
            options={DAY_OPTIONS}
            onChange={(v) => setDay(Number(v))}
            listLabel="День тижня"
          />
        </Field>
        <div className="grid grid-cols-2 items-start gap-3 md:contents">
          <Field label="Початок" htmlFor={`${uid}-start`}>
            <TimeCombobox
              id={`${uid}-start`}
              value={startTime}
              options={LESSON_START_PRESETS}
              onType={(time) => changeStart(time)}
              onPick={(time) => changeStart(time, true)}
              listLabel="Типові початки пар"
              required
            />
          </Field>
          <Field label="Кінець" htmlFor={`${uid}-end`}>
            <TimeInput
              id={`${uid}-end`}
              value={endTime}
              onValueChange={(time) => {
                setEndTouched(true);
                setEndTime(time);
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

      <Button id={`${uid}-submit`} type="submit" loading={mutation.isPending} disabled={syncing} className="w-full md:w-auto">
        Додати заняття
      </Button>
      <ErrorNote error={mutation.error} />
    </form>
  );
}
