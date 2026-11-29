import { DATA_PREP } from "../lib/serviceScope";
import Icon from "../ui/Icon";

interface Props {
  /** `true` — згортуваний блок для `/add`; без нього — повний перелік для `/`. Вміст однаковий (US-01). */
  collapsible?: boolean;
}

function Section({ title, lines }: { title: string; lines: readonly string[] }) {
  return (
    <div className="space-y-1">
      <h3 className="text-small font-semibold">{title}</h3>
      <ul className="list-disc space-y-1 pl-5 text-small">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

function Body() {
  return (
    <div className="space-y-4">
      <Section title="Підготуйте" lines={DATA_PREP.items} />
      <Section title="Підтримувана структура" lines={DATA_PREP.structure} />
      <Section title="Не підтримується" lines={DATA_PREP.unsupported} />
      <Section title="Правила вибору" lines={DATA_PREP.rules} />
    </div>
  );
}

/** Довідка «Які файли потрібні» (US-01): без запитів до API, однакова на `/` і `/add`. */
export default function DataPrepGuide({ collapsible = false }: Props) {
  if (!collapsible) {
    return (
      <section className="space-y-3" aria-labelledby="data-prep-title">
        <h2 id="data-prep-title" className="text-h3">
          {DATA_PREP.title}
        </h2>
        <Body />
      </section>
    );
  }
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
