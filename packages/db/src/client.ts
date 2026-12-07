import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema';

export function createDb(connectionString: string) {
  const pool = new pg.Pool({ connectionString, max: 10 });
  return { pool, db: drizzle(pool, { schema }) };
}

export type Database = ReturnType<typeof createDb>['db'];
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/** Refuses to start if the connection would silently bypass Row-Level Security. */
export async function assertRestrictedRole(pool: pg.Pool): Promise<void> {
  const { rows } = await pool.query<{ unsafe: boolean }>(`
    select r.rolsuper or r.rolbypassrls or pg_has_role(current_user, c.relowner, 'member') as unsafe
    from pg_roles r, pg_class c
    where r.rolname = current_user and c.oid = 'public.pesanan'::regclass`);
  if (rows[0]?.unsafe !== false) {
    throw new Error('DATABASE_URL must use a restricted role (member of bakulanku_app), not the table owner');
  }
}
