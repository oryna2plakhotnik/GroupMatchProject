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
import { Field, Input } from "../ui/Field";
import Icon from "../ui/Icon";

// Призначення сервісу, а не перелік готових функцій: розклади, аналіз і звіт ще не реалізовані.
const PURPOSE = [
  "Збирати ІНП і розклади в одному місці",
  "Показувати накладки й допустимі альтернативи",
  "Зберігати результат як HTML-звіт",
];
const SEMESTER_OPTIONS = Object.entries(SEMESTER_LABELS).map(([value, label]) => ({ value, label }));
const DOES_NOT = [
  "Не записує на дисципліни: записуєтеся самі в САЗ",
  "Не знає про вільні місця й не прогнозує конкуренцію",
  "Не потребує облікового запису",
];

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

  return (
    <div className="space-y-6">
      <div className="grid gap-x-12 gap-y-7 md:grid-cols-[minmax(0,1fr)_420px] md:py-4">
        <div className="space-y-3 md:col-start-1 md:row-start-1">
          <h1 className="text-[24px] font-semibold leading-8 tracking-tight md:text-[34px] md:leading-[42px]">
            Перевірте накладки між групами до запису в САЗ
          </h1>
          <p className="max-w-[560px] text-body text-muted">
            Додайте свій ІНП і перевірте розпізнані дисципліни. Згодом сервіс об’єднає їх із розкладами, покаже всі
            заняття в одному календарі та пояснить, які групи сумісні й від чого залежать заміни.
          </p>
        </div>

        <Card className="space-y-5 md:col-start-2 md:row-span-2 md:row-start-1">
          <div className="space-y-1">
            <h2 className="text-h2">Почати роботу</h2>
            <p className="text-small text-muted">
              Оберіть семестр, для якого готуєте вибір груп. Обліковий запис не потрібен: робота зберігається в цьому
              браузері 7 днів після останньої дії.
            </p>
          </div>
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
            <Field label="Семестр" htmlFor="semester">
              <Dropdown
                id="semester"
                value={semester}
                options={SEMESTER_OPTIONS}
                onChange={(value) => setSemester(value as Semester)}
                listLabel="Семестр"
              />
            </Field>
            <Field label="Кількість навчальних тижнів" htmlFor="weeks" hint="Необов’язково.">
              <Input
                id="weeks"
                type="number"
                min={1}
                max={30}
                placeholder={`стандартно ${STANDARD_WEEKS_HINT[semester]}`}
                value={weekCount}
                onChange={(e) => setWeekCount(e.target.value)}
              />
            </Field>
            <Button type="submit" block loading={create.isPending}>
              Почати
            </Button>
          </form>
          <ErrorNote error={create.error} />
        </Card>

        <div className="space-y-4 md:col-start-1 md:row-start-2">
          <div className="grid gap-4 md:grid-cols-2">
            <Card className="space-y-2.5">
              <h2 className="text-h3">Для чого призначений сервіс</h2>
              <ul className="space-y-2 text-small">
                {PURPOSE.map((item) => (
                  <li key={item} className="flex gap-2">
                    <Icon name="arrow-right" className="mt-0.5 text-accent" />
                    {item}
                  </li>
                ))}
              </ul>
              <p className="flex gap-2 pt-1 text-small font-medium text-info-fg">
                <Icon name="info" className="mt-0.5" />
                Поки доступно: імпорт ІНП і ручне додавання груп
              </p>
            </Card>
            <Card className="space-y-2.5">
              <h2 className="text-h3">Чого сервіс не робить</h2>
              <ul className="space-y-2 text-small">
                {DOES_NOT.map((item) => (
                  <li key={item} className="flex gap-2">
                    <Icon name="minus-circle" className="mt-0.5 text-accent" />
                    {item}
                  </li>
                ))}
              </ul>
            </Card>
          </div>
          <p className="flex max-w-[560px] items-start gap-2.5 text-small text-muted">
            <Icon name="lock" className="mt-0.5" />
            ПІБ і номер заліковки не зчитуються. Оригінали файлів видаляються одразу після обробки.
          </p>
        </div>
      </div>

      {import.meta.env.DEV && <HealthCheck />}
    </div>
  );
}
