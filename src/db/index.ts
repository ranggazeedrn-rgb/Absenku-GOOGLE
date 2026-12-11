import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const databaseUrl = process.env['DATABASE_URL'];
    if (!databaseUrl) {
      throw new Error('DATABASE_URL must be set in environment variables.');
    }
    const isProduction = process.env['NODE_ENV'] === 'production';
    global._postgresPool = new Pool({
      connectionString: databaseUrl,
      max: 10,
      connectionTimeoutMillis: 15000,
      ssl: isProduction ? { rejectUnauthorized: false } : false,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
