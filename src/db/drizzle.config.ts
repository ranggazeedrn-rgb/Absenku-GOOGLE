import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });
dotenv.config();

const databaseUrl = process.env['DATABASE_URL'];
const sqlHost = process.env['SQL_HOST'];
const sqlAdminUser = process.env['SQL_ADMIN_USER'] ?? process.env['SQL_USER'];
const sqlAdminPassword = process.env['SQL_ADMIN_PASSWORD'] ?? process.env['SQL_PASSWORD'];
const sqlDbName = process.env['SQL_DB_NAME'];

const dbCredentials = databaseUrl
  ? { url: databaseUrl }
  : sqlHost && sqlAdminUser && sqlDbName
  ? {
      host: sqlHost,
      user: sqlAdminUser,
      password: sqlAdminPassword,
      database: sqlDbName,
      ssl: false as const,
    }
  : null;

if (!dbCredentials) {
  throw new Error(
    'Database credentials missing: set SQL_HOST/SQL_ADMIN_USER/SQL_DB_NAME (Cloud SQL) or DATABASE_URL (Neon).'
  );
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials,
  verbose: true,
});
