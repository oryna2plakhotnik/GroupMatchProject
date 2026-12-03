import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Місце над підвалом у Layout, куди сторінка виносить закріплену нижню панель дій. Панель стоїть поза контейнером
 * контенту (щоб фон і лінія йшли на всю ширину вікна) і прилягає до підвалу. Поза Layout і до монтування — `null`.
 */
export const BottomBarSlotContext = createContext<HTMLElement | null>(null);

/** Виводить дітей у слот нижньої панелі Layout; доки слота немає, нічого не показує. */
export function BottomBarPortal({ children }: { children: ReactNode }) {
  const slot = useContext(BottomBarSlotContext);
  return slot ? createPortal(children, slot) : null;
}
