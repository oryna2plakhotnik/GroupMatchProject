import { useMutation } from "@tanstack/react-query";
import {
  api,
  type DisciplineDTO,
  type GroupDTO,
  type InputConfirmedDTO,
  type InputDTO,
  type InputIssue,
} from "../api";
import { currentResult, failedFileLabel } from "../lib/confirmUi";
import { useBusy } from "../lib/useBusy";
import { groupIssues } from "../lib/issues";
import { CONFIRM_LABELS, ISSUE_GROUP_LABELS } from "../lib/labels";
import { readinessView } from "../lib/status";
import Alert from "../ui/Alert";
import Button from "../ui/Button";
import StatusChip from "../ui/StatusChip";
import ErrorNote from "./ErrorNote";
import { groupLabel as displayGroupLabel } from "../lib/groupLabel";

interface Props {
  data: InputDTO;
  revision: number;
  /** Спільна мутація підтвердження, якщо кнопка винесена окремо (нижня панель); інакше компонент створює власну. */
  controller?: ReturnType<typeof usePlanListConfirm>;
  /** Без кнопки підтвердження: лише прогалини й підсумок. */
  hideAction?: boolean;
  /** Оновлення даних сесії; якщо повертає проміс, кнопка чекає на його завершення. */
  onChanged: () => void | Promise<unknown>;
}

const disciplineNameOf = (disciplines: Pick<DisciplineDTO, "id" | "name">[], id: string) =>
  disciplines.find((d) => d.id === id)?.name;

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className="font-semibold">
        {title} ({items.length})
      </p>
      <ul className="mt-1 list-disc space-y-0.5 pl-[18px]">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

interface ResultProps {
  result: InputConfirmedDTO | undefined;
  disciplines: Pick<DisciplineDTO, "id" | "name">[];
  groups: Pick<GroupDTO, "id" | "disciplineId" | "name">[];
}

/**
 * Підсумок підтвердження переліку. Живий регіон (`role="status"`) рендериться завжди, а вміст з'являється всередині:
 * екранний зчитувач озвучує лише зміни в регіоні, який уже був на сторінці.
 */
export function PlanListResult({ result, disciplines, groups }: ResultProps) {
  const disciplineName = (id: string) => disciplineNameOf(disciplines, id);
  const groupLabel = (id: string) => {
    const group = groups.find((g) => g.id === id);
    if (!group) return undefined;
    return `${disciplineName(group.disciplineId) ?? "Дисципліна"}, група ${displayGroupLabel(group)}`;
  };
  // ID, якого немає в поточних даних, пропускаємо: список із відповіді міг застаріти після зміни даних.
  const names = (ids: string[], nameOf: (id: string) => string | undefined) =>
    ids.flatMap((id) => {
      const name = nameOf(id);
      return name === undefined ? [] : [name];
    });

  return (
    <div role="status" className="empty:hidden">
      {result && (
        <Alert tone={result.readiness === "FULL" ? "ok" : "warn"} title="Перелік дисциплін підтверджено">
          <div className="mt-1 space-y-2 text-small">
            <p className="flex flex-wrap items-center gap-2">
              <StatusChip view={readinessView(result.readiness)} />
              {!result.mutation.changed && <span>Перелік уже було підтверджено.</span>}
            </p>
            <List title="Враховано" items={names(result.includedDisciplineIds, disciplineName)} />
            <List title="Не враховано" items={names(result.unaccountedDisciplineIds, disciplineName)} />
            <List title="Неперевірені групи" items={names(result.uncheckedGroupIds, groupLabel)} />
            {result.readiness === "PARTIAL" && <p>{CONFIRM_LABELS.partial}</p>}
          </div>
        </Alert>
      )}
    </div>
  );
}

/** Підтвердження переліку (`POST /input/confirm`): мутація, спільна для кнопки й підсумку, навіть коли вони в різних місцях. */
export function usePlanListConfirm(revision: number, onChanged: () => void | Promise<unknown>) {
  return useMutation({
    mutationFn: () => api.confirmPlanList(revision),
    // Мутація лишається в очікуванні, доки дані не оновлено: наступний запит не піде зі старою ревізією.
    onSuccess: async () => {
      await onChanged();
    },
    onError: onChanged,
  });
}

