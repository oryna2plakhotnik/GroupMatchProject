import { splitFileName } from "../lib/fileName";

interface Props {
  name: string;
  className?: string;
}

/**
 * Назва файлу в рядку. Від `sm` довга основа обрізається трикрапкою, а розширення завжди видно. Повна назва — у `title`
 * і в тексті DOM (читачі екрана). На вузькому екрані (де `title` недоступний) назва не обрізається, а переноситься.
 */
export default function FileName({ name, className = "" }: Props) {
  const { base, ext } = splitFileName(name);
  return (
    <span title={name} className={`flex min-w-0 items-baseline ${className}`.trim()}>
      <span className="min-w-0 [overflow-wrap:anywhere] sm:truncate">{base}</span>
      {ext && <span className="shrink-0">{ext}</span>}
    </span>
  );
}
