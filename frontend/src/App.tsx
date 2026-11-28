import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./Layout";
import AddDataPage from "./pages/AddDataPage";
import AnalysisPage from "./pages/AnalysisPage";
import CheckPage from "./pages/CheckPage";
import ResultPage from "./pages/ResultPage";
import StartPage from "./pages/StartPage";

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<StartPage />} />
        {/* Крок 1 — додавання даних, крок 2 — перевірка даних (покроковий індикатор). */}
        <Route path="/add" element={<AddDataPage />} />
        <Route path="/check" element={<CheckPage />} />
        {/* Запуск і очікування аналізу — на /check; /analysis лишено як перенаправлення. Крок «Оцінка» — /result. */}
        <Route path="/analysis" element={<AnalysisPage />} />
        <Route path="/result" element={<ResultPage />} />
        {/* Раніше обидва кроки були однією сторінкою /plan. */}
        <Route path="/plan" element={<Navigate to="/check" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
