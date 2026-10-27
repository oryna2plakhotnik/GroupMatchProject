import { prisma } from '../db/prisma.js';

export async function pingDatabase(): Promise<void> {
  await prisma.$queryRaw`SELECT 1`;
}
