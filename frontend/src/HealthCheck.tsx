import { useQuery } from "@tanstack/react-query";
import { fetchHealth } from "./api";

export default function HealthCheck() {
  const { data, error, isFetching, isPending, refetch } = useQuery({
    queryKey: ["health"],
    queryFn: fetchHealth,
    retry: false,
  });

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm" aria-live="polite">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Перевірка зв’язку UI → API → БД</h2>
        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="rounded bg-indigo-600 px-3 py-1.5 text-sm text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          Перевірити знову
        </button>
      </div>

      {isPending && <p className="mt-3 text-slate-600">Перевіряємо з’єднання…</p>}

      {data && (
        <dl className="mt-3 space-y-1 text-sm" data-testid="health-ok">
          <p className="font-medium text-green-700">✔ Зв’язок працює</p>
          <div>API: <b>{data.status}</b></div>
          <div>База даних (PostgreSQL): <b>{data.database}</b></div>
        </dl>
      )}

      {error && (
        <div className="mt-3 text-sm text-red-700" data-testid="health-error">
          <p className="font-medium">✖ Помилка</p>
          <p>{error.message}</p>
        </div>
      )}
    </section>
  );
}
