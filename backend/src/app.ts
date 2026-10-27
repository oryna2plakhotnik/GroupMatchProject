import cors from 'cors';
import express from 'express';
import { API_PREFIX } from '@groupmatch/shared';
import { env } from './config/env.js';
import { errorHandler, routeNotFound } from './middleware/errors.js';
import { apiRouter } from './routes.js';

export function createApp() {
  const app = express();
  // ETag у контракті має формат "input-<revision>"; автоматичний ETag Express вимкнено.
  app.set('etag', false);
  app.disable('x-powered-by');

  app.use(
    cors({
      origin: env.corsOrigin,
      allowedHeaders: ['Content-Type', 'X-Session-ID', 'If-Match'],
      exposedHeaders: ['ETag'],
    }),
  );
  app.use(express.json());
  app.use(API_PREFIX, (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.use(API_PREFIX, apiRouter);
  app.use(API_PREFIX, routeNotFound);
  app.use(errorHandler);

  return app;
}
