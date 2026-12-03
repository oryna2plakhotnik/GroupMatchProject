import type { ReactNode } from "react";
import type { AnalysisDTO, ChangePackage, ConflictDTO, GroupAnalysis, LessonDTO } from "../api";
import {
  categoryLabel,
  compatibilityView,
  inevitableLabel,
  OVERLAP_KIND_LABELS,
  PLACEMENT_REASON_LABELS,
  PROOF_SCOPE_VIEWS,
  QUALIFICATION_VIEWS,
  PLACEABLE_UNUSABLE_TEXT,
  type LabelContext,
} from "../lib/analysisLabels";
import { disciplineName, formatChange, formatCondition, groupName, overallStatus, type CalendarSource } from "../lib/analysisView";
import { clampWeek, placementIssues } from "../lib/calendarLayout";
import { overlapsForLesson } from "../lib/calendarView";
import { overlapOfPair } from "../lib/forcedConflictsView";
import { DAY_LABELS, GROUP_STATUS_LABELS, LESSON_TYPE_LABELS, SEMESTER_NAMES } from "../lib/labels";
import { REPORT_NOTES, SERVICE_DOES_NOT, SERVICE_LIMITS } from "../lib/serviceScope";
import { MANUAL_VIEW, manuallyEditedView } from "../lib/status";
import { formatWeeks } from "../lib/weeks";

// Статичний вміст звіту (`api.md` §14, `epics/06` §6.5). Лише відображення DTO: категорії, перетини й
// `isInevitable` обчислює backend. Без хуків, подій і UI-примітивів застосунку.

interface Props {
  analysis: AnalysisDTO;
  week: number;
  generatedAt: Date;
}

/** Дата й час; недійсна дата не друкується як «Invalid Date». */
const dateLabel = (value: Date | string | null): string | null => {
  if (value === null) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleString("uk-UA", { dateStyle: "long", timeStyle: "short" });
};

const Chip = ({ tone, children }: { tone?: "ok" | "warn" | "man"; children: ReactNode }) => (
  <span className={tone ? `chip ${tone}` : "chip"}>{children}</span>
);

const timeLabel = (l: LessonDTO) => `${l.startTime ?? "?"}–${l.endTime ?? "?"}`;

