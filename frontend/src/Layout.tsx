import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { sessionStore } from "./api";
import Button from "./ui/Button";
import ConfirmDialog from "./ui/ConfirmDialog";

const CONTAINER = "mx-auto w-full max-w-[1120px] px-4 md:px-6";

/** Спільний каркас: шапка, контент, підвал. «Нова сесія» доступна на всіх сторінках, крім старту. */
export default function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const showNewSession = location.pathname !== "/" && Boolean(sessionStore.get());

  function startNewSession() {
    setConfirming(false);
    sessionStore.clear();
    queryClient.clear();
    navigate("/", { replace: true });
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex h-14 items-center bg-navy text-white md:h-16">
        <div className={`${CONTAINER} flex items-center justify-between gap-4`}>
          <span className="text-[18px] leading-6 tracking-tight md:text-[20px]">
            Group<b className="font-bold text-brand">Match</b>
          </span>
          {showNewSession && (
            <Button variant="onNavy" onClick={() => setConfirming(true)}>
              Нова сесія
            </Button>
          )}
        </div>
      </header>

      <main className={`${CONTAINER} flex-1 py-6 md:py-10`}>
        <Outlet />
      </main>

      <footer className="bg-footer py-6 text-small text-footer-fg">
        <div className={CONTAINER}>
          GroupMatch — окремий сервіс для студентів НаУКМА, не пов’язаний із САЗ. Записатися на дисципліни потрібно
          самостійно в САЗ.
        </div>
      </footer>

      <ConfirmDialog
        open={confirming}
        title="Почати нову сесію?"
        confirmLabel="Почати нову"
        onConfirm={startNewSession}
        onCancel={() => setConfirming(false)}
      >
        Поточна робота залишиться на сервері, але цей браузер її забуде. Відновити її буде неможливо.
      </ConfirmDialog>
    </div>
  );
}
