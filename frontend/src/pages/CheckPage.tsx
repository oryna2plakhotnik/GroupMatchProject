import { Link, Navigate } from "react-router-dom";
import DisciplineCard from "../components/DisciplineCard";
import ErrorNote from "../components/ErrorNote";
import { SEMESTER_LABELS } from "../lib/labels";
import { fileStatusView, isInpReady, readinessView } from "../lib/status";
import { useInput } from "../lib/useInput";
import Alert from "../ui/Alert";
import { buttonClass } from "../ui/Button";
import Card, { SectionBar } from "../ui/Card";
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

  const issueCount = data.issues.length;
  // Записи розкладу, які не вдалося віднести до жодної дисципліни, не належать жодній картці.
  const orphanRecords = data.unresolvedRecords.filter((r) => r.disciplineId === null);
  const semesterLabel = SEMESTER_LABELS[data.period.semester];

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
          <section className="space-y-3">
            <SectionBar>Сесія</SectionBar>
            <Card compact>
              <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-3">
                <dl className="flex flex-wrap gap-x-10 gap-y-2">
                  <div>
                    <dt className="text-xs text-muted">Семестр</dt>
                    <dd className="font-semibold">{semesterLabel}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Навчальних тижнів</dt>
                    <dd className="font-semibold">{data.period.weekCount}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Дійсна до</dt>
                    <dd className="font-semibold">{new Date(meta.expiresAt).toLocaleString("uk-UA")}</dd>
                  </div>
                </dl>
                {data.period.effectiveWeekCount > data.period.weekCount && (
                  <Chip tone="warn" icon="alert">
                    Заняття сягають {data.period.effectiveWeekCount}-го тижня
                  </Chip>
                )}
              </div>
            </Card>
          </section>

          <section className="space-y-3">
            <SectionBar>Індивідуальний навчальний план</SectionBar>
            <Card className="space-y-3.5">
              <div className="flex flex-wrap items-center gap-3">
                <Icon name="file" size={20} className="text-accent" />
                <span className="font-mono text-small">{inpFile.filename}</span>
                <StatusChip view={fileStatusView(inpFile.status)} />
              </div>
              {inpFile.warnings.length > 0 && (
                <Alert tone="warn" title="Під час опрацювання є попередження">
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
            </Card>
          </section>

          {orphanRecords.length > 0 && (
            <section className="space-y-3">
              <SectionBar>Записи розкладу без дисципліни</SectionBar>
              <Alert tone="warn" title="Ці записи не вдалося віднести до жодної дисципліни ІНП">
                <ul className="mt-1 list-disc pl-[18px]">
                  {orphanRecords.map((record) => (
                    <li key={record.id}>
                      {record.message} ({record.location})
                    </li>
                  ))}
                </ul>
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
                    onChanged={refresh}
                  />
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6">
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
          </Card>
        </aside>
      </div>
    </div>
  );
}
