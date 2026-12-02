import { createContext, useContext, useId, type ReactNode } from "react";
import { useBusy } from "../lib/useBusy";
import Modal from "../ui/Modal";
import { DirtyScopeContext, useRequestLeave } from "./DirtyFormsProvider";

interface ModalControl {
  /** Спроба закрити з урахуванням незбережених змін (кнопка «Скасувати» у формі). */
  requestClose: () => void;
  /** Закрити одразу (після успішного збереження). */
  close: () => void;
}

const ModalControlContext = createContext<ModalControl | null>(null);

/** Керування модальним вікном для форми всередині нього; поза вікном — `null`. */
export function useModalControl(): ModalControl | null {
  return useContext(ModalControlContext);
}

interface Props {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  restoreFocusTo?: () => void;
  children: ReactNode;
}

/**
 * Модальне вікно, що закривається через єдиний захист незбережених змін: Esc, «×», клік по фону й «Скасувати» у
 * формі проходять через `useRequestLeave` в області цього вікна; форми всередині реєструються тут же.
 */
export default function GuardedModal({ open, title, subtitle, onClose, restoreFocusTo, children }: Props) {
  const scope = useId();
  const requestLeave = useRequestLeave();
  const busy = useBusy();
  const requestClose = () => requestLeave(onClose, scope);

  return (
    <Modal
      open={open}
      title={title}
      subtitle={subtitle}
      onRequestClose={requestClose}
      closeBusy={busy}
      restoreFocusTo={restoreFocusTo}
    >
      <DirtyScopeContext.Provider value={scope}>
        <ModalControlContext.Provider value={{ requestClose, close: onClose }}>{children}</ModalControlContext.Provider>
      </DirtyScopeContext.Provider>
    </Modal>
  );
}
