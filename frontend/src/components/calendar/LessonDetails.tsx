import type { CalendarOverlapDTO, LessonDTO } from "../../api";
import { OVERLAP_KIND_LABELS, PROOF_SCOPE_VIEWS, compatibilityView, inevitableLabel } from "../../lib/analysisLabels";
import type { CalendarSource } from "../../lib/analysisView";
import {
  disciplineName,
  groupName,
  groupsLabel,
  lessonTimeLabel,
  overlapsForLesson,
  overlapKey,
  type CalendarContext,
} from "../../lib/calendarView";
import { DAY_LABELS, LESSON_TYPE_LABELS } from "../../lib/labels";
import { groupStatusView } from "../../lib/status";
import { formatWeeks } from "../../lib/weeks";
import Button from "../../ui/Button";
import Chip from "../../ui/Chip";
import StatusChip from "../../ui/StatusChip";

interface Props {
  lesson: LessonDTO;
  source: CalendarSource;
  ctx: CalendarContext;
  onFocusGroup: (groupId: string) => void;
  /** Без значення кнопки «Альтернативи дисципліни» немає: на сторінці немає картки, до якої можна перейти. */
  onOpenAlternatives?: (disciplineId: string) => void;
  onClose: () => void;
}

function OverlapItem({ overlap, lessonId, source, ctx }: { overlap: CalendarOverlapDTO; lessonId: string; source: CalendarSource; ctx: CalendarContext }) {
  const other = source.lessons.find((l) => l.id === overlap.lessonIds.find((id) => id !== lessonId));
  const coverage = ctx.labelCtx?.coverage ?? null;
  const toneKind = overlap.kind === "ALTERNATIVE_GROUPS" ? "neu" : "warn";
  return (
    <li className="space-y-1 rounded-ctl border border-line bg-soft px-3 py-2 text-[13px] leading-5">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone={toneKind} icon={toneKind === "warn" ? "alert" : "info"}>
          {OVERLAP_KIND_LABELS[overlap.kind]}
        </Chip>
        <Chip tone={overlap.isInevitable === false ? "info" : overlap.isInevitable === true ? "warn" : "neu"}>
          {inevitableLabel(overlap.isInevitable, coverage)}
        </Chip>
        {overlap.proofScope && (
          <Chip tone={PROOF_SCOPE_VIEWS[overlap.proofScope].tone}>{PROOF_SCOPE_VIEWS[overlap.proofScope].label}</Chip>
        )}
      </div>
      <p>
        З: {other ? `${disciplineName(ctx, other.disciplineId)}, ${groupsLabel(ctx, other)} · ${lessonTimeLabel(other)}` : "заняття не знайдено в каталозі"}
      </p>
      <p className="text-muted">
        Перекриття <span className="font-mono">{overlap.overlapStartTime}–{overlap.overlapEndTime}</span> · спільні тижні {formatWeeks(overlap.weeks)}
        {overlap.jointGroupIds.length > 0 && <> · спільні групи {overlap.jointGroupIds.map((id) => groupName(ctx, id)).join(", ")}</>}
      </p>
      <p>{overlap.explanation}</p>
    </li>
  );
}

/** Картка заняття: дані заняття, статус груп, перетини з `calendarOverlaps` і переходи. Не змінює даних. */
export default function LessonDetails({ lesson, source, ctx, onFocusGroup, onOpenAlternatives, onClose }: Props) {
  const overlaps = overlapsForLesson(source, lesson.id);
  const analysis = source.kind === "ANALYSIS" ? ctx.groupAnalysis : null;
  return (
    <section aria-label="Картка заняття" className="space-y-3 rounded-card border border-line bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-[16px] font-semibold leading-6">
          {disciplineName(ctx, lesson.disciplineId)} · {LESSON_TYPE_LABELS[lesson.type ?? ""] ?? "Тип не визначено"}
        </h3>
        <Button variant="secondary" size="sm" onClick={onClose}>
          Закрити
        </Button>
      </div>
      <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1 text-[13px] leading-5">
        <dt className="text-muted">Групи</dt>
        <dd>
          <ul className="space-y-1">
            {lesson.groupIds.map((id) => {
              const g = ctx.groups.find((x) => x.id === id);
              const a = analysis?.find((x) => x.groupId === id);
              return (
                <li key={id} className="flex flex-wrap items-center gap-2">
                  <span>Гр. {groupName(ctx, id)}</span>
                  {g && <StatusChip view={groupStatusView(g.status)} />}
                  {a && ctx.labelCtx && (
                    <Chip tone={compatibilityView(a.compatibility, ctx.labelCtx).tone}>
                      {compatibilityView(a.compatibility, ctx.labelCtx).label}
                    </Chip>
                  )}
                </li>
              );
            })}
          </ul>
        </dd>
        <dt className="text-muted">День і час</dt>
        <dd className="font-mono">
          {lesson.day ? DAY_LABELS[lesson.day] : "день не вказано"} {lesson.startTime ?? "?"}–{lesson.endTime ?? "?"}
        </dd>
        <dt className="text-muted">Тижні</dt>
        <dd>{formatWeeks(lesson.weeks)}</dd>
        {lesson.room && (
          <>
            <dt className="text-muted">Аудиторія</dt>
            <dd>{lesson.room}</dd>
          </>
        )}
        {lesson.teacher && (
          <>
            <dt className="text-muted">Викладач</dt>
            <dd>{lesson.teacher}</dd>
          </>
        )}
      </dl>

      {source.kind === "ANALYSIS" && (
        <div className="space-y-2">
          <h4 className="text-[14px] font-semibold leading-5">Перетини цього заняття ({overlaps.length})</h4>
          {overlaps.length === 0 ? (
            <p className="text-small text-muted">Для цього заняття немає перетинів у результаті аналізу.</p>
          ) : (
            <ul className="space-y-2">
              {overlaps.map((o) => (
                <OverlapItem key={overlapKey(o)} overlap={o} lessonId={lesson.id} source={source} ctx={ctx} />
              ))}
            </ul>
          )}
          {source.overlapOverviewComplete === false && (
            <p className="text-small text-muted">
              Огляд перетинів не завершено: відсутність пари не доводить відсутності перетину.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {lesson.groupIds.map((id) => (
          <Button key={id} variant="secondary" size="sm" onClick={() => onFocusGroup(id)}>
            Показати групу {lesson.groupIds.length > 1 ? `${groupName(ctx, id)} ` : ""}в календарі
          </Button>
        ))}
        {onOpenAlternatives && (
          <Button variant="secondary" size="sm" onClick={() => onOpenAlternatives(lesson.disciplineId)}>
            Альтернативи дисципліни
          </Button>
        )}
      </div>
    </section>
  );
}
