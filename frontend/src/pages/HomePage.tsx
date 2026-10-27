import { ApiStatus } from '../components/ApiStatus';

// Кроки User Journey — docs/architecture/overview.md, розділ 4.
const futureScreens = [
  { step: 1, title: 'Знайомство із сервісом', inMvp: true },
  { step: 2, title: 'Додавання плану та розкладів', inMvp: true },
  { step: 3, title: 'Перевірка розпізнаних даних', inMvp: true },
  { step: 4, title: 'Налаштування умов і побажань', inMvp: false },
  { step: 5, title: 'Оцінка запропонованого вибору', inMvp: true },
  { step: 6, title: 'Уточнення та збереження вибору', inMvp: true },
];

export function HomePage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-12 text-slate-900">
      <h1 className="text-4xl font-bold">GroupMatch</h1>
      <p className="mt-3 text-slate-600">
        Підготовка вибору навчальних груп для студентів НаУКМА: ІНП, розклади, накладки та сумісні групи.
      </p>

      <p className="mt-6 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        Walking Skeleton: це сторінка-заглушка. Функціональність екранів ще не реалізована.
      </p>

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">Стан з’єднання</h2>
        <ApiStatus />
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">Майбутні екрани</h2>
        <ol className="space-y-2">
          {futureScreens.map((screen) => (
            <li
              key={screen.step}
              className={`flex items-center justify-between rounded-lg border px-4 py-3 ${
                screen.inMvp ? 'border-slate-200' : 'border-dashed border-slate-300 text-slate-400'
              }`}
            >
              <span>
                {screen.step}. {screen.title}
              </span>
              <span className="text-xs">{screen.inMvp ? 'Заглушка' : 'Поза MVP'}</span>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
