import type { HealthDTO } from '@groupmatch/shared';
import { pingDatabase } from '../repositories/health.repository.js';

// Помилка з'єднання з БД не перехоплюється: її обробляє фінальний error handler (500 INTERNAL_ERROR).
export async function getHealth(): Promise<HealthDTO> {
  await pingDatabase();
  return { status: 'OK', database: 'CONNECTED' };
}
