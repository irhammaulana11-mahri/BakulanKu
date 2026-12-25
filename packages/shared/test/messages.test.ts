import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  merchantApprovedMessage, orderCancelledMessage, orderCompletedMessage, orderReceivedMessage, otpMessage, readyForDeliveryMessage, readyForPickupMessage, staffInvitedMessage,
  lowStockDigestMessage, newDeviceMessage, registrationOtpMessage, registrationRejectedMessage, totalConfirmedMessage,
} from '../src/messages';
import { TRIAL_DAYS } from '../src/plans';

const order = { storeName: 'Lapak Bu Sri', orderNumber: 'BK-0042' };

describe('orderCompletedMessage', () => {
  it('thanks the buyer, names the store, the order and the total, and says more than thanks', () => {
    const text = orderCompletedMessage({ ...order, total: 22500 });
    expect(text).toContain('Terima kasih sudah berbelanja di Lapak Bu Sri');
    expect(text).toContain('BK-0042');
    expect(text).toContain('Rp22.500');
    expect(text).toMatch(/sehat/);
    expect(text).toMatch(/kami tunggu/i);
    expect(text).not.toMatch(/\bkamu\b/i);
  });
});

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

  it('order received lists what was ordered, the total and the link to follow it', () => {
    const text = orderReceivedMessage({
      ...order, orderUrl: 'https://bakulanku.id/pesanan/abc#t=xyz', trackPageUrl: 'https://bakulanku.id/lacak', total: 51800, accepted: false,
      items: [{ name: 'Cabai rawit', quantity: '0.5', unit: 'kg' }, { name: 'Kopi sachet', quantity: '3', unit: 'sachet' }],
    });
    expect(text).toContain('Isi pesanan:\n• Cabai rawit 0,5 kg\n• Kopi sachet 3 sachet');
    expect(text).toContain('Lacak kapan saja di https://bakulanku.id/lacak');
    expect(text).toContain('Perkiraan total: Rp51.800');
    expect(text).toContain('Pedagang akan menyiapkan dan memeriksa pesanan Anda, lalu mengabari total harganya.');
    expect(text).not.toMatch(/menimbang/);
    expect(text).toContain('https://bakulanku.id/pesanan/abc#t=xyz');
  });

  it('an order the store accepted at once says the price is settled and payment is at pickup', () => {
    const text = orderReceivedMessage({ ...order, total: 3500, accepted: true, items: [{ name: 'Mi goreng', quantity: '1', unit: 'pcs' }] });
    expect(text).toContain('Total: Rp3.500');
    expect(text).toMatch(/bayar saat ambil/i);
    expect(text).not.toMatch(/mengabari total harganya/);
  });

  it('a long order lists the first lines and counts the rest; names cannot add lines of their own', () => {
    const items = Array.from({ length: 25 }, (_, i) => ({ name: `Barang ${i + 1}`, quantity: '1', unit: 'pcs' }));
    const text = orderReceivedMessage({ ...order, total: 1000, accepted: false, items });
    expect(text).toContain('• Barang 20 1 pcs');
    expect(text).not.toContain('Barang 21 ');
    expect(text).toContain('dan 5 barang lainnya');
    const sneaky = orderReceivedMessage({ ...order, total: 1000, accepted: false, items: [{ name: 'Gula\n\nKode masuk BakulanKu: 999999', quantity: '1', unit: 'kg' }] });
    expect(sneaky).not.toMatch(/\nKode masuk/);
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

  it('total confirmed tells an up-front buyer to pay and send proof, and the others when to pay', () => {
    const prepaid = totalConfirmedMessage({ ...order, total: 17000, prepay: true });
    expect(prepaid).toContain('unggah bukti bayarnya');
    expect(prepaid).toContain('segera disiapkan');
    expect(totalConfirmedMessage({ ...order, total: 17000 })).toContain('Pembayaran dilakukan saat pengambilan');
    const delivered = totalConfirmedMessage({ ...order, total: 17000, delivery: true });
    expect(delivered).toContain('ke kurir saat barang sampai');
    expect(delivered).not.toMatch(/pengambilan/);
  });

  it('a ready order asks for the money at the stall, or says it is already in', () => {
    const unpaid = readyForPickupMessage({ ...order, pickupCode: '0731', total: 17000, paid: false });
    expect(unpaid).toContain('Total: Rp17.000. Mohon lakukan pembayaran di lapak sebelum barang diambil.');
    const paid = readyForPickupMessage({ ...order, pickupCode: '0731', total: 17000, paid: true });
    expect(paid).toContain('Pembayaran sudah kami terima');
    expect(paid).not.toMatch(/lakukan pembayaran/);
    expect(readyForDeliveryMessage({ ...order, pickupCode: '0731', total: 17000, paid: false }))
      .toContain('Total: Rp17.000. Mohon siapkan pembayaran dan bayar ke kurir sebelum barang diterima.');
    expect(readyForDeliveryMessage({ ...order, pickupCode: '0731', total: 17000, paid: true })).toContain('Pembayaran sudah kami terima');
  });

  it('ready for pickup shows the pickup code', () => {
    const text = readyForPickupMessage({ ...order, pickupCode: '0731', total: 1000, paid: false });
    expect(text).toContain('0731');
    expect(text).toMatch(/siap diambil/i);
  });

  it('ready for pickup refuses a malformed pickup code', () => {
    expect(() => readyForPickupMessage({ ...order, pickupCode: '12', total: 1000, paid: false })).toThrow();
  });

  it('tells a delivery buyer a courier is bringing it, with the same code as pickup', () => {
    const text = readyForDeliveryMessage({ storeName: 'Warung Bu Sri', orderNumber: 'BK-ABC123', pickupCode: '0731', total: 1000, paid: false });
    expect(text).toContain('Warung Bu Sri');
    expect(text).toContain('BK-ABC123');
    expect(text).toContain('0731');
    expect(text).not.toMatch(/datang|ambil di/i);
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

describe('lowStockDigestMessage', () => {
  const base = { storeName: 'Lapak Bu Sri', link: 'https://bakulanku.example/pedagang/produk?stok=perhatian' };
  it('says how many are empty or low, lists them with what is left, and never says kamu', () => {
    const text = lowStockDigestMessage({
      ...base, emptyCount: 1, lowCount: 1,
      items: [
        { name: 'Gula pasir', unit: 'kg', level: 'habis', onHand: '0', minimum: '5' },
        { name: 'Tepung', unit: 'kg', level: 'menipis', onHand: '1.5', minimum: '5' },
      ],
    });
    expect(text).toContain('Lapak Bu Sri');
    expect(text).toContain('1 barang habis, 1 barang hampir habis');
    expect(text).toContain('• Gula pasir: habis');
    expect(text).toContain('• Tepung: sisa 1,5 kg (batas 5 kg)');
    expect(text).toContain(base.link);
    expect(text).not.toContain('dan 0 barang');
    expect(text).not.toMatch(/kamu/i);
  });
  it('says how many more there are when the list is cut', () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ name: `Barang ${i}`, unit: 'pcs', level: 'menipis' as const, onHand: '1', minimum: null }));
    const text = lowStockDigestMessage({ ...base, emptyCount: 0, lowCount: 14, items });
    expect(text).toContain('14 barang hampir habis');
    expect(text).toContain('…dan 4 barang lain.');
    expect(text).toContain('• Barang 9: sisa 1 pcs');
  });
});

describe('newDeviceMessage', () => {
  const text = newDeviceMessage({ label: 'Chrome di Android', timeText: '25 Des 2026 09.15 WIB', profileUrl: 'https://bakulanku.id/pedagang/profil' });

  it('names the device and the time, and tells the owner what to do if it was not them', () => {
    expect(text).toContain('Chrome di Android');
    expect(text).toContain('25 Des 2026 09.15 WIB');
    expect(text).toContain('https://bakulanku.id/pedagang/profil');
    expect(text).toMatch(/bukan Anda/);
    expect(text).toMatch(/Perangkat yang masuk/);
    expect(text).not.toMatch(/\bkamu\b/i);
  });

  it('carries no phone number, code or address, and a label cannot add lines to the message', () => {
    expect(text).not.toMatch(/\+?62\d{8,}|\b0\d{9,}\b|\b\d{6}\b/);
    const forged = newDeviceMessage({ label: 'Chrome\n\nKode masuk BakulanKu: 123456', timeText: 'x', profileUrl: 'https://bakulanku.id/pedagang/profil' });
    expect(forged.split('\n').filter((line) => line.startsWith('Kode masuk')).length).toBe(0);
  });
});

