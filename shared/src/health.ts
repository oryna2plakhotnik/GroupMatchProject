import { z } from 'zod';

// GET /api/v1/health — перевірка Walking Skeleton (docs/architecture/api.md, розділ 4).
// Не є сесійною операцією, тому відповідь не містить meta.
export const healthDtoSchema = z.object({
  status: z.literal('OK'),
  database: z.literal('CONNECTED'),
});

export const healthResponseSchema = z.object({
  data: healthDtoSchema,
});

export type HealthDTO = z.infer<typeof healthDtoSchema>;
export type HealthResponse = z.infer<typeof healthResponseSchema>;
