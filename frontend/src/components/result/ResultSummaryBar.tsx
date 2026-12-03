import type { ReactNode } from "react";
import type { AnalysisDTO } from "../../api";
import { forcedPairKeys, isForcedPair } from "../../lib/forcedConflictsView";
import type { IconName } from "../../ui/Icon";
import Chip, { type Tone } from "../../ui/Chip";

interface Props {
  analysis: AnalysisDTO;
  /** Дії над результатом (кнопка звіту): праворуч у шапці. */
  actions?: ReactNode;
}

interface OutcomeView {
  label: string;
  tone: Tone;
  icon: IconName;
}

/**
 * Короткий висновок про сумісність (`outcome`). За часткових даних відсутність рішення стосується лише перевіреної
 * частини, тому «Сумісного рішення немає» (US-24.1) для PARTIAL не вживається.
 */
function outcomeView(analysis: AnalysisDTO): OutcomeView {
  if (analysis.outcome === "COMPATIBLE_SELECTION_FOUND") return { label: "Сумісний вибір знайдено", tone: "ok", icon: "check-circle" };
  if (analysis.outcome === "NO_COMPATIBLE_SOLUTION") {
    return {
      label: analysis.coverage === "PARTIAL" ? "Немає рішення в перевіреній частині" : "Сумісного рішення немає",
      tone: "warn",
      icon: "alert",
    };
  }
  return { label: "Результат не визначено", tone: "neu", icon: "dashed" };
}

/**
 * Шапка результату у два рядки. Перший: заголовок, мітка висновку («Сумісний вибір знайдено» / «Сумісного рішення немає»)
 * і мітка покриття («Часткове покриття (4 з 6)»). Другий: «Накладки:» і окремі мітки перетинів за неминучістю —
 * «Неминучі», «Можна уникнути», «Не встановлено» (`isInevitable` = true / false / null) і «Накладка в групі». Кожна дисципліна блоку
 * `forcedConflicts` («неминучий за будь-якої групи») дає щонайменше одну неминучу накладку, а блоки різних дисциплін
 * не мають спільних пар, тож «Неминучі» = неминучі пари + дисципліни блоку, зі словом «щонайменше». Пари блоку в
 * переліку мають мітку «Накладка неминуча для дисципліни» і в «Не встановлено» не рахуються.
 * Замінює перелік попереджень; лише подання даних результату. Перетини «альтернативні групи однієї дисципліни» не є
 * конфліктом і не рахуються. Лічильники — пари загального огляду, а не накладки особистого плану студента.
 */
export default function ResultSummaryBar({ analysis, actions }: Props) {
  const details = analysis.details;
  if (!details) return null;
  const total = details.catalog.disciplines.length;
  const included = details.scope.includedDisciplineIds.length;
  const partial = analysis.coverage === "PARTIAL";

  // `FIXED_LECTURES` (дві лекції дисципліни без груп, issue #205) — перетин обов'язкових занять: рахується за
  // `isInevitable` разом із перетинами різних дисциплін.
  const cross = details.calendarOverlaps.filter((o) => o.kind === "CROSS_DISCIPLINE" || o.kind === "FIXED_LECTURES");
  const inevitable = cross.filter((o) => o.isInevitable === true).length;
  const avoidable = cross.filter((o) => o.isInevitable === false).length;
  const internal = details.calendarOverlaps.filter((o) => o.kind === "INTERNAL_GROUP").length;
  // Пари блоку `forcedConflicts` у переліку мають мітку «Накладка неминуча для дисципліни», а не «Не встановлено»:
  // щоб шапка й перелік збігалися, «Не встановлено» їх не рахує. Сама пара не `true`, але в кожній дисципліні блоку
  // хоча б одна накладка неминуча (кожна група має накладку із заняттям, обов'язковим за будь-якого вибору), а пари
  // різних блоків різні: нижня межа неминучих накладок — неминучі пари + дисципліни блоку.
  const forcedKeys = forcedPairKeys(details.forcedConflicts);
  const forcedPairs = cross.filter((o) => o.isInevitable === null && isForcedPair(forcedKeys, o.lessonIds)).length;
  const forcedDisciplines = details.forcedConflicts.length;
  const unknown = cross.filter((o) => o.isInevitable === null).length - forcedPairs;
  const inevitableTotal = inevitable + forcedDisciplines;
  // За PARTIAL `isInevitable = true` — лише `VERIFIED_SUBSET` (пара повністю перевірених дисциплін, #210), а блок доведено
  // лише для перевіреної частини: це видно в мітці. «Щонайменше» — лише коли є блок (нижня межа).
  const inevitableLabel = `${partial ? "Неминучі в перевіреній частині" : "Неминучі"}: ${
    forcedDisciplines === 0 ? "" : "щонайменше "
  }${inevitableTotal}`;
  const any = inevitableTotal + avoidable + unknown + forcedPairs + internal > 0;

  const outcome = outcomeView(analysis);

  return (
    <section
      aria-labelledby="result-summary-h"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-card border border-line bg-card p-4"
    >
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h2 id="result-summary-h" className="text-h2">
            Оцінка сумісності груп
          </h2>
          <Chip tone={outcome.tone} icon={outcome.icon}>
            {outcome.label}
          </Chip>
          <Chip tone={partial ? "warn" : "ok"} icon={partial ? "info" : "check-circle"}>
            {partial ? "Часткове покриття" : "Повне покриття"} ({included} з {total})
          </Chip>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="text-small text-muted">Накладки:</span>
          {inevitableTotal > 0 && (
            <Chip tone="err" icon="alert">
              {inevitableLabel}
            </Chip>
          )}
          {avoidable > 0 && (
            <Chip tone="info" icon="sliders">
              Можна уникнути: {avoidable}
            </Chip>
          )}
          {unknown > 0 && (
            <Chip tone="neu" icon="dashed">
              Не встановлено: {unknown}
            </Chip>
          )}
          {internal > 0 && (
            <Chip tone="warn" icon="alert">
              Накладка в групі: {internal}
            </Chip>
          )}
          {!details.overlapOverviewComplete && (
            <Chip tone="neu" icon="dashed">
              Огляд перетинів неповний
            </Chip>
          )}
          {details.overlapOverviewComplete && !any && (
            <Chip tone="ok" icon="check-circle">
              Перетинів немає
            </Chip>
          )}
        </div>
      </div>
      {actions && <div className="w-full sm:w-auto">{actions}</div>}
    </section>
  );
}
