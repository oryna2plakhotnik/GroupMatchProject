import type { components } from "@groupmatch/shared/src/api";

export type HealthDTO = components["schemas"]["HealthDTO"];

const API_URL = import.meta.env.VITE_API_URL ?? "";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

export async function fetchHealth(): Promise<HealthDTO> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/v1/health`, { cache: "no-store" });
  } catch {
    throw new ApiError("API недоступний (мережева помилка).");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = body?.error;
    throw new ApiError(err?.message ?? `Помилка API (HTTP ${res.status}).`, res.status, err?.code);
  }
  return body as HealthDTO;
}
