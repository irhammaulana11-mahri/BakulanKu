import { describe, expect, it } from 'vitest';
import { emptyWaForm, testFinished, waBody, waFormOf, WA_PROVIDER_OPTIONS, WA_STATUS_EXPLANATION, WA_STATUS_LABEL, type WaSettings } from '@/lib/store/wa-settings';

const form = { ...emptyWaForm, sessionId: 'lapak_bu-sri', apiKey: 'kunci-rahasia-123' };
const settings = (extra: Partial<WaSettings> = {}): WaSettings => ({ configured: true, provider: 'wazap', sessionId: 's1', baseUrl: null, timeoutMs: null, status: 'belum_diuji', testedAt: null, ...extra });

describe('waBody', () => {
  it('trims and accepts a good session', () => {
    // Nothing but what was filled in goes out: no address and no time limit means the server's own.
    expect(waBody({ ...form, sessionId: '  lapak_bu-sri ', apiKey: ' kunci-rahasia-123 ' })).toEqual({ body: { provider: 'wazap', sessionId: 'lapak_bu-sri', apiKey: 'kunci-rahasia-123' } });
  });

  it.each([
    [{ ...form, sessionId: '' }, 'Isi ID sesi'],
    [{ ...form, sessionId: 'a/b' }, 'hanya boleh huruf'],
    [{ ...form, sessionId: 'a b' }, 'hanya boleh huruf'],
    [{ ...form, sessionId: 'x'.repeat(65) }, 'terlalu panjang'],
    [{ ...form, apiKey: '' }, 'Isi kunci API'],
    [{ ...form, apiKey: 'ada spasi di sini' }, 'tidak boleh ada spasi'],
    [{ ...form, apiKey: 'pendek' }, 'terlalu pendek'],
    [{ ...form, apiKey: 'x'.repeat(257) }, 'terlalu panjang'],
  ])('refuses %j and says why', (input, message) => {
    const result = waBody(input);
    expect('error' in result && result.error).toContain(message);
  });
});

describe('a session on another gateway', () => {
  const star = { ...emptyWaForm, provider: 'starsender' as const, apiKey: 'kunci-perangkat-123' };

  it('needs only a key, and sends no session id even if one was typed before switching', () => {
    expect(waBody(star)).toEqual({ body: { provider: 'starsender', apiKey: 'kunci-perangkat-123' } });
    expect(waBody({ ...star, sessionId: 'sisa-dari-wazap' })).toEqual({ body: { provider: 'starsender', apiKey: 'kunci-perangkat-123' } });
  });

  it('sends the address and the time limit when they are given, the limit in milliseconds', () => {
    expect(waBody({ ...star, baseUrl: ' https://api.contoh.id/api ', seconds: '20' })).toEqual({
      body: { provider: 'starsender', baseUrl: 'https://api.contoh.id/api', timeoutMs: 20000, apiKey: 'kunci-perangkat-123' },
    });
    expect(waBody({ ...form, baseUrl: 'https://wazap.toko.example/api/v1' })).toEqual({
      body: { provider: 'wazap', sessionId: 'lapak_bu-sri', baseUrl: 'https://wazap.toko.example/api/v1', apiKey: 'kunci-rahasia-123' },
    });
  });

  it.each([
    'http://api.contoh.id/api', 'https://localhost/api', 'https://127.0.0.1/api', 'https://10.0.0.5/api', 'https://169.254.169.254/x',
    'https://api.contoh.id:8443/api', 'https://u:p@api.contoh.id/api', 'bukan alamat',
  ])('refuses the address %j before anything is sent', (baseUrl) => {
    const result = waBody({ ...star, baseUrl });
    expect('error' in result && result.error).toContain('Alamat API');
  });

  it.each(['0', '61', '-3', 'abc', '1e3x'])('refuses the time limit %j', (seconds) => {
    const result = waBody({ ...star, seconds });
    expect('error' in result && result.error).toContain('Batas waktu');
  });

  it('offers exactly the gateways of the shared list', () => {
    expect(WA_PROVIDER_OPTIONS.map((option) => option.value)).toEqual(['wazap', 'starsender', 'fonnte', 'watzap']);
  });
});

describe('the form for a session that exists', () => {
  it('starts with what is stored and an empty key, which has to be typed again', () => {
    expect(waFormOf(settings({ sessionId: 'lapak-1' }))).toEqual({ provider: 'wazap', sessionId: 'lapak-1', baseUrl: '', seconds: '', apiKey: '' });
    expect(waFormOf(settings({ provider: 'starsender', sessionId: null, baseUrl: 'https://api.contoh.id/api', timeoutMs: 20000 })))
      .toEqual({ provider: 'starsender', sessionId: '', baseUrl: 'https://api.contoh.id/api', seconds: '20', apiKey: '' });
  });
});

describe('statuses', () => {
  it('have a label and an honest explanation each, and none promises more than the status means', () => {
    for (const status of ['belum_diuji', 'terhubung', 'gagal'] as const) {
      expect(WA_STATUS_LABEL[status]).toBeTruthy();
      expect(WA_STATUS_EXPLANATION[status]).not.toMatch(/\bkamu\b/i);
    }
    expect(WA_STATUS_EXPLANATION.belum_diuji).toContain('masih lewat WhatsApp BakulanKu');
    expect(WA_STATUS_EXPLANATION.gagal).toContain('lewat WhatsApp BakulanKu');
  });
});

describe('testFinished', () => {
  const before = settings();
  it('waits while the status is still untested', () => {
    expect(testFinished(before, settings())).toBe(false);
  });
  it('is not a finished test when the session was released meanwhile', () => {
    expect(testFinished(before, settings({ configured: false, provider: null, sessionId: null, status: null, testedAt: null }))).toBe(false);
  });
  it('is done when the status moved to connected or failed', () => {
    expect(testFinished(before, settings({ status: 'terhubung', testedAt: '2026-12-10T05:00:00.000Z' }))).toBe(true);
    expect(testFinished(before, settings({ status: 'gagal', testedAt: '2026-12-10T05:00:00.000Z' }))).toBe(true);
  });
  it('is done when a repeated test ends in the same status but at a new time, and not before', () => {
    const was = settings({ status: 'gagal', testedAt: '2026-12-10T05:00:00.000Z' });
    expect(testFinished(was, was)).toBe(false);
    expect(testFinished(was, settings({ status: 'gagal', testedAt: '2026-12-10T05:05:00.000Z' }))).toBe(true);
  });
});