/**
 * Дія підтвердження переліку (нижня панель). Стан «підтверджено» береться з даних сервера, а не з локального стану:
 * сервер скидає його після змін складу дисциплін. Невизначений семестр дисципліни блокує підтвердження на сервері:
 * кнопка пояснює, що робити.
 */
export function PlanListConfirmButton({
  controller,
  planListConfirmed,
  periodUnconfirmed,
}: {
  controller: ReturnType<typeof usePlanListConfirm>;
  planListConfirmed: boolean;
  periodUnconfirmed: boolean;
}) {
  const busy = useBusy();
  if (planListConfirmed) {
    return <StatusChip view={{ tone: "ok", icon: "check-circle", label: "Перелік підтверджено" }} />;
  }
  return (
    <div className="space-y-1.5">
      <Button icon="check-circle" loading={controller.isPending} busy={busy} onClick={() => controller.mutate()}>
        {CONFIRM_LABELS.planList}
      </Button>
      {periodUnconfirmed && <p className="max-w-[360px] text-small text-muted">{CONFIRM_LABELS.periodHint}</p>}
      <ErrorNote error={controller.error} />
    </div>
  );
}

/**
 * Блок прогалин і підтвердження переліку дисциплін (US-06, US-10 частково; епік 2 §6.3–§6.4).
 * Прогалини — лише серверні `issues` і статуси файлів: фронтенд не обчислює «врахована / неврахована».
 * Переліки врахованого показуються з відповіді `POST /input/confirm`, поки `meta.inputRevision` відповіді збігається з поточною ревізією; після зміни даних чи перезавантаження зникають.
 */
export default function PlanListConfirm({ data, revision, onChanged, controller, hideAction }: Props) {
  const grouped = groupIssues(data.issues);
  const failedFiles = data.files.filter((f) => f.status === "FAILED");

  const busy = useBusy();
  const own = usePlanListConfirm(revision, onChanged);
  const confirm = controller ?? own;

  const disciplineName = (id: string) => disciplineNameOf(data.disciplines, id);
  const issueLine = (issue: InputIssue) => {
    const discipline = issue.disciplineId ? disciplineName(issue.disciplineId) : undefined;
    const group = issue.groupId ? data.groups.find((g) => g.id === issue.groupId) : undefined;
    return `${discipline ?? ""}${group ? `, група ${displayGroupLabel(group)}` : ""}${discipline || group ? ": " : ""}${issue.message}`;
  };
  const sections: { key: string; title: string; lines: string[] }[] = [
    { key: "missing", title: ISSUE_GROUP_LABELS.missingSchedule, lines: grouped.missingSchedule.map(issueLine) },
    { key: "period", title: ISSUE_GROUP_LABELS.periodUnconfirmed, lines: grouped.periodUnconfirmed.map(issueLine) },
    { key: "incomplete", title: ISSUE_GROUP_LABELS.incompleteGroup, lines: grouped.incompleteGroup.map(issueLine) },
    {
      key: "failed",
      title: ISSUE_GROUP_LABELS.failedFiles,
      lines: failedFiles.map(failedFileLabel),
    },
    { key: "other", title: ISSUE_GROUP_LABELS.other, lines: grouped.other.map(issueLine) },
  ].filter((section) => section.lines.length > 0);

  // Підсумок актуальний, лише поки редакція даних збігається з редакцією у відповіді: після зміни даних він зникає.
  const result: InputConfirmedDTO | undefined = currentResult(confirm.data, revision)?.data;

  return (
    <div className="space-y-3.5">
      {sections.length > 0 && (
        <div className="space-y-2.5 border-t border-line pt-3 text-small">
          {sections.map((section) => (
            <List key={section.key} title={section.title} items={section.lines} />
          ))}
        </div>
      )}

      {!hideAction && (
        <div className="space-y-2 border-t border-line pt-3">
          <Button icon="check-circle" loading={confirm.isPending} busy={busy} onClick={() => confirm.mutate()}>
            {CONFIRM_LABELS.planList}
          </Button>
          {grouped.periodUnconfirmed.length > 0 && (
            <p className="text-small text-muted">{CONFIRM_LABELS.periodHint}</p>
          )}
          <ErrorNote error={confirm.error} />
        </div>
      )}

      <PlanListResult result={result} disciplines={data.disciplines} groups={data.groups} />
    </div>
  );
}
