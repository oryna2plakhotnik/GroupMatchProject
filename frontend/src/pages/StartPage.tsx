import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, ApiError, LOST_SESSION_CODES, sessionStore, type Semester } from "../api";
import ErrorNote from "../components/ErrorNote";
import HealthCheck from "../HealthCheck";
import DataPrepGuide from "../components/DataPrepGuide";
import { startDemo } from "../lib/demoData";
import { SEMESTER_NAMES, SEMESTER_QUALIFIERS, STANDARD_WEEKS_HINT } from "../lib/labels";
import { readyLabels, SERVICE_DOES, SERVICE_DOES_NOT, SERVICE_LIMITS, STUDENT_DOES } from "../lib/serviceScope";
import Alert from "../ui/Alert";
import Button from "../ui/Button";
import Card from "../ui/Card";
import ConfirmDialog from "../ui/ConfirmDialog";
import { Field } from "../ui/Field";
import Icon from "../ui/Icon";

const SEMESTER_OPTIONS = Object.entries(SEMESTER_NAMES).map(([value, name]) => ({
  value: value as Semester,
  name,
  qualifier: SEMESTER_QUALIFIERS[value],
}));
const WEEKS_MIN = 1;
const WEEKS_MAX = 30;

/** Старт: відновлення наявної сесії або створення нової для обраного семестру (US-02, ADR-0005). */
export default function StartPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [semester, setSemester] = useState<Semester>("AUTUMN");
  const [weekCount, setWeekCount] = useState("");
  const [confirmDemo, setConfirmDemo] = useState(false);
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

  const demo = useMutation({
    mutationFn: () => startDemo(),
    onSuccess: () => navigate("/add", { state: { demo: true } }),
  });
  const askDemo = () => (sessionStore.get() ? setConfirmDemo(true) : demo.mutate());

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
          Перевірте сумісність груп
          <br />
          до початку запису в САЗ
        </h1>
        <p className="mx-auto max-w-[580px] text-body text-muted">
          Додайте ІНП і розклади та перевірте розпізнані дані. Далі сервіс покаже перетини між групами та залежності
          між замінами.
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
            <div className="flex min-w-0 flex-col gap-1.5">
              <span id="semester-label" className="text-small font-medium leading-[18px]">
                Семестр
              </span>
              {/* Сегментований перемикач на нативних радіокнопках: клавіатура (стрілки) і читачі екрана працюють «з коробки». */}
              <div
                role="radiogroup"
                aria-labelledby="semester-label"
                className="flex h-10 gap-1 rounded-ctl border border-line-strong bg-soft p-1"
              >
                {SEMESTER_OPTIONS.map((option) => (
                  <label
                    key={option.value}
                    className={`flex flex-1 cursor-pointer items-center justify-center rounded-md border px-2 text-small font-medium focus-within:outline focus-within:outline-2 focus-within:outline-halo ${
                      semester === option.value
                        ? "border-outline bg-sel text-ink"
                        : "border-transparent text-muted hover:bg-info-bg"
                    }`}
                  >
                    <input
                      type="radio"
                      name="semester"
                      value={option.value}
                      checked={semester === option.value}
                      onChange={() => setSemester(option.value)}
                      className="sr-only"
                    />
                    {/* «Літній (ДПВС)» на вузькому екрані не вміщується: уточнення лишається лише для читачів екрана. */}
                    {option.name}
                    {option.qualifier && <span className="max-sm:sr-only">&nbsp;({option.qualifier})</span>}
                  </label>
                ))}
              </div>
            </div>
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
      </Card>

      <Card className="space-y-2.5">
        <h2 className="text-h3">Спробувати без власних файлів</h2>
        <p className="text-small">
          Демо-дані — знеособлені зразки ІНП і розкладу (весняний семестр). Кнопка створить нову сесію й завантажить їх
          так само, як ви завантажили б власні файли. Перевірку даних і запуск аналізу ви виконуєте самі.
        </p>
        <Button type="button" variant="secondary" loading={demo.isPending} onClick={askDemo}>
          Спробувати на демо-даних
        </Button>
        <ErrorNote error={demo.error} />
      </Card>
      <ConfirmDialog
        open={confirmDemo}
        title="Почати демо замість поточної роботи?"
        confirmLabel="Почати демо"
        onConfirm={() => {
          setConfirmDemo(false);
          demo.mutate();
        }}
        onCancel={() => setConfirmDemo(false)}
      >
        У цьому браузері вже є сесія. Демо створить нову, а доступ до поточної в цьому браузері буде втрачено.
      </ConfirmDialog>

      <div className="grid gap-4 md:grid-cols-2 md:gap-6">
        <Card className="space-y-2.5">
          <h2 className="text-h3">Що робить сервіс</h2>
          <ul className="list-disc space-y-2 pl-5 text-small">
            {SERVICE_DOES.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <h3 className="pt-1 text-small font-semibold">Що залишається за вами</h3>
          <ul className="list-disc space-y-2 pl-5 text-small">
            {STUDENT_DOES.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </Card>
        <Card className="space-y-2.5">
          <h2 className="text-h3">Чого сервіс не робить</h2>
          <ul className="list-disc space-y-2 pl-5 text-small">
            {[...SERVICE_DOES_NOT, ...SERVICE_LIMITS].map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p className="flex gap-2 pt-1 text-small font-medium text-info-fg">
            <Icon name="info" className="mt-0.5 shrink-0" />
            <span>
              Поки доступно: {readyLabels(true).join(", ")}. Найближчим часом: {readyLabels(false).join(", ")}.
            </span>
          </p>
        </Card>
      </div>

      <Card>
        <DataPrepGuide />
      </Card>

      {import.meta.env.DEV && <HealthCheck />}
    </div>
  );
}
