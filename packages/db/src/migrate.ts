import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb } from './client';

export interface MigrationOptions {
  migrationsFolder?: string;
  /** Receives `RAISE WARNING` messages: data a migration wants a person to check. */
  onWarning?: (message: string) => void;
}

export async function runMigrations(connectionString: string, options: MigrationOptions = {}): Promise<void> {
  const { migrationsFolder = path.resolve(import.meta.dirname, '../migrations'), onWarning = console.warn } = options;
  const { pool, db } = createDb(connectionString);
  pool.on('connect', (client) => client.on('notice', (notice) => {
    if (notice.severity === 'WARNING' && notice.message) onWarning(notice.message);
  }));
  try {
    await migrate(db, { migrationsFolder });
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
