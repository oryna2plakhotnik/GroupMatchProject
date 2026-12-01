import { ApiError, type ReplacementImpactDTO } from "../api";
import { hasLoss } from "./replacementImpact";

/** Що показано студентові в діалозі: файл, наслідки й ревізія даних, за якої їх отримано. */
export interface PendingConfirmation {
  chosen: File;
  impact: ReplacementImpactDTO;
  revision: number;
}

/**
 * Готує діалог підтвердження після 409. Діалог не відкривається, якщо показувати нічого або наслідки вже застаріли:
 * покоління файлу змінилось між запитами (`FILE_GENERATION_CONFLICT`), чи втрат більше немає. У цих випадках дані
 * оновлюються, а студент починає заміну заново.
 */
export function prepareConfirmation(args: {
  chosen: File;
  impact: ReplacementImpactDTO;
  /** Покоління файлу, з яким надіслано перший запит. */
  fileGeneration: number;
  /** Ревізія даних, з якою надіслано перший запит: з нею ж піде підтвердження. */
  revision: number;
}): PendingConfirmation {
  const { chosen, impact, fileGeneration, revision } = args;
  if (impact.generation !== fileGeneration) {
    throw new ApiError("Файл уже змінено. Оновіть сторінку.", 409, "FILE_GENERATION_CONFLICT");
  }
  if (!hasLoss(impact)) {
    throw new ApiError("Залежних правок уже немає. Дані оновлено: спробуйте замінити файл ще раз.");
  }
  return { chosen, impact, revision };
}

/**
 * Параметри підтвердженого запиту: покоління з наслідків і ревізія з моменту їх отримання, а не поточна. Якщо дані
 * змінились, поки діалог був відкритий, сервер відповість 412, а не видалить правки, яких діалог не показував.
 */
export function confirmationRequest(pending: PendingConfirmation): { generation: number; revision: number } {
  return { generation: pending.impact.generation, revision: pending.revision };
}
