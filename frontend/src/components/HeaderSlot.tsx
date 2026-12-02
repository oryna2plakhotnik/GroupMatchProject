import { createContext, useContext } from "react";

/**
 * Локальне місце в шапці (поруч із плашкою семестру), куди сторінка може винести свою дію. Зараз його використовує
 * лише /check (редагування кількості тижнів). Поза Layout і до монтування шапки значення — `null`.
 */
export const HeaderSlotContext = createContext<HTMLElement | null>(null);

export function useHeaderSlot(): HTMLElement | null {
  return useContext(HeaderSlotContext);
}
