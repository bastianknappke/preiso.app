import { Pool } from 'pg';

import { config, hasDatabase } from '../config.js';

let poolInstance: Pool | null = null;

export function getPool(): Pool {
  if (!hasDatabase()) {
    throw new Error('DATABASE_URL ist nicht gesetzt (.env prüfen).');
  }
  if (!poolInstance) {
    poolInstance = new Pool({
      connectionString: config.databaseUrl,
      ssl: config.databaseUrl.includes('localhost') ? undefined : { rejectUnauthorized: false },
      max: process.env.VERCEL ? 3 : 10,
    });
  }
  return poolInstance;
}
