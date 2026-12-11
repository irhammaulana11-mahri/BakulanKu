import { describe, expect, it } from 'vitest';
import { testFinished, waBody, waFormOf, WA_STATUS_EXPLANATION, WA_STATUS_LABEL, type WaSettings } from '@/lib/store/wa-settings';

const form = { sessionId: 'lapak_bu-sri', apiKey: 'kunci-rahasia-123' };
const settings = (extra: Partial<WaSettings> = {}): WaSettings => ({ configured: true, provider: 'wazap', sessionId: 's1', baseUrl: null, timeoutMs: null, status: 'belum_diuji', testedAt: null, ...extra });

describe('waBody', () => {
  it('trims and accepts a good session', () => {
    // The gateway is Wazap until the form can choose another.
    expect(waBody({ sessionId: '  lapak_bu-sri ', apiKey: ' kunci-rahasia-123 ' })).toEqual({ body: { ...form, provider: 'wazap' } });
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

describe('the form for a session that exists', () => {
  it('starts with the session id and an empty key, which has to be typed again', () => {
    expect(waFormOf(settings({ sessionId: 'lapak-1' }))).toEqual({ sessionId: 'lapak-1', apiKey: '' });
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
