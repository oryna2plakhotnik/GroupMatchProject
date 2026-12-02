import type { CalendarOverlapDTO, GroupAnalysis } from "../../api";
import { lessonWhat } from "../../lib/disciplineCardView";
import { avoidanceHints } from "../../lib/overlapHints";
import { DAY_SHORT_LABELS } from "../../lib/labels";
import { formatWeeks } from "../../lib/weeks";
import Card from "../../ui/Card";
import Chip, { type Tone } from "../../ui/Chip";
import type { IconName } from "../../ui/Icon";
import type { Catalog } from "./catalog";

interface Props {
  overlaps: CalendarOverlapDTO[];
  catalog: Catalog;
  /** `groupCategories`: за ними визначаються допустимі групи для підказки «що змінити». */
  groups: GroupAnalysis[];
  overviewComplete: boolean;
  /** Режим категоризації: за `LOCAL` (П-1) довге пояснення з умовами П-1 на сторінці не показується — воно є у звіті. */
  classificationMode: "GLOBAL" | "LOCAL" | "NONE";
}

interface Badge {
  label: string;
  tone: Tone;
  icon: IconName;
}

/**
 * Мітка перетину. Головне розрізнення: чи можна уникнути перетину іншим вибором груп (`isInevitable`).
 * «Неминучий» — лише доведена неминучість; «Можна уникнути» — доведено, що є поєднання без цієї пари; інакше — не встановлено.
 * Альтернативні групи однієї дисципліни й внутрішня накладка — окремі види, не змішуються з перетином між дисциплінами.
 */
function badgeOf(o: CalendarOverlapDTO): Badge {
  if (o.kind === "ALTERNATIVE_GROUPS") return { label: "Альтернативи", tone: "neu", icon: "info" };
  if (o.kind === "INTERNAL_GROUP") return { label: "Накладка в групі", tone: "warn", icon: "alert" };
  if (o.isInevitable === true) return { label: "Неминучий", tone: "err", icon: "alert" };
  if (o.isInevitable === false) return { label: "Можна уникнути", tone: "info", icon: "sliders" };
  return { label: "Не встановлено", tone: "neu", icon: "dashed" };
}

/** Порядок у списку: неминучі, не встановлені, ті, що можна уникнути, решта. */
function rank(o: CalendarOverlapDTO): number {
  if (o.kind !== "CROSS_DISCIPLINE") return o.kind === "INTERNAL_GROUP" ? 0 : 3;
  return o.isInevitable === true ? 0 : o.isInevitable === null ? 1 : 2;
}

/**
 * Перелік перетинів (§6.7) у скороченому вигляді: два заняття, час і мітка «неминучий» / «можна уникнути» / «не встановлено».
 * Лише для «Можна уникнути» додається підказка з групами й (за глобальної категоризації) пояснення з DTO.
 */
export default function OverlapList({ overlaps, catalog, groups, overviewComplete, classificationMode }: Props) {
  const label = (lessonId: string) => {
    const lesson = catalog.lessons.find((l) => l.id === lessonId);
    if (!lesson) return "невідоме заняття";
    const name = catalog.disciplines.find((d) => d.id === lesson.disciplineId)?.name ?? "невідома дисципліна";
    return `${name} (${lessonWhat(lesson, catalog)})`;
  };
  const sorted = [...overlaps].sort((a, b) => rank(a) - rank(b));
  return (
    <Card as="section" className="space-y-3">
      <h2 className="text-h3">Перетини занять</h2>
      {!overviewComplete && <p className="text-small text-warn-fg">Огляд неповний: відсутність перетину не доведена.</p>}
      {sorted.length === 0 ? (
        <p className="text-small">Перетинів не знайдено.</p>
      ) : (
        <ul className="divide-y divide-line text-small">
          {sorted.map((o) => {
            const badge = badgeOf(o);
            return (
              <li key={o.lessonIds.join("|")} className="space-y-1.5 py-3 first:pt-0 last:pb-0">
                <p className="font-semibold">{label(o.lessonIds[0])}</p>
                <p className="font-semibold">↔ {label(o.lessonIds[1])}</p>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                  <span className="text-muted">
                    <span className="font-mono">
                      {DAY_SHORT_LABELS[o.day]} {o.overlapStartTime}–{o.overlapEndTime}
                    </span>
                    {" · "}
                    {o.weeks.length > 0 ? `тижні ${formatWeeks(o.weeks)}` : formatWeeks(o.weeks)}
                    {o.proofScope === "VERIFIED_SUBSET" && " · лише перевірена частина"}
                  </span>
                  <Chip tone={badge.tone} icon={badge.icon}>
                    {badge.label}
                  </Chip>
                </div>
                {o.isInevitable === false && (
                  <>
                    {avoidanceHints(o.lessonIds, catalog, groups).map((h, i) => (
                      <p key={h.disciplineName} className="flex gap-1.5 text-accent">
                        <span aria-hidden="true">{i === 0 ? "→" : "або"}</span>
                        <span className="min-w-0">
                          можна обрати {h.disciplineName}: {h.groupNames.join(", ")}
                        </span>
                      </p>
                    ))}
                    {/* Пояснення з DTO дослівно. За локального П-1 його текст — довгі умови опорного контексту: на сторінці їх немає (є у звіті). */}
                    {classificationMode === "GLOBAL" && <p className="text-muted">{o.explanation}</p>}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
