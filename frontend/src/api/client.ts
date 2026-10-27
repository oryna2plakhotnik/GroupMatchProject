import { API_PREFIX, errorResponseSchema } from '@groupmatch/shared';
import type { z } from 'zod';

const apiUrl: string | undefined =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:3000' : undefined);

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function apiGet<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  if (!apiUrl) {
    throw new Error('VITE_API_URL не задано. Див. frontend/.env.example.');
  }

  const response = await fetch(`${apiUrl}${API_PREFIX}${path}`);
  const body: unknown = await response.json();

  if (!response.ok) {
    const parsed = errorResponseSchema.safeParse(body);
    throw parsed.success
      ? new ApiError(response.status, parsed.data.error.code, parsed.data.error.message)
      : new ApiError(response.status, 'UNKNOWN', `HTTP ${response.status}`);
  }

  return schema.parse(body);
}
