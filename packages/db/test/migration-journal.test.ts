import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const journal = JSON.parse(readFileSync(new URL('../migrations/meta/_journal.json', import.meta.url), 'utf8')) as {
  entries: { tag: string; when: number }[];
};

/**
 * The migrator runs only what is newer than the last migration applied to the database. An entry stamped earlier than the one
 * before it is skipped on an existing server, while a fresh test database still runs it, so no other test notices.
 */
describe('migration journal', () => {
  it('stamps every migration later than the one before it', () => {
    const late = journal.entries.filter((entry, i) => i > 0 && entry.when <= journal.entries[i - 1]!.when).map((e) => e.tag);
    expect(late).toEqual([]);
  });
});
