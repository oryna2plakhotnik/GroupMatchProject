// Скелет (етап S): без поведінки. Реалізація — у наступному коміті.
import { createContext, type ReactNode } from "react";

export const DirtyScopeContext = createContext<string>("page");

export function DirtyFormsProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export function useDirtyForm(_state: { dirty: boolean; createdGroups?: number; label: string }): void {}

export function useRequestLeave(): (action: () => void, scope?: string) => void {
  return () => {};
}
