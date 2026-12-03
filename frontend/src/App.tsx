import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./Layout";
import AddDataPage from "./pages/AddDataPage";
import CheckPage from "./pages/CheckPage";
import ResultPage from "./pages/ResultPage";
import StartPage from "./pages/StartPage";

// Лише dev-збірка: у production `import.meta.env.DEV` — false, фікстури не потрапляють у бандл.
const ResultPreviewPage = import.meta.env.DEV ? lazy(() => import("./dev/ResultPreviewPage")) : null;
const ReportPreviewPage = import.meta.env.DEV ? lazy(() => import("./dev/ReportPreviewPage")) : null;

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<StartPage />} />
        {/* Крок 1 — додавання даних, крок 2 — перевірка даних (покроковий індикатор). */}
        <Route path="/add" element={<AddDataPage />} />
        <Route path="/check" element={<CheckPage />} />
        {/* Запуск і очікування аналізу — на /check; /analysis лишено як перенаправлення. Крок «Оцінка» — /result. */}
        <Route path="/analysis" element={<Navigate to="/check" replace />} />
        <Route path="/result" element={<ResultPage />} />
        {/* Окремого кроку «Збереження звіту» немає: звіт завантажується кнопкою на /result, /report лишено як перенаправлення. */}
        <Route path="/report" element={<Navigate to="/result" replace />} />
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
        {ReportPreviewPage && (
          <Route
            path="/dev/report-preview"
            element={
              <Suspense fallback={null}>
                <ReportPreviewPage />
              </Suspense>
            }
          />
        )}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
