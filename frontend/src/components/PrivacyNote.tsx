import Icon from "../ui/Icon";

/**
 * Правила обробки даних до першого завантаження (US-02, НП-7). Згорнуті за замовчуванням, як підказка:
 * студент розгортає, коли потрібно. Нативний <details> дає клавіатуру й `aria-expanded` без зайвого коду.
 */
export default function PrivacyNote() {
  return (
    <details className="group rounded-ctl border border-info-bd bg-info-bg text-[14px] leading-5 text-info-fg">
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-ctl px-4 py-3 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
        <Icon name="lock" size={20} />
        <span className="flex-1">Як обробляються ваші дані</span>
        <Icon name="chevron-down" size={20} className="group-open:rotate-180" />
      </summary>
      <ul className="list-disc space-y-1 pb-3.5 pl-[52px] pr-4">
        <li>
          З ІНП зчитуються лише назви дисциплін, їхні семестри й типи — щоб показати перелік дисциплін обраного
          семестру.
        </li>
        <li>ПІБ, номер заліковки й дата не зчитуються, не зберігаються й не використовуються для підбору.</li>
        <li>Оригінал файлу видаляється одразу після обробки — і за успіху, і за помилки.</li>
        <li>
          Доступ до даних має лише ця сесія браузера, без облікового запису. Дані зберігаються 7 днів після вашої
          останньої дії, після чого доступ до них припиняється, а самі дані видаляються під час планового очищення.
        </li>
        <li>Записатися на дисципліни потрібно самостійно в САЗ: сервіс не знає про вільні місця.</li>
      </ul>
    </details>
  );
}
