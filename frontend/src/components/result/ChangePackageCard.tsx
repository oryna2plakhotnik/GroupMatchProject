import type { ChangePackage } from "../../api";
import { formatChange, formatCondition } from "../../lib/analysisView";
import { inevitableLabel, PROOF_SCOPE_VIEWS, type Coverage } from "../../lib/analysisLabels";
import { formatWeeks } from "../../lib/weeks";
import { DAY_LABELS } from "../../lib/labels";
import type { Catalog } from "./catalog";
import Chip from "../../ui/Chip";

interface Props {
  pkg: ChangePackage;
  catalog: Catalog;
  coverage: Coverage;
}

/** Перевірений пакет змін (§6.5): усі зміни, умови, залишкові конфлікти. Без слів «мінімальний», «єдиний», «неминучий». */
export default function ChangePackageCard({ pkg, catalog, coverage }: Props) {
  const lessonById = new Map(catalog.lessons.map((l) => [l.id, l]));
  return (
    <div className="space-y-2 rounded-ctl border border-line p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-small font-semibold">Приклад перевіреного пакета</p>
        {pkg.proofScope === "VERIFIED_SUBSET" && <Chip tone="warn">лише для перевіреної частини</Chip>}
      </div>
      <p className="text-small">Зміни:</p>
      <ul className="list-disc pl-5 text-small">
        {pkg.changes.map((c) => (
          <li key={`${c.disciplineId}-${c.fromGroupId}-${c.toGroupId}`}>{formatChange(c, catalog)}</li>
        ))}
      </ul>
      {pkg.conditions.length > 0 && (
        <>
          <p className="text-small">За умови, що решта груп — такі:</p>
          <ul className="list-disc pl-5 text-small">
            {pkg.conditions.map((c) => (
              <li key={`${c.disciplineId}-${c.groupId}`}>{formatCondition(c, catalog)}</li>
            ))}
          </ul>
        </>
      )}
      <p className="text-small text-muted">{pkg.explanation}</p>
      {pkg.remainingConflicts.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-small font-semibold">Конфлікти, що лишаються в пакеті</p>
          <ul className="space-y-1.5 text-small">
            {pkg.remainingConflicts.map((r) => (
              <li key={r.lessonIds.join("|")} className="space-y-0.5">
                <p>
                  {r.lessonIds.map((id) => lessonById.get(id)).map((l) => (l ? catalog.disciplines.find((d) => d.id === l.disciplineId)?.name : "?")).join(" ↔ ")}
                  {" · "}
                  {DAY_LABELS[r.day]}, {r.overlapStartTime}–{r.overlapEndTime}, тижні: {formatWeeks(r.weeks)}
                </p>
                <p>
                  {inevitableLabel(r.isInevitable, coverage)} · {PROOF_SCOPE_VIEWS[r.proofScope].label}
                </p>
                <p className="text-muted">{r.explanation}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
