import { existsSync } from 'node:fs';

// Локально значення читаються з backend/.env; на хостингу — зі змінних середовища.
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Змінна середовища ${name} не задана. Див. backend/.env.example.`);
  }
  return value;
}

export const env = {
  databaseUrl: required('DATABASE_URL'),
  port: Number(process.env.PORT ?? 3000),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
};
