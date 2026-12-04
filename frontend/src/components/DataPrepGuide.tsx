import { DATA_PREP } from "../lib/serviceScope";
import Icon from "../ui/Icon";
import { ACCORDION_BODY, ACCORDION_LIST } from "./accordionStyles";

function Section({ title, lines }: { title: string; lines: readonly string[] }) {
  return (
    <div className="space-y-1">
      <h3 className="text-small font-semibold text-ink">{title}</h3>
      <ul className={ACCORDION_LIST}>
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

function Body() {
  return (
    <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
      <Section title="Підготуйте" lines={DATA_PREP.items} />
      <Section title="Структура розкладу" lines={DATA_PREP.structure} />
      <Section title="Не підтримується" lines={DATA_PREP.unsupported} />
      <Section title="Правила вибору" lines={DATA_PREP.rules} />
    </div>
  );
}

/** Довідка «Які файли потрібні» (US-01): згортуваний блок лише на `/add`, без запитів до API. */
export default function DataPrepGuide() {
  return (
    <details className="group rounded-ctl border border-line bg-card text-ink">
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-ctl px-4 py-3 text-[14px] font-semibold leading-5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
        <Icon name="info" size={18} className="text-muted" />
        <span className="flex-1">{DATA_PREP.title}</span>
        <Icon name="chevron-down" size={20} className="text-muted group-open:rotate-180" />
      </summary>
      <div className={ACCORDION_BODY}>
        <Body />
      </div>
    </details>
  );
}
