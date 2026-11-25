import { Link, Navigate } from "react-router-dom";
import DisciplineCard from "../components/DisciplineCard";
import ErrorNote from "../components/ErrorNote";
<<<<<<< HEAD
import PlanListConfirm from "../components/PlanListConfirm";
import { SEMESTER_LABELS } from "../lib/labels";
import { fileStatusView, isInpReady, readinessView } from "../lib/status";
=======
import { isInpReady, readinessView } from "../lib/status";
>>>>>>> origin/main
import { useInput } from "../lib/useInput";
import Alert from "../ui/Alert";
import { buttonClass } from "../ui/Button";
import Card from "../ui/Card";
import Chip from "../ui/Chip";
import Icon from "../ui/Icon";
import StatusChip from "../ui/StatusChip";
import Stepper from "../ui/Stepper";

const NOT_IMPLEMENTED = [
  "Аналіз сумісності й категорії груп",
  "Загальний календар усіх занять",
  "Збереження HTML-звіту",
];

/** Крок 2: перевірка даних. Перелік дисциплін ІНП обраного семестру з групами й заняттями (US-06, US-09.2). */
export default function CheckPage() {
  const { sessionId, input, refresh } = useInput();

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

  const completeCount = data.disciplines.filter((d) => d.dataComplete).length;

  return (
    <div className="space-y-6">
      <Stepper current={2} />

      <div className="space-y-1.5">
        <h1 className="text-h1">Перевірка дисциплін ІНП</h1>
        <p className="text-body text-muted">
          Перевірте розпізнані дисципліни. Якщо чогось бракує, додайте групи й заняття вручну.
        </p>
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
<<<<<<< HEAD
        </Card>
      </section>

      <section className="space-y-3">
        <SectionBar>Підсумок повноти</SectionBar>
        <Card className="space-y-3.5">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3" aria-live="polite">
            <StatusChip view={readinessView(data.readiness)} />
            {data.disciplines.length > 0 && (
              <span>
                Дисциплін: <b>{data.disciplines.length}</b> · з повними даними:{" "}
                <b>{data.disciplines.filter((d) => d.dataComplete).length}</b>
              </span>
            )}
          </div>
          <PlanListConfirm data={data} revision={revision} onChanged={refresh} />
        </Card>
      </section>
=======
          {data.period.effectiveWeekCount > data.period.weekCount && (
            <Alert tone="warn">
              Заняття сягають {data.period.effectiveWeekCount}-го тижня, а навчальних тижнів у семестрі —{" "}
              {data.period.weekCount}.
            </Alert>
          )}
>>>>>>> origin/main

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
            <section aria-label="Дисципліни ІНП">
              <ul className="space-y-3">
                {data.disciplines.map((d) => (
                  <DisciplineCard
                    key={d.id}
                    discipline={d}
                    groups={data.groups.filter((g) => g.disciplineId === d.id)}
                    lessons={data.lessons.filter((l) => l.disciplineId === d.id)}
                    candidates={data.mappingCandidates.filter((c) => c.disciplineId === d.id)}
                    courses={data.scheduleCourses}
                    files={data.files}
                    unresolved={data.unresolvedRecords.filter((r) => r.disciplineId === d.id)}
                    revision={revision}
                    weekLimit={data.period.effectiveWeekCount}
                    onChanged={refresh}
                  />
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* Закріплена колонка не вище вікна: довгий вміст прокручується всередині, а не зникає за краєм екрана. */}
        <aside className="space-y-4 lg:-m-1 lg:p-1 lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto">
          <Card className="space-y-4" as="section">
            <div aria-live="polite" className="space-y-3.5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-h3">Підсумок повноти</h2>
                {data.disciplines.length > 0 && (
                  <span className="font-mono text-small text-muted">
                    <span className="sr-only">Повні дані: </span>
                    {completeCount} / {data.disciplines.length}
                  </span>
                )}
              </div>
              <StatusChip view={readinessView(data.readiness)} />
              {issueCount > 0 && (
                <details className="group border-t border-line pt-3">
                  <summary className="flex cursor-pointer list-none items-center gap-1.5 text-small text-accent hover:underline">
                    <Icon name="chevron-down" className="group-open:rotate-180" />
                    Що потребує дій ({issueCount})
                  </summary>
                  <ul className="mt-2 list-disc space-y-1 pl-9 text-small">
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
            </div>
            <p className="text-small text-muted">
              Аналіз не змінює ваші дані й не використовує особистих побажань. Для дисциплін із неповними даними
              результат матиме часткове покриття: це буде позначено.
            </p>
            <Link to="/analysis" className={buttonClass({ variant: "primary", block: true })}>
              <Icon name="play" />
              Запустити аналіз
            </Link>
            <Link to="/add" className={buttonClass({ variant: "secondary", block: true })}>
              <Icon name="arrow-left" />
              Додати дані
            </Link>
            <p className="flex items-start gap-2 text-small text-muted">
              <Chip tone="neu">Заглушка</Chip>
              Аналіз ще не підключено: кнопка веде на екран очікування, який нічого не обчислює.
            </p>
          </Card>

          <Card dashed className="space-y-2.5">
            <h2 className="text-h3 text-neu-fg">Ще не реалізовано</h2>
            <ul className="list-disc pl-5 text-small text-muted">
              {NOT_IMPLEMENTED.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
<<<<<<< HEAD
          </Alert>
        </section>
      )}

      {data.disciplines.length > 0 && (
        <section className="space-y-3">
          <SectionBar>Дисципліни ІНП · {semesterLabel.toLowerCase()} семестр</SectionBar>
          <ul className="space-y-3">
            {data.disciplines.map((d) => (
              <DisciplineCard
                key={d.id}
                discipline={d}
                groups={data.groups.filter((g) => g.disciplineId === d.id)}
                lessons={data.lessons.filter((l) => l.disciplineId === d.id)}
                candidates={data.mappingCandidates.filter((c) => c.disciplineId === d.id)}
                courses={data.scheduleCourses}
                files={data.files}
                unresolved={data.unresolvedRecords.filter((r) => r.disciplineId === d.id)}
                revision={revision}
                weekLimit={data.period.effectiveWeekCount}
                sessionSemester={data.period.semester}
                onChanged={refresh}
              />
            ))}
          </ul>
        </section>
      )}

      <Card className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <div className="max-w-[640px] space-y-1">
          <h2 className="text-h3">Усе перевірено? Запустіть аналіз</h2>
          <p className="text-small text-muted">
            Аналіз не змінює ваші дані й не використовує особистих побажань. Для дисциплін із неповними даними результат
            матиме часткове покриття: це буде позначено.
          </p>
          <p className="flex items-center gap-2 text-small text-muted">
            <Chip tone="neu">Заглушка</Chip>
            Аналіз ще не підключено: кнопка веде на екран очікування, який нічого не обчислює.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link to="/add" className={buttonClass({ variant: "secondary" })}>
            <Icon name="arrow-left" />
            Додати дані
          </Link>
          <Link to="/analysis" className={buttonClass({ variant: "primary" })}>
            Запустити аналіз
            <Icon name="arrow-right" />
          </Link>
        </div>
      </Card>

      <Card dashed className="space-y-2.5">
        <h2 className="text-h3 text-neu-fg">Ще не реалізовано</h2>
        <ul className="list-disc pl-5 text-small text-muted">
          {NOT_IMPLEMENTED.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Card>
=======
          </Card>
        </aside>
      </div>
>>>>>>> origin/main
    </div>
  );
}
