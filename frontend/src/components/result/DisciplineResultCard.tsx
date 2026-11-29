import type { ChangePackage, DisciplineAnalysis, GroupAnalysis } from "../../api";
import {
  categoryLabel,
  compatibilityView,
  QUALIFICATION_VIEWS,
  type LabelContext,
} from "../../lib/analysisLabels";
import { disciplineName, formatCondition, groupName } from "../../lib/analysisView";
import Card from "../../ui/Card";
import Chip from "../../ui/Chip";
import ChangePackageCard from "./ChangePackageCard";
import type { Catalog } from "./catalog";

interface Props {
  analysis: DisciplineAnalysis;
  groups: GroupAnalysis[];
  packages: ChangePackage[];
  catalog: Catalog;
  coverage: LabelContext["coverage"];
}

/** Категорія дисципліни, стани її груп, окремі заміни й пакети (§6.5). Пояснення — дослівно з DTO. */
export default function DisciplineResultCard({ analysis, groups, packages, catalog, coverage }: Props) {
  const ctx: LabelContext = { mode: analysis.classificationMode, coverage };
  const qualification = analysis.qualification ? QUALIFICATION_VIEWS[analysis.qualification] : null;
  const packageById = new Map(packages.map((p) => [p.id, p]));
  return (
    <Card as="article" id={`discipline-${analysis.disciplineId}`} className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-h3">{disciplineName(catalog, analysis.disciplineId)}</h3>
        {analysis.category && <Chip tone="info">{categoryLabel(analysis.category, ctx)}</Chip>}
        {qualification && <Chip tone={qualification.tone}>{qualification.label}</Chip>}
      </div>
      <p className="text-small text-muted">
        Знайдено груп: {analysis.foundGroupCount}
        {analysis.admissibleGroupCount !== null && <> · Допустимих груп: {analysis.admissibleGroupCount}</>}
      </p>
      <p className="text-small">{analysis.explanation}</p>

      <ul className="space-y-3">
        {groups.map((g) => {
          const view = compatibilityView(g.compatibility, ctx);
          const single = g.singleReplacement;
          return (
            <li key={g.groupId} className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-small">
                <span className="font-semibold">{groupName(catalog, g.groupId)}</span>
                <Chip tone={view.tone}>{view.label}</Chip>
                {g.replacementType && <Chip tone="neu">{g.replacementType === "SINGLE" ? "Окрема заміна" : "Пов’язана заміна"}</Chip>}
              </div>
              {single && (
                <div className="space-y-1 rounded-ctl border border-line p-3 text-small">
                  <p className="font-semibold">
                    Окрема заміна: {groupName(catalog, single.fromGroupId)} → {groupName(catalog, single.toGroupId)}
                  </p>
                  {single.proofScope === "VERIFIED_SUBSET" && <Chip tone="warn">лише для перевіреної частини</Chip>}
                  {single.conditions.length > 0 && (
                    <>
                      <p>За умови, що решта груп — такі:</p>
                      <ul className="list-disc pl-5">
                        {single.conditions.map((c) => (
                          <li key={`${c.disciplineId}-${c.groupId}`}>{formatCondition(c, catalog)}</li>
                        ))}
                      </ul>
                    </>
                  )}
                  <p className="text-muted">{single.explanation}</p>
                </div>
              )}
              {g.packageIds.map((id) => {
                const pkg = packageById.get(id);
                return pkg ? <ChangePackageCard key={id} pkg={pkg} catalog={catalog} coverage={coverage} /> : null;
              })}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
