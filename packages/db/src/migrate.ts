import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb } from './client';

export async function runMigrations(connectionString: string): Promise<void> {
  const { pool, db } = createDb(connectionString);
  try {
    await migrate(db, { migrationsFolder: path.resolve(import.meta.dirname, '../migrations') });
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const url = process.env.DATABASE_MIGRATION_URL;
  if (!url) throw new Error('DATABASE_MIGRATION_URL is not set');
  await runMigrations(url);
  console.log('Migrations applied');
}
