import type { Neighbours } from "../../lib/disciplineList";
import Button from "../../ui/Button";

interface Props {
  nav: Neighbours | null;
  onSelect: (id: string) => void;
}

/**
 * Навігація між дисциплінами знизу панелі деталей: «Попередня», лічильник, «Наступна дисципліна». Неактивні кнопки
 * лишаються в DOM з `aria-disabled`. Не закріплена окремо: глобальна нижня панель дій уже `sticky`, друга смуга
 * перекривала б дані. На вузьких екранах рядок переноситься, а лічильник ховається (він є в згорнутому
 * переліку). Перехід іде через `onSelect` (єдиний захист незбережених змін).
 */
export default function DisciplineNav({ nav, onSelect }: Props) {
  if (!nav) return null;
  return (
    <nav
      aria-label="Навігація між дисциплінами"
      className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-card px-4 py-3"
    >
      <Button
        variant="secondary"
        icon="arrow-left"
        aria-disabled={!nav.previousId || undefined}
        onClick={() => nav.previousId && onSelect(nav.previousId)}
      >
        Попередня
      </Button>
      <span className="hidden text-center text-small text-muted sm:block">{`Дисципліна ${nav.position} з ${nav.total}`}</span>
      <Button
        variant="secondary"
        iconRight="arrow-right"
        aria-disabled={!nav.nextId || undefined}
        onClick={() => nav.nextId && onSelect(nav.nextId)}
      >
        Наступна дисципліна
      </Button>
    </nav>
  );
}
