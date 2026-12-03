import { DATA_PREP } from "../lib/serviceScope";
import Chip from "../ui/Chip";
import Icon, { type IconName } from "../ui/Icon";

function Heading({ icon, title }: { icon: IconName; title: string }) {
  return (
    <h3 className="flex items-center gap-2 text-small font-semibold">
      <Icon name={icon} size={16} className="text-muted" />
      {title}
    </h3>
  );
}

function Lines({ lines }: { lines: readonly string[] }) {
  return (
    <ul className="list-disc space-y-1 pl-10 text-small marker:text-muted">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

function Body() {
  // Єдина сітка 2×2: «Потрібно» й «Не підтримується» в одному рядку, «Структура» й «Правила» — у другому, тож
  // заголовки й тексти під ними вирівняні по горизонталі. На lg права колонка за шириною міток, щоб вони стояли в один рядок.
  return (
    <div className="grid gap-x-8 gap-y-5 md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_auto]">
      <div className="space-y-1.5">
        <Heading icon="file" title="Потрібно" />
        <Lines lines={DATA_PREP.items} />
      </div>
      {/* Мітки по вертикалі посередині висоти тексту сусідньої клітинки «Потрібно». */}
      <div className="flex flex-col gap-1.5">
        <Heading icon="x-circle" title="Не підтримується" />
        <div className="flex flex-1 flex-wrap content-center items-center gap-2 whitespace-nowrap pl-6 lg:flex-nowrap">
          {DATA_PREP.unsupported.map((item) => (
            <Chip key={item} tone="err" icon="x-circle">
              {item}
            </Chip>
          ))}
        </div>
      </div>
      <div className="space-y-1.5">
        <Heading icon="calendar" title="Структура" />
        <Lines lines={DATA_PREP.structure} />
      </div>
      <div className="space-y-1.5">
        <Heading icon="info" title="Правила" />
        <Lines lines={DATA_PREP.rules} />
      </div>
    </div>
  );
}

/** Довідка «Які файли потрібні» (US-01): згортуваний блок на `/add`, без запитів до API. */
export default function DataPrepGuide() {
  return (
    <details className="group rounded-ctl border border-info-bd bg-info-bg text-info-fg">
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-ctl px-4 py-3 text-[14px] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
        <Icon name="info" size={20} />
        <span className="flex-1">{DATA_PREP.title}</span>
        <Icon name="chevron-down" size={20} className="group-open:rotate-180" />
      </summary>
      <div className="px-4 pb-4 text-ink">
        <Body />
      </div>
    </details>
  );
}
