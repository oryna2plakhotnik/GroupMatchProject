import { useQuery } from "@tanstack/react-query";
import { fetchHealth } from "./api";
import Alert from "./ui/Alert";
import Button from "./ui/Button";
import Card from "./ui/Card";

/** Лише для розробки: перевірка зв'язку UI → API → БД. */
export default function HealthCheck() {
  const { data, error, isFetching, isPending, refetch } = useQuery({
    queryKey: ["health"],
    queryFn: fetchHealth,
    retry: false,
  });

  return (
    <Card dashed className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-h3">Перевірка зв’язку UI → API → БД (dev)</h2>
        <Button variant="secondary" size="sm" onClick={() => refetch()} disabled={isFetching}>
          Перевірити знову
        </Button>
      </div>

      <div aria-live="polite" className="space-y-3">
      {isPending && <p className="text-small text-muted">Перевіряємо з’єднання…</p>}

      {data && (
        <div data-testid="health-ok">
          <Alert tone="ok" title="Зв’язок працює">
            <p>API: <b>{data.status}</b></p>
            <p>База даних (PostgreSQL): <b>{data.database}</b></p>
          </Alert>
        </div>
      )}

      {error && (
        <div data-testid="health-error">
          <Alert tone="err" title="Помилка">
            {error.message}
          </Alert>
        </div>
      )}
      </div>
    </Card>
  );
}
