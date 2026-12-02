import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { api } from "../api";
import AddDisciplineModal from "../components/AddDisciplineModal";
import { useRequestLeave } from "../components/DirtyFormsProvider";
import DisciplineDetail from "../components/DisciplineDetail";
import ErrorNote from "../components/ErrorNote";
import PlanListConfirm from "../components/PlanListConfirm";
import AnalysisWaiting from "../components/result/AnalysisWaiting";
import RunAnalysisPanel from "../components/RunAnalysisPanel";
import SessionWeekCount from "../components/SessionWeekCount";
import { needsAttention, sortByAttention } from "../lib/attention";
import { disciplineProgress } from "../lib/groupSummary";
import { shouldIntercept } from "../lib/guardedNavigation";
import { isInpReady, readinessView } from "../lib/status";
import { chooseScope } from "../lib/runAnalysis";
import { useInput } from "../lib/useInput";
import { useRunAnalysis } from "../lib/useRunAnalysis";
import Alert from "../ui/Alert";
import { buttonClass } from "../ui/Button";
import Card from "../ui/Card";
import Icon from "../ui/Icon";
import StatusChip from "../ui/StatusChip";
import Stepper from "../ui/Stepper";

type Filter = "attention" | "all";

/** Крок 2: перевірка даних. Перелік дисциплін ІНП обраного семестру з групами й заняттями (US-06, US-09.2). */
export default function CheckPage() {
  const { sessionId, input, refresh } = useInput();
  const navigate = useNavigate();
  // Єдиний захист незбережених змін: вихід зі сторінки (запуск аналізу, «Додати дані») проходить через нього.
  const requestLeave = useRequestLeave();
  const runner = useRunAnalysis();
  const queryClient = useQueryClient();
  // Вибір студента; доки його немає, показуємо «Потребують дій», якщо такі є, інакше всі.
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<unknown>(null);
  const [filterChoice, setFilterChoice] = useState<Filter | null>(null);
  // Початковий режим фіксується за першим відображенням: інакше після виправлення останньої дисципліни, що потребувала
  // дій, режим сам перемкнувся б на «Усі», а ключі карток змінились і всі вони перемонтувались (втрата стану форм).
  const initialFilter = useRef<Filter | null>(null);
  // Знімок «потребують дій» для порядку карток: береться при першому відображенні й при кожній зміні режиму, а не
  // щорендера — інакше виправлена картка перескакувала б вниз під курсором.
  const orderSnapshot = useRef<ReadonlySet<string> | null>(null);

  if (!sessionId) return <Navigate to="/" replace />;
  if (input.isPending) return <p className="text-muted">Завантажуємо дані…</p>;
  if (input.error || !input.data) return <ErrorNote error={input.error} />;

  const { data, meta } = input.data;
  const revision = meta.inputRevision;
  const inpFile = data.files.find((f) => f.sourceType === "INP");
  // Без опрацьованого ІНП перевіряти нічого: повертаємо на крок 1.
  if (!inpFile || !isInpReady(inpFile.status)) return <Navigate to="/add" replace />;

  // Записи розкладу, які не вдалося віднести до жодної дисципліни, не належать жодній картці.
  const orphanRecords = data.unresolvedRecords.filter((r) => r.disciplineId === null);

  const duplicateGroupIds = new Set(
    data.issues.filter((i) => i.code === "UNRESOLVED_DUPLICATE" && i.groupId).map((i) => i.groupId as string),
  );
  const attentionIds = new Set(
    data.disciplines.filter((d) => needsAttention(d, data.issues, data.unresolvedRecords)).map((d) => d.id),
  );
  if (initialFilter.current === null) initialFilter.current = attentionIds.size > 0 ? "attention" : "all";
  if (orderSnapshot.current === null) orderSnapshot.current = attentionIds;
  const filter: Filter = filterChoice ?? initialFilter.current;
  // У режимі «Потребують дій» такі дисципліни йдуть першими, решта лишається нижче (не прихована).
  const shownDisciplines =
    filter === "attention" ? sortByAttention(data.disciplines, orderSnapshot.current) : data.disciplines;
  const { complete: completeCount } = disciplineProgress(data.disciplines);
  const disciplineNames = Object.fromEntries(data.disciplines.map((d) => [d.id, d.name]));

  if (runner.busy) {
    return (
      <div className="mx-auto w-full max-w-[848px] space-y-6">
        <h1 className="sr-only">Виконуємо аналіз</h1>
        <Stepper current={3} />
        <div className="mx-auto w-full max-w-[576px]">
          <AnalysisWaiting phase={runner.phase} elapsedSeconds={runner.elapsedSeconds} />
        </div>
      </div>
    );
  }

  const checkState = async () => {
    // Лише читання (`GET /analysis`); сторінка результату сама повертає сюди, якщо чинного запису немає.
    // Невдала перевірка лишає на `/check` із повідомленням, а не переносить помилку на `/result`.
    if (checking) return;
    setChecking(true);
    setCheckError(null);
    try {
      await queryClient.fetchQuery({ queryKey: ["analysis", sessionId], queryFn: api.getAnalysis, staleTime: 0 });
      navigate("/result");
    } catch (e) {
      setCheckError(e);
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="space-y-6">
      <Stepper current={2} />

      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 space-y-1.5">
          <h1 className="text-h1">Перевірка дисциплін ІНП</h1>
          <p className="text-body text-muted">
          {filter === "attention"
            ? "Спочатку показані дисципліни, які потребують вашої уваги."
            : "Перевірте розпізнані дисципліни. Якщо чогось бракує, додайте групи й заняття вручну."}
          </p>
        </div>

        {data.disciplines.length > 0 && (
          <div role="group" aria-label="Які дисципліни показувати" className="flex flex-wrap gap-2">
            {(
              [
                { value: "attention", label: "Потребують дій", count: attentionIds.size, icon: "alert" },
                { value: "all", label: "Усі дисципліни", count: data.disciplines.length, icon: null },
              ] as const
            ).map((option) => {
              const pressed = filter === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => {
                    orderSnapshot.current = attentionIds;
                    setFilterChoice(option.value);
                  }}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-small font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    pressed
                      ? "border-transparent bg-primary text-on-primary"
                      : "border-line-strong text-ink hover:bg-soft"
                  }`}
                >
                  {option.icon && <Icon name={option.icon} size={14} />}
                  {option.label} ({option.count})
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-7">
          {/* Блоків «Сесія» й «ІНП» у макеті немає: семестр і тижні — у шапці, статус файлу — на кроці 1.
              Лишаємо лише те, що застерігає: попередження опрацювання ІНП і заняття за межами навчальних тижнів. */}
          {inpFile.warnings.length > 0 && (
            <Alert tone="warn" title="Під час опрацювання ІНП є попередження">
              <ul className="mt-1 list-disc pl-[18px]">
                {inpFile.warnings.map((w, i) => (
                  <li key={i}>
                    {w.message}
                    {w.location ? ` (${w.location})` : ""}
                  </li>
                ))}
              </ul>
            </Alert>
          )}
          <SessionWeekCount key={data.period.weekCount} period={data.period} revision={revision} onChanged={refresh} />
          {data.period.effectiveWeekCount > data.period.weekCount && (
            <Alert tone="warn">
              Заняття сягають {data.period.effectiveWeekCount}-го тижня, а навчальних тижнів у семестрі —{" "}
              {data.period.weekCount}.
            </Alert>
          )}

          {orphanRecords.length > 0 && (
            <Alert tone="warn" title="Ці записи розкладу не вдалося віднести до жодної дисципліни ІНП">
              <ul className="mt-1 list-disc pl-[18px]">
                {orphanRecords.map((record) => (
                  <li key={record.id}>
                    {record.message} ({record.location})
                  </li>
                ))}
              </ul>
            </Alert>
          )}

          {data.disciplines.length > 0 && (
            <section aria-label="Дисципліни ІНП" className="space-y-3">
              {filter === "attention" && attentionIds.size === 0 && (
                <Alert tone="ok">Жодна дисципліна не потребує дій.</Alert>
              )}
              <ul className="space-y-3">
                {shownDisciplines.map((d) => (
                  <DisciplineDetail
                    key={d.id}
                    discipline={d}
                    groups={data.groups.filter((g) => g.disciplineId === d.id)}
                    lessons={data.lessons.filter((l) => l.disciplineId === d.id)}
                    candidates={data.mappingCandidates.filter((c) => c.disciplineId === d.id)}
                    courses={data.scheduleCourses}
                    files={data.files}
                    unresolved={data.unresolvedRecords.filter((r) => r.disciplineId === d.id)}
                    duplicateGroupIds={duplicateGroupIds}
                    revision={revision}
                    weekLimit={data.period.effectiveWeekCount}
                    sessionSemester={data.period.semester}
                    mappings={data.mappings}
                    disciplineNames={disciplineNames}
                    onChanged={refresh}
                  />
                ))}
              </ul>
            </section>
          )}

          <AddDisciplineModal revision={revision} onChanged={refresh} />
        </div>

        {/* Закріплена колонка не вище вікна: довгий вміст прокручується всередині, а не зникає за краєм екрана. */}
        <aside className="space-y-4 lg:-m-1 lg:p-1 lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto">
          <Card className="space-y-4" as="section">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-h3">Підсумок повноти</h2>
                {data.disciplines.length > 0 && (
                  <span className="font-mono text-small text-muted">
                    <span className="sr-only">Повні дані: </span>
                    {completeCount} / {data.disciplines.length}
                  </span>
                )}
              </div>
              <div aria-live="polite">
                <StatusChip view={readinessView(data.readiness)} />
              </div>
            </div>
            <PlanListConfirm data={data} revision={revision} onChanged={refresh} />
            <p className="text-small text-muted">
              Аналіз не змінює ваші дані й не використовує особистих побажань. Для дисциплін із неповними даними
              результат матиме часткове покриття: це буде позначено.
            </p>
            <RunAnalysisPanel
              planListConfirmed={data.planListConfirmed}
              scope={chooseScope(data.readiness)}
              busy={runner.busy || checking}
              error={runner.error}
              onRun={(scope) => requestLeave(() => runner.run(scope ?? chooseScope(data.readiness), revision))}
              onCheckState={() => requestLeave(() => void checkState())}
            />
            <ErrorNote error={checkError} />
            <Link
              to="/add"
              onClick={(event) => {
                // Звичайний клік іде через захист незбережених змін; клік зі службовою клавішею відкриває нову вкладку.
                if (!shouldIntercept(event)) return;
                event.preventDefault();
                requestLeave(() => navigate("/add"));
              }}
              className={buttonClass({ variant: "secondary", block: true })}
            >
              <Icon name="arrow-left" />
              Додати дані
            </Link>
          </Card>
        </aside>
      </div>
    </div>
  );
}
