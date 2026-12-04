import { splitFileName } from "../lib/fileName";

interface Props {
  name: string;
  className?: string;
}

/**
 * Назва файлу в рядку. Довга назва не обрізається, а переноситься на кілька рядків (повну назву видно з клавіатури й
 * на тач-пристроях, де `title` недоступний), розширення лишається в кінці. `title` — додатково для миші; повний текст
 * є і в DOM (читачі екрана).
 */
export default function FileName({ name, className = "" }: Props) {
  const { base, ext } = splitFileName(name);
  return (
    <span title={name} className={`flex min-w-0 items-baseline ${className}`.trim()}>
      <span className="min-w-0 [overflow-wrap:anywhere]">{base}</span>
      {ext && <span className="shrink-0">{ext}</span>}
    </span>
  );
}
