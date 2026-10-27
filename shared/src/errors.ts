import { z } from 'zod';

// docs/architecture/api.md, розділ 10: єдина структура помилок.
export const errorDetailCodeSchema = z.enum([
  'REQUIRED',
  'INVALID_TYPE',
  'INVALID_FORMAT',
  'OUT_OF_RANGE',
  'DUPLICATE',
  'INVALID_REFERENCE',
  'INCONSISTENT_VALUE',
]);

export const errorObjectSchema = z.object({
  code: z.string(),
  message: z.string(),
  details: z.array(
    z.object({
      path: z.string(),
      code: errorDetailCodeSchema,
      message: z.string(),
    }),
  ),
});

export const errorResponseSchema = z.object({
  error: errorObjectSchema,
});

export type ErrorObject = z.infer<typeof errorObjectSchema>;
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
