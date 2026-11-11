import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { api, ApiError, LOST_SESSION_CODES, sessionStore } from "../api";
import DisciplineCard from "../components/DisciplineCard";
import ErrorNote from "../components/ErrorNote";
import InpUpload from "../components/InpUpload";
import PrivacyNote from "../components/PrivacyNote";
import { READINESS_LABELS, SEMESTER_LABELS } from "../lib/labels";

const NOT_IMPLEMENTED = [
  "Додавання розкладів (XLSX, DOCX) і зіставлення",
  "Аналіз сумісності й категорії груп",
  "Загальний календар усіх занять",
  "Збереження HTML-звіту",
];

/** Перелік дисциплін ІНП обраного семестру з групами й заняттями (US-06, US-09.2). */
export default function PlanPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const sessionId = sessionStore.get();
  const input = useQuery({ queryKey: ["input", sessionId], queryFn: api.getInput, enabled: Boolean(sessionId), retry: false });

  useEffect(() => {
    if (input.error instanceof ApiError && LOST_SESSION_CODES.includes(input.error.code ?? "")) {
      sessionStore.clear();
      navigate("/", { replace: true, state: { lost: input.error.message } });
    }
  }, [input.error, navigate]);

  if (!sessionId) return <Navigate to="/" replace />;
  if (input.isPending) return <p className="text-slate-600">Завантажуємо дані…</p>;
  if (input.error || !input.data) return <ErrorNote error={input.error} />;

  const { data, meta } = input.data;
  const revision = meta.inputRevision;
  // Після будь-якої мутації (успішної чи ні) перечитуємо вхід: ревізія й дані беруться лише з сервера.
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["input", sessionId] });
  const inpFile = data.files.find((f) => f.sourceType === "INP");
  const issueCount = data.issues.length;

  function startNewSession() {
    if (!window.confirm("Почати нову сесію? Поточна робота залишиться на сервері, але цей браузер її забуде.")) return;
    sessionStore.clear();
    queryClient.clear();
    navigate("/", { replace: true });
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <div className="text-sm">
          <p>
            Семестр: <b>{SEMESTER_LABELS[data.period.semester]}</b> · навчальних тижнів: <b>{data.period.weekCount}</b>
            {data.period.effectiveWeekCount > data.period.weekCount && (
              <span className="text-amber-900"> (заняття сягають {data.period.effectiveWeekCount}-го тижня)</span>
            )}
          </p>
          <p className="text-slate-500">Дійсна до {new Date(meta.expiresAt).toLocaleString("uk-UA")}</p>
        </div>
        <button type="button" onClick={startNewSession} className="text-sm text-slate-600 hover:underline">
          Нова сесія
        </button>
      </section>

      {!inpFile && <PrivacyNote />}

      <InpUpload file={inpFile} revision={revision} onChanged={refresh} />

      <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm" aria-live="polite">
        <h2 className="text-lg font-semibold">Підсумок повноти</h2>
        <p className="mt-1 text-sm">
          <b>{READINESS_LABELS[data.readiness]}</b>
          {data.disciplines.length > 0 &&
            ` · дисциплін: ${data.disciplines.length}, з повними даними: ${data.disciplines.filter((d) => d.dataComplete).length}`}
        </p>
        {issueCount > 0 && (
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-slate-700">Що потребує дій ({issueCount})</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {data.issues.map((issue, i) => {
                const discipline = data.disciplines.find((d) => d.id === issue.disciplineId);
                const group = data.groups.find((g) => g.id === issue.groupId);
                return (
                  <li key={i}>
                    {discipline ? `${discipline.name}` : ""}
                    {group ? `, група ${group.name}` : ""}: {issue.message}
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </section>

      {data.disciplines.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">Дисципліни ІНП ({SEMESTER_LABELS[data.period.semester].toLowerCase()} семестр)</h2>
          <ul className="space-y-3">
            {data.disciplines.map((d) => (
              <DisciplineCard
                key={d.id}
                discipline={d}
                groups={data.groups.filter((g) => g.disciplineId === d.id)}
                lessons={data.lessons.filter((l) => l.disciplineId === d.id)}
                revision={revision}
                weekLimit={data.period.effectiveWeekCount}
                onChanged={refresh}
              />
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-600">
        <h2 className="font-semibold text-slate-700">Ще не реалізовано</h2>
        <ul className="mt-2 list-disc pl-5">
          {NOT_IMPLEMENTED.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
