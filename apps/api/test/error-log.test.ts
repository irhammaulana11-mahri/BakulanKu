/** Rule 10: a failing query must not write its values (phone numbers, hashes) to the log. */
import { DrizzleQueryError } from 'drizzle-orm';
import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { buildApp, type AppOptions } from '../src/app';

async function logOfFailure(error: Error) {
  let log = '';
  const logStream = new Writable({ write(chunk, _encoding, done) { log += chunk; done(); } });
  const db = { transaction: async () => { throw error; } };
  const app = await buildApp({ logger: true, logStream, services: { db, otp: {} } as unknown as AppOptions['services'] });
  const response = await app.inject('/v1/stores/toko-apa-saja');
  await app.close();
  return { log, response };
}

describe('database errors in the log', { timeout: 30_000 }, () => {
  it('keeps what is needed to debug and drops every value', async () => {
    const cause = Object.assign(new Error('duplicate key value: (+6281234562210)'), {
      code: '23505', constraint: 'pengguna_no_wa', table: 'pengguna', detail: 'Key (no_wa)=(+6281234562210) already exists.',
    });
    const { log, response } = await logOfFailure(
      new DrizzleQueryError('insert into "pengguna" ("no_wa") values ($1)', ['+6281234562210'], cause));
    expect(response.statusCode).toBe(500);
    expect(log).not.toContain('81234562210');
    for (const useful of ['23505', 'pengguna_no_wa', 'insert into', 'error-log.test']) expect(log).toContain(useful);
  });

  it('still logs other errors in full', async () => {
    const { log } = await logOfFailure(new Error('sambungan terputus'));
    expect(log).toContain('sambungan terputus');
  });
});
