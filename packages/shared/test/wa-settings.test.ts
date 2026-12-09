/** W-07d 3c-1: what the owner may send for the store's own WhatsApp session, and what comes back. */
import { describe, expect, it } from 'vitest';
import { waSettings, waSettingsBody } from '../src/api';

const body = { sessionId: 'lapak_bu-sri1', apiKey: 'kunci-rahasia-123' };

describe('the request to set a session', () => {
  it('takes a session id and a key', () => {
    expect(waSettingsBody.safeParse(body).success).toBe(true);
  });

  it.each(['', 'a/b', '../x', 'a b', 'a?x=1', 'a#b', 'x'.repeat(65), 'sesi\n1'])('refuses the session id %j, so it cannot shape the server address', (sessionId) => {
    expect(waSettingsBody.safeParse({ ...body, sessionId }).success).toBe(false);
  });

  it.each(['', 'pendek', 'ada spasi di sini', 'x'.repeat(257), 'kunci\nbaris', 'kunci\rbaris', 'kunci\0baris', 'kunciéèrahasia'])('refuses the key %j', (apiKey) => {
    expect(waSettingsBody.safeParse({ ...body, apiKey }).success).toBe(false);
  });

  it('refuses any extra field, such as a server address', () => {
    expect(waSettingsBody.safeParse({ ...body, baseUrl: 'https://evil.example' }).success).toBe(false);
  });
});

describe('the answer', () => {
  it('has no place for the key', () => {
    expect(Object.keys(waSettings.shape).sort()).toEqual(['configured', 'sessionId', 'status', 'testedAt']);
  });

  it('drops a key that someone puts in an answer', () => {
    const parsed = waSettings.parse({ configured: true, sessionId: 's1', status: 'terhubung', testedAt: null, apiKey: 'rahasia-rahasia' });
    expect(JSON.stringify(parsed)).not.toContain('rahasia');
  });

  it('knows only the three statuses, or none before a session is set', () => {
    const base = { configured: true, sessionId: 's1', testedAt: null };
    for (const status of ['belum_diuji', 'terhubung', 'gagal', null]) expect(waSettings.safeParse({ ...base, status }).success).toBe(true);
    expect(waSettings.safeParse({ ...base, status: 'aktif' }).success).toBe(false);
  });
});
