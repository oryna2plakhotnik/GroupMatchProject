import { Navigate, Route, Routes } from "react-router-dom";
import PlanPage from "./pages/PlanPage";
import StartPage from "./pages/StartPage";

export default function App() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
        <header>
          <h1 className="text-3xl font-bold">GroupMatch</h1>
          <p className="mt-1 text-slate-700">
            Підготовка вибору навчальних груп за ІНП. Запис у САЗ студент виконує самостійно.
          </p>
        </header>
        <Routes>
          <Route path="/" element={<StartPage />} />
          <Route path="/plan" element={<PlanPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}
