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

  it('refuses any field it does not know', () => {
    expect(waSettingsBody.safeParse({ ...body, token: 'x' }).success).toBe(false);
    expect(waSettingsBody.safeParse({ ...body, config: {} }).success).toBe(false);
  });

  it('is a Wazap session when no gateway is named, so an older page keeps working', () => {
    expect(waSettingsBody.parse(body)).toEqual({ ...body, provider: 'wazap' });
  });
});

describe('the answer', () => {
  it('has no place for the key', () => {
    expect(Object.keys(waSettings.shape).sort()).toEqual(['baseUrl', 'configured', 'provider', 'sessionId', 'status', 'testedAt', 'timeoutMs']);
  });

  it('drops a key that someone puts in an answer', () => {
    const parsed = waSettings.parse({ configured: true, provider: 'wazap', sessionId: 's1', baseUrl: null, timeoutMs: null, status: 'terhubung', testedAt: null, apiKey: 'rahasia-rahasia' });
    expect(JSON.stringify(parsed)).not.toContain('rahasia');
  });

  it('knows only the three statuses, or none before a session is set', () => {
    const base = { configured: true, provider: 'wazap', sessionId: 's1', baseUrl: null, timeoutMs: null, testedAt: null };
    for (const status of ['belum_diuji', 'terhubung', 'gagal', null]) expect(waSettings.safeParse({ ...base, status }).success).toBe(true);
    expect(waSettings.safeParse({ ...base, status: 'aktif' }).success).toBe(false);
  });
});

describe('the request to set a session on another gateway', () => {
  const star = { provider: 'starsender', apiKey: 'kunci-perangkat-123' };

  it('takes StarSender with only a key, and with an address and a time limit', () => {
    expect(waSettingsBody.safeParse(star).success).toBe(true);
    expect(waSettingsBody.safeParse({ ...star, baseUrl: 'https://api.starsender.online/api', timeoutMs: 20000 }).success).toBe(true);
  });

  it('refuses a session id for StarSender, and none for Wazap', () => {
    expect(waSettingsBody.safeParse({ ...star, sessionId: 'sesi-1' }).success).toBe(false);
    expect(waSettingsBody.safeParse({ provider: 'wazap', apiKey: 'kunci-rahasia-123' }).success).toBe(false);
  });

  it('refuses a gateway that is not on the list, including the platform-only ones', () => {
    for (const provider of ['telegram', 'cloud_api', 'outbox', '']) expect(waSettingsBody.safeParse({ ...star, provider }).success).toBe(false);
  });

  it.each([
    'http://api.contoh.id/api', 'https://localhost/api', 'https://127.0.0.1/api', 'https://169.254.169.254/latest', 'https://10.1.1.1/x',
    'https://api.contoh.id:8443/api', 'https://u:p@api.contoh.id/api', 'https://api.contoh.id/api?x=1', 'file:///etc/passwd', 'bukan alamat',
  ])('refuses the address %j', (baseUrl) => {
    expect(waSettingsBody.safeParse({ ...star, baseUrl }).success).toBe(false);
    expect(waSettingsBody.safeParse({ provider: 'wazap', sessionId: 'sesi-1', apiKey: 'kunci-rahasia-123', baseUrl }).success).toBe(false);
  });

  it.each([999, 60001, 1.5, '15000', -1])('refuses the time limit %j', (timeoutMs) => {
    expect(waSettingsBody.safeParse({ ...star, timeoutMs }).success).toBe(false);
  });

  it('shows the gateway and its settings in the answer, and never the key', () => {
    const answer = waSettings.parse({ configured: true, provider: 'starsender', sessionId: null, baseUrl: 'https://api.starsender.online/api', timeoutMs: 15000, status: 'belum_diuji', testedAt: null });
    expect(answer.provider).toBe('starsender');
    expect(JSON.stringify(answer)).not.toMatch(/apiKey|kunci/i);
  });
});
