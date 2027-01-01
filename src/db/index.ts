import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.js';

declare global {
  var _postgresPool: Pool | undefined;
  var _drizzleDb: NodePgDatabase<typeof schema> | undefined;
}

export const createPool = (): Pool => {
  if (!global._postgresPool) {
    const databaseUrl = process.env['DATABASE_URL'];
    const sqlHost = process.env['SQL_HOST'];
    const sqlUser = process.env['SQL_USER'];
    const sqlPassword = process.env['SQL_PASSWORD'];
    const sqlDbName = process.env['SQL_DB_NAME'];

    if (databaseUrl) {
      const isProduction = process.env['NODE_ENV'] === 'production';
      const requiresSsl =
        isProduction ||
        databaseUrl.includes('sslmode=require') ||
        databaseUrl.includes('neon.tech');

      // Verify the server certificate by default. Disabling verification is
      // only honored outside production and only when explicitly requested
      // (local/dev databases with self-signed certificates).
      const allowInsecureSsl =
        process.env['DATABASE_SSL_REJECT_UNAUTHORIZED'] === 'false' &&
        process.env['NODE_ENV'] !== 'production';
      global._postgresPool = new Pool({
        connectionString: databaseUrl,
        max: 8,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 15000,
        ssl: requiresSsl ? { rejectUnauthorized: !allowInsecureSsl } : false,
      });
    } else if (sqlHost && sqlUser && sqlDbName) {
      global._postgresPool = new Pool({
        host: sqlHost,
        user: sqlUser,
        password: sqlPassword,
        database: sqlDbName,
        max: 8,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 15000,
        // Cloud SQL via private IP / unix socket stays plaintext by default;
        // set DATABASE_SSL=true when connecting over a public endpoint.
        // In production SSL is on by default, matching the DATABASE_URL path.
        ssl:
          process.env['DATABASE_SSL'] === 'true' || process.env['NODE_ENV'] === 'production'
            ? {
                rejectUnauthorized:
                  !(
                    process.env['DATABASE_SSL_REJECT_UNAUTHORIZED'] === 'false' &&
                    process.env['NODE_ENV'] !== 'production'
                  ),
              }
            : false,
      });
    } else {
      throw new Error(
        'Database configuration missing: set DATABASE_URL (Neon/Postgres) or SQL_HOST/SQL_USER/SQL_DB_NAME (Cloud SQL).'
      );
    }

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client (handled):', err instanceof Error ? err.message : err);
    });
  }
  return global._postgresPool;
};

function getDb(): NodePgDatabase<typeof schema> {
  if (!global._drizzleDb) {
    global._drizzleDb = drizzle(createPool(), { schema });
  }
  return global._drizzleDb;
}

export const db: NodePgDatabase<typeof schema> = new Proxy({} as NodePgDatabase<typeof schema>, {
  get(_target, prop, receiver) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
});
