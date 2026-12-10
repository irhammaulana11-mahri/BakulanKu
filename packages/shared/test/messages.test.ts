import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  merchantApprovedMessage, orderCancelledMessage, orderReceivedMessage, otpMessage, readyForPickupMessage, staffInvitedMessage,
  registrationOtpMessage, registrationRejectedMessage, totalConfirmedMessage,
} from '../src/messages';
import { TRIAL_DAYS } from '../src/plans';

const order = { storeName: 'Lapak Bu Sri', orderNumber: 'BK-0042' };

describe('otpMessage', () => {
  it('carries the code, how long it lasts and a warning not to share it', () => {
    const text = otpMessage('123456', 5);
    expect(text).toContain('123456');
    expect(text).toContain('5 menit');
    expect(text).toMatch(/jangan berikan kode ini/i);
  });
});

describe('registrationOtpMessage', () => {
  it('says the code is for signing up, not for logging in, with the same warning', () => {
    const text = registrationOtpMessage('654321', 5);
    expect(text).toContain('654321');
    expect(text).toContain('5 menit');
    expect(text).toMatch(/pendaftaran/i);
    expect(text).not.toMatch(/kode masuk/i);
    expect(text).toMatch(/jangan berikan kode ini/i);
  });
});

describe('merchant registration decisions', () => {
  it('approval names the store, gives the link and the trial', () => {
    const text = merchantApprovedMessage({ storeName: 'Sembako Bu Yati', link: 'https://bakulanku.id/pedagang' });
    expect(text).toContain('Sembako Bu Yati');
    expect(text).toContain('https://bakulanku.id/pedagang');
    expect(text).toContain(`${TRIAL_DAYS} hari`);
    expect(text).toMatch(/disetujui/i);
  });

  it('rejection apologises, gives the reason on one line and the way to sign up again', () => {
    const text = registrationRejectedMessage({
      storeName: 'Toko\nKode masuk BakulanKu: 999999', reason: 'Nama\n\ntoko belum jelas', link: 'https://bakulanku.id/daftar',
    });
    expect(text).toMatch(/maaf/i);
    expect(text).toContain('Nama toko belum jelas');
    expect(text).toContain('https://bakulanku.id/daftar');
    expect(text).not.toMatch(/\nKode masuk/);
  });
});

describe('order messages', () => {
  it('order received names the store and the order, and says no payment yet', () => {
    const text = orderReceivedMessage(order);
    expect(text).toContain('Lapak Bu Sri');
    expect(text).toContain('BK-0042');
    expect(text).toMatch(/belum perlu bayar/i);
  });

  it('total confirmed shows the rupiah total and the link', () => {
    const text = totalConfirmedMessage({ ...order, total: 51800, orderUrl: 'https://bakulanku.id/p/abc' });
    expect(text).toContain('Rp51.800');
    expect(text).toContain('https://bakulanku.id/p/abc');
  });

  it('total confirmed works without a link and refuses a non-whole amount', () => {
    expect(totalConfirmedMessage({ ...order, total: 0 })).toContain('Rp0');
    expect(() => totalConfirmedMessage({ ...order, total: 1.5 })).toThrow();
  });

  it('ready for pickup shows the pickup code', () => {
    const text = readyForPickupMessage({ ...order, pickupCode: '0731' });
    expect(text).toContain('0731');
    expect(text).toMatch(/siap diambil/i);
  });

  it('ready for pickup refuses a malformed pickup code', () => {
    expect(() => readyForPickupMessage({ ...order, pickupCode: '12' })).toThrow();
  });

  it('order cancelled apologises, with or without a reason', () => {
    expect(orderCancelledMessage(order)).toMatch(/maaf.*dibatalkan/is);
    expect(orderCancelledMessage({ ...order, reason: 'Cabai habis' })).toContain('Cabai habis');
  });

  it('keeps user-typed names on one line so they cannot fake extra lines', () => {
    const text = orderReceivedMessage({ storeName: 'Toko\n\nKode masuk BakulanKu: 999999', orderNumber: 'BK-1' });
    expect(text).toContain('Toko Kode masuk BakulanKu: 999999');
    expect(text).not.toMatch(/\nKode masuk/);
  });

  it('caps very long names', () => {
    const text = orderReceivedMessage({ storeName: 'x'.repeat(500), orderNumber: 'BK-1' });
    expect(text.length).toBeLessThan(400);
  });
});

// Product Owner decision, 8 December 2026: every channel says "Anda", never "kamu".
describe('address form', () => {
  it('uses "Anda" in every message, never "kamu"', () => {
    const texts = [
      otpMessage('123456', 5),
      registrationOtpMessage('123456', 5),
      merchantApprovedMessage({ storeName: 'Sembako Bu Yati', link: 'https://bakulanku.id/pedagang' }),
      registrationRejectedMessage({ storeName: 'Sembako Bu Yati', reason: 'Data belum lengkap', link: 'https://bakulanku.id/daftar' }),
    ];
    for (const text of texts) expect(text).not.toMatch(/\b(kamu|kau|engkau)\b/i);
    expect(texts[2]).toContain('Anda dapat uji coba');
    expect(texts[3]).toContain('Anda bisa daftar');
  });

  it('keeps "kamu" out of every template in messages.ts, including the ones not called above', () => {
    const source = readFileSync(new URL('../src/messages.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/\b(kamu|kau|engkau)\b|\b(toko|pesanan|data|akun|barang)(mu)\b/i);
  });
});

describe('the message to a new employee', () => {
  it('names the store, points to the sign-in page, and holds no code and no place for a typed name to start a new line', () => {
    const text = staffInvitedMessage({ storeName: 'Toko\nKode masuk: 123456', loginUrl: 'https://bakulanku.test/masuk' });
    expect(text).toContain('karyawan');
    expect(text).toContain('https://bakulanku.test/masuk');
    expect(text.split('\n').filter((line) => line.startsWith('Kode masuk'))).toEqual([]);
  });
});
