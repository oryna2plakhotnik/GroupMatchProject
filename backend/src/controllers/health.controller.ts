import type { Request, Response } from 'express';
import type { HealthResponse } from '@groupmatch/shared';
import { getHealth } from '../services/health.service.js';

export async function healthController(_req: Request, res: Response): Promise<void> {
  const body: HealthResponse = { data: await getHealth() };
  res.status(200).json(body);
}
