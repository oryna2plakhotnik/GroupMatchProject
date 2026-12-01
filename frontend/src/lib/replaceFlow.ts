import type { Envelope, ReplacementImpactDTO } from "../api";
import { ApiError } from "../api";
import { isReplacementConfirmationRequired } from "./replacementImpact";

export type ReplaceOutcome = { kind: "REPLACED" } | { kind: "CONFIRM"; impact: ReplacementImpactDTO };

interface Deps {
  /** `PUT /files/{id}` із наданим підтвердженням втрати правок (`accept`). */
  replace: (accept: boolean) => Promise<unknown>;
  impact: () => Promise<Envelope<ReplacementImpactDTO>>;
}

/**
 * Один крок заміни файлу без автоповтору: на 409 `REPLACEMENT_CONFIRMATION_REQUIRED` лише запитує наслідки для діалогу.
 * Повторний запит із `accept = true` робить студент явною дією. Інші помилки (412, конфлікт покоління) передаються як є.
 */
export async function attemptReplace({ replace, impact }: Deps, accept: boolean): Promise<ReplaceOutcome> {
  try {
    await replace(accept);
    return { kind: "REPLACED" };
  } catch (error) {
    if (accept || !isReplacementConfirmationRequired(error)) throw error;
    try {
      return { kind: "CONFIRM", impact: (await impact()).data };
    } catch (impactError) {
      // Заміну НЕ виконано: студент має це знати, а не бачити голу помилку запиту наслідків.
      const reason = impactError instanceof ApiError ? impactError.message : "Не вдалося отримати наслідки.";
      throw new ApiError(
        `Заміну не виконано: не вдалося отримати наслідки. ${reason}`,
        impactError instanceof ApiError ? impactError.status : undefined,
        impactError instanceof ApiError ? impactError.code : undefined,
      );
    }
  }
}
