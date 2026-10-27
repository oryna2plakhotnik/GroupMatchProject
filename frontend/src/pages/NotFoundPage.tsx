import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-12 text-slate-900">
      <h1 className="text-2xl font-bold">Сторінку не знайдено</h1>
      <Link to="/" className="mt-4 inline-block text-blue-700 underline">
        На головну
      </Link>
    </main>
  );
}