export default function ReportDocument({ analysis, week, generatedAt }: Props) {
  const details = analysis.details;
  if (!details) return null;
  const catalog = details.catalog;
  const { period, scope } = details;
  const status = overallStatus(analysis);
  const partial = analysis.coverage === "PARTIAL";
  const semester = SEMESTER_NAMES[period.semester] ?? period.semester;
  const weekCount = Math.max(1, period.effectiveWeekCount);
  const shownWeek = clampWeek(week, weekCount);
  const modeOf = (disciplineId: string): LabelContext["mode"] =>
    details.disciplineAnalysis.find((d) => d.disciplineId === disciplineId)?.classificationMode ?? "GLOBAL";
  const ctxFor = (disciplineId: string): LabelContext => ({ mode: modeOf(disciplineId), coverage: analysis.coverage });
  const source: CalendarSource = {
    kind: "ANALYSIS",
    lessons: catalog.lessons,
    overlaps: details.calendarOverlaps,
    overlapOverviewComplete: details.overlapOverviewComplete,
  };

  const lessonLabel = (id: string) => {
    const l = catalog.lessons.find((x) => x.id === id);
    if (!l) return "невідоме заняття";
    return `${disciplineName(catalog, l.disciplineId)} (${l.groupIds.map((g) => groupName(catalog, g)).join(", ")})`;
  };
  const groupsOfLesson = (l: LessonDTO) => l.groupIds.map((g) => groupName(catalog, g)).join(", ");

  const placed = catalog.lessons.filter(
    (l) => l.calendarPlacement.status === "PLACEABLE" && l.day !== null && l.startTime !== null && l.weeks?.includes(shownWeek),
  );
  const unplaced = catalog.lessons.filter((l) => l.calendarPlacement.status === "UNPLACED");
  // `PLACEABLE`, але без придатних днів/часу/тижнів у межах семестру: у календар не потрапляють, причина — як на /result.
  const inconsistent = placementIssues(catalog.lessons, weekCount);

  const conflictItem = (r: ConflictDTO) => (
    <li key={r.lessonIds.join("|")}>
      {r.lessonIds.map(lessonLabel).join(" ↔ ")} · {DAY_LABELS[r.day]}, {r.overlapStartTime}–{r.overlapEndTime}, тижні:{" "}
      {formatWeeks(r.weeks)}
      <br />
      {inevitableLabel(r.isInevitable, analysis.coverage)} · {PROOF_SCOPE_VIEWS[r.proofScope].label}
      <br />
      <span className="muted">{r.explanation}</span>
    </li>
  );

  const packageBox = (p: ChangePackage) => (
    <div className="box" key={p.id}>
      <p>
        <strong>Приклад перевіреного пакета</strong> — для групи {groupName(catalog, p.targetGroupId)} (
        {disciplineName(catalog, p.targetDisciplineId)}){" "}
        {p.proofScope === "VERIFIED_SUBSET" && <Chip tone="warn">лише для перевіреної частини</Chip>}
        {p.mode === "LOCAL" && <Chip>локально за П-1</Chip>}
      </p>
      <p>Зміни:</p>
      <ul>
        {p.changes.map((c) => (
          <li key={`${c.disciplineId}-${c.fromGroupId}-${c.toGroupId}`}>{formatChange(c, catalog)}</li>
        ))}
      </ul>
      {p.conditions.length > 0 && (
        <>
          <p>За умови, що решта груп — такі:</p>
          <ul>
            {p.conditions.map((c) => (
              <li key={`${c.disciplineId}-${c.groupId}`}>{formatCondition(c, catalog)}</li>
            ))}
          </ul>
        </>
      )}
      <p className="muted">{p.explanation}</p>
      {p.remainingConflicts.length > 0 && (
        <>
          <p>
            <strong>Конфлікти, що лишаються в пакеті</strong>
          </p>
          <ul>{p.remainingConflicts.map(conflictItem)}</ul>
        </>
      )}
    </div>
  );

  const groupItem = (g: GroupAnalysis) => {
    const group = catalog.groups.find((x) => x.id === g.groupId);
    const view = compatibilityView(g.compatibility, ctxFor(g.disciplineId));
    const edited = group ? manuallyEditedView(group.provenance.manuallyEditedFields) : null;
    const single = g.singleReplacement;
    return (
      <li key={g.groupId}>
        <strong>{groupName(catalog, g.groupId)}</strong>{" "}
        {group && <Chip>{GROUP_STATUS_LABELS[group.status] ?? group.status}</Chip>}
        <Chip tone={view.tone === "ok" ? "ok" : view.tone === "warn" ? "warn" : undefined}>{view.label}</Chip>
        {g.replacementType && <Chip>{g.replacementType === "SINGLE" ? "Окрема заміна" : "Пов’язана заміна"}</Chip>}
        {group?.provenance.addedManually && <Chip tone="man">{MANUAL_VIEW.label}</Chip>}
        {edited && <Chip tone="man">{edited.label}</Chip>}
        {single && (
          <div className="box">
            <p>
              <strong>
                Окрема заміна: {groupName(catalog, single.fromGroupId)} → {groupName(catalog, single.toGroupId)}
              </strong>{" "}
              {single.proofScope === "VERIFIED_SUBSET" && <Chip tone="warn">лише для перевіреної частини</Chip>}
            </p>
            {single.conditions.length > 0 && (
              <>
                <p>За умови, що решта груп — такі:</p>
                <ul>
                  {single.conditions.map((c) => (
                    <li key={`${c.disciplineId}-${c.groupId}`}>{formatCondition(c, catalog)}</li>
                  ))}
                </ul>
              </>
            )}
            <p className="muted">{single.explanation}</p>
          </div>
        )}
      </li>
    );
  };

  const days = [1, 2, 3, 4, 5, 6, 7].filter((d) => placed.some((l) => l.day === d));
  const lessonsByDiscipline = catalog.disciplines
    .map((d) => ({ d, lessons: catalog.lessons.filter((l) => l.disciplineId === d.id) }))
    .filter((x) => x.lessons.length > 0);

  return (
    <main>
      <h1>Звіт GroupMatch</h1>
      <p>
        {semester} семестр · {period.effectiveWeekCount} тижнів
        {dateLabel(generatedAt) && <> · Сформовано: {dateLabel(generatedAt)}</>}
        {dateLabel(analysis.calculatedAt) && <> · Аналіз завершено: {dateLabel(analysis.calculatedAt)}</>}
      </p>

      <h2>Межі висновків</h2>
      <div className={`box ${status.tone === "ok" ? "ok" : status.tone === "warn" ? "warn" : "info"}`}>
        <p>
          <strong>{status.title}</strong>
        </p>
        <p>{status.description}</p>
        <p>Покриття: {partial ? "часткове (лише перевірена частина)" : "повне"}</p>
      </div>
      {details.warnings.length > 0 && (
        <ul>
          {details.warnings.map((w) => (
            <li key={`${w.code}-${w.message}`}>{w.message}</li>
          ))}
        </ul>
      )}
      <ul>
        {[...REPORT_NOTES, ...SERVICE_DOES_NOT, ...SERVICE_LIMITS].map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>

      <h2>Дисципліни й групи</h2>
      {details.disciplineAnalysis.map((d) => {
        const ctx = ctxFor(d.disciplineId);
        const q = d.qualification ? QUALIFICATION_VIEWS[d.qualification] : null;
        return (
          <section key={d.disciplineId}>
            <h3>{disciplineName(catalog, d.disciplineId)}</h3>
            <p>
              {d.category && <Chip>{categoryLabel(d.category, ctx)}</Chip>}
              {q && <Chip tone="warn">{q.label}</Chip>}
            </p>
            <p className="muted">
              Знайдено груп: {d.foundGroupCount}
              {d.admissibleGroupCount !== null && <> · Допустимих груп: {d.admissibleGroupCount}</>}
            </p>
            <p>{d.explanation}</p>
            <ul>{details.groupCategories.filter((g) => g.disciplineId === d.disciplineId).map(groupItem)}</ul>
          </section>
        );
      })}

      {details.linkedPackages.length > 0 && (
        <>
          <h2>Перевірені пакети змін</h2>
          {details.linkedPackages.map(packageBox)}
        </>
      )}

      {details.registrationGuide.length > 0 && (
        <>
          <h2>Орієнтири запису</h2>
          <ul>
            {details.registrationGuide.map((h) => (
              <li key={`${h.disciplineId}-${h.groupId ?? ""}-${h.kind}`}>
                {h.message} {h.proofScope === "VERIFIED_SUBSET" && <Chip tone="warn">лише для перевіреної частини</Chip>}
              </li>
            ))}
          </ul>
        </>
      )}

      <h2>Перетини занять</h2>
      {!details.overlapOverviewComplete && <p>Огляд перетинів неповний: відсутність перетину тут не доведена.</p>}
      {details.calendarOverlaps.length === 0 ? (
        <p>Перетинів не знайдено.</p>
      ) : (
        <ul>
          {details.calendarOverlaps.map((o) => (
            <li key={o.lessonIds.join("|")}>
              <strong>
                {lessonLabel(o.lessonIds[0])} ↔ {lessonLabel(o.lessonIds[1])}
              </strong>
              <br />
              {DAY_LABELS[o.day]}, {o.overlapStartTime}–{o.overlapEndTime}, спільні тижні: {formatWeeks(o.weeks)}
              <br />
              {OVERLAP_KIND_LABELS[o.kind]}
              <br />
              {inevitableLabel(o.isInevitable, analysis.coverage)}
              {o.proofScope && ` · ${PROOF_SCOPE_VIEWS[o.proofScope].label}`}
              <br />
              <span className="muted">{o.explanation}</span>
            </li>
          ))}
        </ul>
      )}

      {details.forcedConflicts.length > 0 && (
        <>
          <h2>Неминучий за будь-якої групи</h2>
          <p className="muted">
            Кожна група цих дисциплін перетинається із заняттям, обов’язковим за будь-якого вибору. Окремі пари тут
            мають позначку «Неминучість не встановлено»: кожну з них усувають заміною групи, але заміна створює інший
            перетин. У шапці сторінки «Неминучі: щонайменше N» дорівнює кількості пар «Неминучий» плюс по одній накладці на кожну дисципліну цього розділу: кожна з них гарантує щонайменше одну неминучу накладку, а блоки різних дисциплін не мають спільних пар.
            {analysis.coverage === "PARTIAL" && " Лише для перевіреної частини: неперевірені групи могли б дозволити уникнути накладки."}
          </p>
          {details.forcedConflicts.map((f) => (
            <section key={f.disciplineId}>
              <h3>{disciplineName(catalog, f.disciplineId)}</h3>
              <p>
                <Chip tone={f.proofScope === "VERIFIED_SUBSET" ? "warn" : undefined}>{PROOF_SCOPE_VIEWS[f.proofScope].label}</Chip>
              </p>
              <p>{f.explanation}</p>
              {f.groups.map((g) => (
                <div className="box" key={g.groupId}>
                  <p>
                    <strong>Група {groupName(catalog, g.groupId)}</strong>
                  </p>
                  <ul>
                    {g.overlapLessonIds.map((pair) => {
                      const o = overlapOfPair(details.calendarOverlaps, pair);
                      return (
                        <li key={pair.join("|")}>
                          {pair.map(lessonLabel).join(" ↔ ")}
                          {o && (
                            <>
                              <br />
                              {DAY_LABELS[o.day]}, {o.overlapStartTime}–{o.overlapEndTime}, спільні тижні: {formatWeeks(o.weeks)}
                              <br />
                              {inevitableLabel(o.isInevitable, analysis.coverage)}
                            </>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </section>
          ))}
        </>
      )}

      <h2>
        Календар «Усі заняття» — Тиждень {shownWeek} з {weekCount}
      </h2>
      <p className="muted">
        Показано заняття лише цього тижня; решту тижнів дивіться в переліку нижче. Календар не є особистим планом.
      </p>
      {days.length === 0 && <p>На цьому тижні немає розміщених занять.</p>}
      {days.map((d) => (
        <div className="day" key={d}>
          <h4>{DAY_LABELS[d]}</h4>
          <ul>
            {placed
              .filter((l) => l.day === d)
              .sort((a, b) => (a.startTime ?? "").localeCompare(b.startTime ?? "") || a.id.localeCompare(b.id))
              .map((l) => {
                const overlaps = overlapsForLesson(source, l.id, shownWeek);
                return (
                  <li key={l.id} data-calendar-lesson={l.id} className={overlaps.length > 0 ? "over" : undefined}>
                    {timeLabel(l)} · {disciplineName(catalog, l.disciplineId)} · {LESSON_TYPE_LABELS[l.type ?? ""] ?? "тип не вказано"} ·{" "}
                    {groupsOfLesson(l)}
                    {overlaps.map((o) => (
                      <div key={o.lessonIds.join("|")} className="muted">
                        {OVERLAP_KIND_LABELS[o.kind]}
                      </div>
                    ))}
                  </li>
                );
              })}
          </ul>
        </div>
      ))}

      <h2>Усі заняття груп</h2>
      {lessonsByDiscipline.map(({ d, lessons }) => (
        <section key={d.id}>
          <h3>{d.name}</h3>
          <table>
            <thead>
              <tr>
                <th>Тип</th>
                <th>Групи</th>
                <th>День</th>
                <th>Час</th>
                <th>Тижні</th>
                <th>Аудиторія</th>
                <th>Викладач</th>
              </tr>
            </thead>
            <tbody>
              {lessons.map((l) => (
                <tr key={l.id} id={`lesson-${l.id}`}>
                  <td>{LESSON_TYPE_LABELS[l.type ?? ""] ?? "тип не вказано"}</td>
                  <td>{groupsOfLesson(l)}</td>
                  <td>{l.day ? DAY_LABELS[l.day] : "день не вказано"}</td>
                  <td>{timeLabel(l)}</td>
                  <td>{formatWeeks(l.weeks)}</td>
                  <td>{l.room ?? "—"}</td>
                  <td>{l.teacher ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}

      <h2>Не вдалося розмістити в календарі</h2>
      {unplaced.length === 0 && inconsistent.length === 0 && catalog.unresolvedRecords.length === 0 && <p>Таких записів немає.</p>}
      {(unplaced.length > 0 || inconsistent.length > 0 || catalog.unresolvedRecords.length > 0) && (
        <p className="muted">Невідомі день, час чи тижні не означають проведення щотижня або відсутність занять.</p>
      )}
      <ul>
        {unplaced.map((l) => (
          <li key={l.id}>
            {lessonLabel(l.id)}: {l.calendarPlacement.reasons.map((r) => PLACEMENT_REASON_LABELS[r]).join("; ")}
          </li>
        ))}
        {inconsistent.map((l) => (
          <li key={l.id}>
            {lessonLabel(l.id)}: {PLACEABLE_UNUSABLE_TEXT(weekCount)}
          </li>
        ))}
        {catalog.unresolvedRecords.map((r) => (
          <li key={r.id}>
            {r.message} <span className="muted">({r.location})</span>
          </li>
        ))}
      </ul>

      <h2>Область перевірки</h2>
      <p>
        Невраховані дисципліни:{" "}
        {scope.unaccountedDisciplineIds.length > 0 ? scope.unaccountedDisciplineIds.map((id) => disciplineName(catalog, id)).join(", ") : "немає"}
      </p>
      <p>
        Неперевірені групи:{" "}
        {scope.uncheckedGroupIds.length > 0 ? scope.uncheckedGroupIds.map((id) => groupName(catalog, id)).join(", ") : "немає"}
      </p>
    </main>
  );
}
