import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./Layout";
import AddDataPage from "./pages/AddDataPage";
import AnalysisPage from "./pages/AnalysisPage";
import CheckPage from "./pages/CheckPage";
import StartPage from "./pages/StartPage";

// Лише dev-збірка: у production `import.meta.env.DEV` — false, фікстури не потрапляють у бандл.
const ResultPreviewPage = import.meta.env.DEV ? lazy(() => import("./dev/ResultPreviewPage")) : null;

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<StartPage />} />
        {/* Крок 1 — додавання даних, крок 2 — перевірка даних (покроковий індикатор). */}
        <Route path="/add" element={<AddDataPage />} />
        <Route path="/check" element={<CheckPage />} />
        {/* Крок 3 — аналіз: поки заглушка (екран очікування). */}
        <Route path="/analysis" element={<AnalysisPage />} />
        {/* Раніше обидва кроки були однією сторінкою /plan. */}
        <Route path="/plan" element={<Navigate to="/check" replace />} />
        {ResultPreviewPage && (
          <Route
            path="/dev/result-preview"
            element={
              <Suspense fallback={null}>
                <ResultPreviewPage />
              </Suspense>
            }
          />
        )}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
