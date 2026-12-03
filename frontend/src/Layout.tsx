import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { api, sessionStore } from "./api";
import { DirtyFormsProvider, useRequestLeave } from "./components/DirtyFormsProvider";
import { BottomBarSlotContext } from "./components/BottomBarSlot";
import { HeaderSlotContext } from "./components/HeaderSlot";
import { SEMESTER_SHORT_LABELS } from "./lib/labels";
import { mainPadding } from "./lib/mainPadding";
import Button from "./ui/Button";
import ConfirmDialog from "./ui/ConfirmDialog";
import Icon from "./ui/Icon";
import { CONTAINER } from "./ui/container";

/** Спільний каркас: шапка, контент, підвал. «Нова сесія» доступна на всіх сторінках, крім старту. */
function LayoutShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const requestLeave = useRequestLeave();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [barSlot, setBarSlot] = useState<HTMLElement | null>(null);
  const storedId = sessionStore.get();
  const onStart = location.pathname === "/";
  const showNewSession = !onStart && Boolean(storedId);

  // Той самий запит, що й на сторінках кроків (спільний ключ кешу, без додаткового звернення): лише для плашки семестру.
  const input = useQuery({
    queryKey: ["input", storedId],
    queryFn: api.getInput,
    enabled: showNewSession,
    retry: false,
  });
  const period = showNewSession ? input.data?.data.period : undefined;

  function startNewSession() {
    setConfirming(false);
    sessionStore.clear();
    queryClient.clear();
    navigate("/", { replace: true });
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-line bg-navy">
        <div className={`${CONTAINER} flex h-14 items-center justify-between gap-3 md:h-16`}>
          <span className="flex items-center gap-2.5 text-[18px] font-semibold leading-6 tracking-tight md:gap-[10px] md:text-[20px]">
            <img src="/logo.svg" alt="" width={28} height={28} className="shrink-0" />
            GroupMatch
          </span>
          <div className="flex items-center gap-3">
            {period ? (
              <span className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1 text-xs font-medium text-ink">
                <Icon name="calendar" size={14} />
                <span className="md:hidden">
                  {SEMESTER_SHORT_LABELS[period.semester]} · {period.weekCount} тиж.
                </span>
                <span className="hidden md:inline">
                  {SEMESTER_SHORT_LABELS[period.semester]} · {period.weekCount} тижнів
                </span>
                {/* Локальний slot: сторінка (зараз лише /check) виносить сюди редагування кількості тижнів. */}
                <span ref={setSlot} className="inline-flex" />
              </span>
            ) : (
              onStart && (
                <span className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1 text-xs font-medium text-ink">
                  <Icon name="lock" size={14} />
                  <span className="md:hidden">7 днів</span>
                  <span className="hidden md:inline">Анонімна сесія · 7 днів</span>
                </span>
              )
            )}
            {showNewSession && (
              // На mobile — компактна кнопка з іконкою; підпис лишається для читачів екрана.
              <Button
                variant="onNavy"
                // «Нова сесія» знищує незбережені дані: спершу захист, потім звичайне підтвердження.
                onClick={() => requestLeave(() => setConfirming(true))}
                className="w-9 !px-0 md:w-auto md:!px-[18px]"
              >
                <Icon name="plus" className="md:hidden" />
                <span className="sr-only md:not-sr-only">Нова сесія</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className={`${CONTAINER} flex flex-1 flex-col ${mainPadding(onStart)}`}>
        <HeaderSlotContext.Provider value={slot}>
          <BottomBarSlotContext.Provider value={barSlot}>
            <Outlet />
          </BottomBarSlotContext.Provider>
        </HeaderSlotContext.Provider>
      </main>

      {/* Закріплена панель дій сторінки (зараз /check) на всю ширину. Унизу сторінки прилягає до підвалу: коли вона
          є, верхню лінію підвалу прибрано, тож панель і підвал виглядають одним блоком. */}
      <div ref={setBarSlot} className="peer sticky bottom-0 z-10 empty:hidden" />

      <footer className="border-t border-line bg-footer peer-[:not(:empty)]:border-t-0 py-5 text-small text-footer-fg">
        <div className={`${CONTAINER} flex flex-col gap-1 md:flex-row md:items-center md:justify-between`}>
          <span>GroupMatch · Незалежний інструмент для студентів НаУКМА</span>
          <span>Не пов’язаний із системою САЗ</span>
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

/** Каркас у єдиному захисті незбережених змін: форми й модальні вікна на сторінках реєструються в нього. */
export default function Layout() {
  return (
    <DirtyFormsProvider>
      <LayoutShell />
    </DirtyFormsProvider>
  );
}
