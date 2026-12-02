import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { type CloseDecision } from "../lib/closeDecision";
import { createDirtyStore, hasUnsaved, leaveDecision, type DirtyStore } from "../lib/dirtyForms";
import { useBusy } from "../lib/useBusy";
import UnsavedChangesDialog from "./UnsavedChangesDialog";

interface DirtyFormsApi {
  store: DirtyStore;
  requestLeave: (action: () => void, scope?: string) => void;
}

const DirtyFormsContext = createContext<DirtyFormsApi | null>(null);

/** Область видимості форми: ідентифікатор модального вікна, всередині якого вона відкрита, інакше "page". */
export const DirtyScopeContext = createContext<string>("page");

type Pending = { action: () => void; decision: Extract<CloseDecision, { kind: "confirm" }>; labels: string[] };

/**
 * Єдиний захист незбережених змін: форми реєструються через `useDirtyForm`, а закриття модального вікна й
 * переходи — через `useRequestLeave`. Без провайдера обидва хуки нічого не роблять, тож ізольовані компоненти
 * працюють як раніше. Незбережена чернетка не зберігається автоматично: зміна даних скидає результат аналізу.
 */
export function DirtyFormsProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createDirtyStore);
  const busy = useBusy();
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const [pending, setPending] = useState<Pending | null>(null);

  const requestLeave = useCallback(
    (action: () => void, scope?: string) => {
      const decision = leaveDecision(store.entries(), scope, busyRef.current);
      if (decision.kind === "close") action();
      else if (decision.kind === "confirm") setPending({ action, decision, labels: decision.labels });
      // «blocked»: триває збереження, кнопки вже aria-disabled; запит не скасувати, тож нічого не робимо.
    },
    [store],
  );

  // Перезавантаження чи закриття вкладки з незбереженими змінами: застереження браузера. Кнопку «Назад» браузера
  // перехопити не можна (BrowserRouter не підтримує блокування переходів), це відоме обмеження.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasUnsaved(store.entries())) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [store]);

  const api = useMemo(() => ({ store, requestLeave }), [store, requestLeave]);

  return (
    <DirtyFormsContext.Provider value={api}>
      {children}
      {pending && (
        <UnsavedChangesDialog
          decision={pending.decision}
          labels={pending.labels}
          onStay={() => setPending(null)}
          onDiscard={() => {
            const { action } = pending;
            setPending(null);
            action();
          }}
        />
      )}
    </DirtyFormsContext.Provider>
  );
}

/** Реєструє форму в реєстрі, поки вона змонтована. Область видимості береться з найближчого модального вікна. */
export function useDirtyForm({
  dirty,
  createdGroups = 0,
  label,
}: {
  dirty: boolean;
  createdGroups?: number;
  label: string;
}): void {
  const api = useContext(DirtyFormsContext);
  const scope = useContext(DirtyScopeContext);
  const id = useId();
  useEffect(() => {
    if (!api) return;
    api.store.set(id, { scope, label, dirty, createdGroups });
    return () => api.store.remove(id);
  }, [api, id, scope, label, dirty, createdGroups]);
}

/** Виконує дію одразу або після підтвердження, якщо в області є незбережені зміни. Без провайдера — одразу. */
export function useRequestLeave(): (action: () => void, scope?: string) => void {
  const api = useContext(DirtyFormsContext);
  return api ? api.requestLeave : (action) => action();
}
