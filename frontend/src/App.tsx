import HealthCheck from "./HealthCheck";

// Назви кроків — з docs/requirements.md (User Journey). Крок 4 поза MVP.
const SECTIONS = [
  { title: "Знайомство із сервісом", note: "US-00, US-01" },
  { title: "Додавання плану та розкладів", note: "US-02, US-04, US-05" },
  { title: "Перевірка розпізнаних даних", note: "US-06, US-08, US-09, US-10" },
  { title: "Оцінка запропонованого вибору", note: "Єдиний календар усіх занять, категорії груп, альтернативи" },
  { title: "Уточнення та збереження вибору", note: "Статичний HTML-звіт (US-25)" },
];

export default function App() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <main className="mx-auto max-w-3xl space-y-8 px-4 py-10">
        <header>
          <h1 className="text-4xl font-bold">GroupMatch</h1>
          <p className="mt-2 text-slate-700">
            Сервіс для студентів НаУКМА: об’єднує ІНП і розклади, перевіряє накладки та пояснює сумісні групи
            й залежності між замінами. Запис у САЗ студент виконує самостійно.
          </p>
          <p className="mt-3 inline-block rounded bg-amber-100 px-3 py-1 text-sm text-amber-900">
            Walking Skeleton: працює лише інфраструктурне з’єднання. Функціональність MVP ще не реалізована.
          </p>
        </header>

        <HealthCheck />

        <section>
          <h2 className="mb-3 text-lg font-semibold">Майбутні розділи</h2>
          <ul className="space-y-2">
            {SECTIONS.map((s) => (
              <li key={s.title} className="flex items-start justify-between rounded border border-slate-200 bg-white p-3">
                <div>
                  <div className="font-medium">{s.title}</div>
                  <div className="text-sm text-slate-500">{s.note}</div>
                </div>
                <span className="ml-3 shrink-0 rounded bg-slate-200 px-2 py-0.5 text-xs text-slate-700">
                  Не реалізовано
                </span>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
