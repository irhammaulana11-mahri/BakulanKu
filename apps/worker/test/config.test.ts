/** W-07d stage 3x-0: the worker may log in to the database as its own role. */
import { describe, expect, it } from 'vitest';
import { databaseUrl, loadConfig } from '../src/config';

const base = { DATABASE_URL: 'postgres://bakulanku_api:x@localhost:5432/bakulanku', WA_PROVIDER: 'outbox' };

describe('which database address the worker uses', () => {
  it('uses WORKER_DATABASE_URL when it is set, so the worker logs in as its own role', () => {
    const config = loadConfig({ ...base, WORKER_DATABASE_URL: 'postgres://bakulanku_worker:y@localhost:5432/bakulanku' });
    expect(databaseUrl(config)).toBe('postgres://bakulanku_worker:y@localhost:5432/bakulanku');
  });

  it('falls back to DATABASE_URL, so development with one role keeps working', () => {
    expect(databaseUrl(loadConfig(base))).toBe(base.DATABASE_URL);
    expect(databaseUrl(loadConfig({ ...base, WORKER_DATABASE_URL: '' }))).toBe(base.DATABASE_URL);
  });

  it('refuses an address that is not a URL', () => {
    expect(() => loadConfig({ ...base, WORKER_DATABASE_URL: 'bukan url' })).toThrow();
  });
});
