import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, ApiError, LOST_SESSION_CODES, sessionStore, type Semester } from "../api";
import ErrorNote from "../components/ErrorNote";
import HealthCheck from "../HealthCheck";
import { SEMESTER_LABELS, STANDARD_WEEKS_HINT } from "../lib/labels";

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
    if (existing.data) navigate("/plan", { replace: true });
    if (existing.error instanceof ApiError && LOST_SESSION_CODES.includes(existing.error.code ?? "")) {
      sessionStore.clear();
      setLostMessage(existing.error.message);
    }
  }, [existing.data, existing.error, navigate]);

  const create = useMutation({
    mutationFn: () => api.createSession(semester, weekCount ? Number(weekCount) : undefined),
    onSuccess: (res) => {
      sessionStore.set(res.data.sessionId);
      navigate("/plan");
    },
  });

  if (storedId && existing.isPending) {
    return <p className="text-slate-600">Відновлюємо вашу роботу…</p>;
  }

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Почати роботу</h2>
        <p className="mt-1 text-sm text-slate-600">
          Оберіть семестр, для якого готуєте вибір груп. Обліковий запис не потрібен: робота зберігається в цьому
          браузері 7 днів після останньої дії.
        </p>
        {lostMessage && (
          <p role="status" className="mt-3 rounded bg-amber-50 p-2 text-sm text-amber-900">
            {lostMessage} Попередню роботу відновити неможливо — почніть нову сесію.
          </p>
        )}
        <form
          className="mt-4 flex flex-wrap items-end gap-4 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate();
          }}
        >
          <label className="flex flex-col">
            Семестр
            <select
              className="rounded border border-slate-300 px-2 py-1"
              value={semester}
              onChange={(e) => setSemester(e.target.value as Semester)}
            >
              {Object.entries(SEMESTER_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col">
            Кількість навчальних тижнів
            <input
              type="number"
              min={1}
              max={30}
              className="w-40 rounded border border-slate-300 px-2 py-1"
              placeholder={`стандартно ${STANDARD_WEEKS_HINT[semester]}`}
              value={weekCount}
              onChange={(e) => setWeekCount(e.target.value)}
            />
          </label>
          <button
            type="submit"
            disabled={create.isPending}
            className="rounded bg-indigo-600 px-4 py-1.5 text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            Почати
          </button>
        </form>
        <ErrorNote error={create.error} />
      </section>

      {import.meta.env.DEV && <HealthCheck />}
    </div>
  );
}
