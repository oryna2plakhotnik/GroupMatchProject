import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { ErrorResponse } from '@groupmatch/shared';

// Коди та структура — docs/architecture/api.md, розділи 10–11.
function errorBody(code: string, message: string): ErrorResponse {
  return { error: { code, message, details: [] } };
}

export const routeNotFound: RequestHandler = (_req, res) => {
  res.status(404).json(errorBody('ROUTE_NOT_FOUND', 'Невідомий API-шлях.'));
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json(errorBody('INVALID_JSON', 'Некоректний JSON.'));
    return;
  }

  // Повідомлення без stack trace, SQL і секретів у відповіді.
  console.error('Unhandled error:', err instanceof Error ? err.message : err);
  res.status(500).json(errorBody('INTERNAL_ERROR', 'Не вдалося виконати операцію.'));
};
