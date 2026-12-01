import { ApiError } from "../api";
import { uniqueByMessage } from "./errorDetails";

export interface DisciplineFormError {
  /** Повідомлення про назву (`details[].path = /name`): показуються біля поля. */
  nameMessages: string[];
  /** Решта помилки (412, `/type` тощо): загальне повідомлення, поле назви не підсвічується. */
  general: unknown;
}

/** Розподіл помилки `POST /disciplines` між полем назви й загальним повідомленням (рев'ю PR #193). */
export function splitDisciplineFormError(error: unknown): DisciplineFormError {
  if (!error) return { nameMessages: [], general: null };
  if (!(error instanceof ApiError)) return { nameMessages: [], general: error };
  const nameDetails = error.details.filter((d) => d.path === "/name");
  if (nameDetails.length === 0) return { nameMessages: [], general: error };
  const rest = error.details.filter((d) => d.path !== "/name");
  return {
    nameMessages: uniqueByMessage(nameDetails).map((d) => d.message),
    general: rest.length > 0 ? new ApiError(error.message, error.status, error.code, rest) : null,
  };
}
