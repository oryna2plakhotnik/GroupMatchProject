import { useHealth } from '../api/health';

export function ApiStatus() {
  const { data, error, isPending, refetch, isFetching } = useHealth();

  let text: string;
  let tone: string;
  if (isPending) {
    text = 'Перевірка з’єднання…';
    tone = 'border-slate-300 bg-slate-50 text-slate-700';
  } else if (error) {
    text = `API або БД недоступні: ${error.message}`;
    tone = 'border-red-300 bg-red-50 text-red-800';
  } else {
    text = `API: ${data.data.status} · БД: ${data.data.database}`;
    tone = 'border-emerald-300 bg-emerald-50 text-emerald-800';
  }

  return (
    <div className={`flex items-center justify-between gap-4 rounded-lg border px-4 py-3 text-sm ${tone}`}>
      <span>{text}</span>
      <button
        type="button"
        onClick={() => refetch()}
        disabled={isFetching}
        className="rounded-md border border-current px-3 py-1 disabled:opacity-50"
      >
        Перевірити
      </button>
    </div>
  );
}
