import { Navigate } from "react-router-dom";

/** Старий маршрут кроку «Аналіз»: запуск тепер на `/check`, очікування — там само; результат — `/result`. */
export default function AnalysisPage() {
  return <Navigate to="/check" replace />;
}
