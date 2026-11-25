import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, ApiError, LOST_SESSION_CODES, sessionStore, type Semester } from "../api";
import ErrorNote from "../components/ErrorNote";
import HealthCheck from "../HealthCheck";
import { SEMESTER_LABELS, STANDARD_WEEKS_HINT } from "../lib/labels";
import Alert from "../ui/Alert";
import Button from "../ui/Button";
import Card from "../ui/Card";
import Dropdown from "../ui/Dropdown";
import { Field } from "../ui/Field";
import Icon from "../ui/Icon";

const SEMESTER_OPTIONS = Object.entries(SEMESTER_LABELS).map(([value, label]) => ({ value, label }));
const HOW_IT_WORKS = [
  "Завантажте ІНП (PDF) і розклади (XLSX/DOCX).",
  "Перевірте розпізнані групи й додайте відсутні вручну.",
  "Отримайте календар і статичний HTML-звіт.",
];
const WEEKS_MIN = 1;
const WEEKS_MAX = 30;

/** Старт: відновлення наявної сесії або створення нової для обраного семестру (US-02, ADR-0005). */
export default function StartPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [semester, setSemester] = useState<Semester>("AUTUMN");
  const [weekCount, setWeekCount] = useState("");
  const [lostMessage, setLostMessage] = useState<string | null>(
    (location.state as { lost?: string } | null)?.lost ?? null,
  );
  const storedId = sessionStore.get();

  const existing = useQuery({ queryKey: ["session", storedId], queryFn: api.getSession, enabled: Boolean(storedId), retry: false });

  useEffect(() => {
    // Відновлена сесія: сторінка перевірки сама поверне на крок 1, якщо ІНП ще не опрацьовано.
    if (existing.data) navigate("/check", { replace: true });
    if (existing.error instanceof ApiError && LOST_SESSION_CODES.includes(existing.error.code ?? "")) {
      sessionStore.clear();
      setLostMessage(existing.error.message);
    }
  }, [existing.data, existing.error, navigate]);

  const create = useMutation({
    mutationFn: () => api.createSession(semester, weekCount ? Number(weekCount) : undefined),
    onSuccess: (res) => {
      sessionStore.set(res.data.sessionId);
      navigate("/add");
    },
  });

  if (storedId && existing.isPending) {
    return (
      <p className="flex items-center gap-2 text-muted">
        <Icon name="spinner" />
        Відновлюємо вашу роботу…
      </p>
    );
  }

  const standardWeeks = STANDARD_WEEKS_HINT[semester];
  const shownWeeks = weekCount === "" ? standardWeeks : Number(weekCount) || standardWeeks;
  const stepWeeks = (delta: number) =>
    setWeekCount(String(Math.min(WEEKS_MAX, Math.max(WEEKS_MIN, shownWeeks + delta))));

  return (
    <div className="mx-auto w-full max-w-[848px] space-y-8 md:space-y-10 md:pt-4">
      <div className="space-y-4 text-center">
        <p className="mx-auto inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1 text-xs font-medium text-ink">
          <Icon name="calendar" size={14} />5 кроків · від ІНП до звіту
        </p>
        <h1 className="text-[28px] font-semibold leading-9 tracking-tight md:text-[40px] md:leading-[44px]">
          Знайдіть сумісні групи
          <br />
          до початку запису в САЗ
        </h1>
        <p className="mx-auto max-w-[580px] text-body text-muted">
          Зберіть усі розклади в один календар, перевірте перетини та отримайте чесний розбір залежностей між
          замінами.
        </p>
      </div>

      <Card className="space-y-4">
        {lostMessage && (
          <Alert tone="warn" title="Сесію не знайдено або її строк минув">
            {lostMessage} Попередню роботу відновити неможливо — почніть нову сесію.
          </Alert>
        )}
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate();
          }}
        >
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_255px]">
            <Field label="Семестр" htmlFor="semester">
              <Dropdown
                id="semester"
                value={semester}
                options={SEMESTER_OPTIONS}
                onChange={(value) => setSemester(value as Semester)}
                listLabel="Семестр"
              />
            </Field>
            <Field label="Тижнів у семестрі" htmlFor="weeks">
              <div className="flex h-10 overflow-hidden rounded-ctl border border-line-strong bg-soft focus-within:outline focus-within:outline-2 focus-within:outline-halo">
                <button
                  type="button"
                  aria-label="Менше тижнів"
                  disabled={shownWeeks <= WEEKS_MIN}
                  onClick={() => stepWeeks(-1)}
                  className="grid w-10 shrink-0 place-items-center border-r border-line-strong hover:bg-sel disabled:text-[#6F7389] disabled:hover:bg-transparent"
                >
                  <Icon name="minus" />
                </button>
                <input
                  id="weeks"
                  type="number"
                  min={WEEKS_MIN}
                  max={WEEKS_MAX}
                  value={weekCount === "" ? String(standardWeeks) : weekCount}
                  onChange={(e) => setWeekCount(e.target.value)}
                  className="min-w-0 flex-1 bg-transparent px-2 text-center font-mono text-small outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <button
                  type="button"
                  aria-label="Більше тижнів"
                  disabled={shownWeeks >= WEEKS_MAX}
                  onClick={() => stepWeeks(1)}
                  className="grid w-10 shrink-0 place-items-center border-l border-line-strong hover:bg-sel disabled:text-[#6F7389] disabled:hover:bg-transparent"
                >
                  <Icon name="plus" />
                </button>
              </div>
            </Field>
          </div>
          <Button type="submit" block loading={create.isPending} iconRight="arrow-right">
            Почати роботу
          </Button>
        </form>
        <ErrorNote error={create.error} />
        <p className="text-small text-muted">
          Обліковий запис не потрібен: робота зберігається в цьому браузері 7 днів після останньої дії.
        </p>
      </Card>

      <div className="grid gap-4 md:grid-cols-2 md:gap-6">
        <Card className="space-y-2.5">
          <h2 className="text-h3">Як це працює</h2>
          <ol className="space-y-2 text-small">
            {HOW_IT_WORKS.map((item, i) => (
              <li key={item}>
                {i + 1}. {item}
              </li>
            ))}
          </ol>
          <p className="flex gap-2 pt-1 text-small font-medium text-info-fg">
            <Icon name="info" className="mt-0.5" />
            Поки доступно: імпорт ІНП і ручне додавання груп
          </p>
        </Card>
        <Card className="space-y-2.5">
          <h2 className="text-h3">Межі сервісу</h2>
          <p className="text-small">GroupMatch не записує в САЗ, не знає про вільні місця та не ранжує плани.</p>
          <p className="text-small">Якщо дані неповні, висновки стосуються лише перевіреної частини.</p>
        </Card>
      </div>

      <p className="flex items-start justify-center gap-2.5 text-center text-small text-muted">
        <Icon name="lock" className="mt-0.5" />
        ПІБ і номер заліковки не зчитуються. Оригінали файлів видаляються одразу після обробки.
      </p>

      {import.meta.env.DEV && <HealthCheck />}
    </div>
  );
}
