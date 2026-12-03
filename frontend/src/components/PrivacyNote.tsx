import Icon from "../ui/Icon";

/**
 * Правила обробки даних (US-02, НП-7). Показується на `/add` постійно, під блоками завантаження; згорнуто за
 * замовчуванням. Нативний <details> дає клавіатуру й `aria-expanded` без зайвого коду.
 */
export default function PrivacyNote() {
  return (
    <details className="group rounded-ctl border border-line bg-card text-ink">
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-ctl px-4 py-3 text-[14px] font-semibold leading-5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
        <Icon name="lock" size={18} className="text-muted" />
        <span className="flex-1">Як обробляються ваші дані</span>
        <Icon name="chevron-down" size={20} className="text-muted group-open:rotate-180" />
      </summary>
      <ul className="list-disc space-y-1.5 pb-4 pl-10 pr-4 text-small text-muted">
        <li>З ІНП зчитуються лише назви, семестри й типи дисциплін для формування переліку обраного семестру.</li>
        <li>ПІБ, номер заліковки й дата не зчитуються, не зберігаються та не використовуються для підбору.</li>
        <li>Оригінали файлів видаляються одразу після обробки, незалежно від результату.</li>
        <li>
          Доступ має лише поточна сесія браузера, без облікового запису. Через 7 днів після останньої дії доступ
          припиняється, а дані видаляються під час планового очищення.
        </li>
      </ul>
    </details>
  );
}
