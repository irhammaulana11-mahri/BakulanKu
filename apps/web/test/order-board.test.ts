import { ORDER_STATUSES, type Permission } from '@bakulanku/shared';
import { describe, expect, it } from 'vitest';
import { BOARD_TABS, deliveryMapUrl, itemsSummary, uniqueOrders, nextAction, orderChip, sortForTab } from '@/lib/orders/board';
import { order, orderLine } from './support/orders';

const ALL: Permission[] = ['pesanan.lihat', 'pesanan.proses', 'pesanan.konfirmasi_harga', 'pesanan.batalkan'];

describe('board tabs', () => {
  it('put every online order status in exactly one tab; an open Kasir bill is not an online order', () => {
    const online = ORDER_STATUSES.filter((status) => status !== 'bill_terbuka');
    expect(BOARD_TABS.flatMap((tab) => tab.statuses).sort()).toEqual([...online].sort());
  });

  it('serve the waiting orders oldest first and show finished ones newest first', () => {
    const early = order({ createdAt: '2026-12-07T01:00:00.000Z' });
    const late = order({ createdAt: '2026-12-07T02:00:00.000Z' });
    expect(sortForTab('baru', [late, early]).map((o) => o.id)).toEqual([early.id, late.id]);
    expect(sortForTab('selesai', [early, late]).map((o) => o.id)).toEqual([late.id, early.id]);
  });
});

describe('next action', () => {
  it('is Terima when the server says stock covers a packaged order', () => {
    expect(nextAction(order({ canAcceptDirectly: true }), ALL)).toEqual({ kind: 'terima', label: 'Terima' });
  });

  it('is price confirmation for any other new order', () => {
    expect(nextAction(order(), ALL)).toEqual({ kind: 'konfirmasi', label: 'Konfirmasi harga' });
  });

  it('follows the order through preparing and ready', () => {
    expect(nextAction(order({ status: 'bayar_saat_ambil' }), ALL)).toEqual({ kind: 'siapkan', label: 'Mulai siapkan' });
    expect(nextAction(order({ status: 'disiapkan' }), ALL)).toEqual({ kind: 'siap', label: 'Tandai siap' });
  });

  it('is handing over once the order is ready', () => {
    expect(nextAction(order({ status: 'siap_diambil' }), ALL)).toEqual({ kind: 'serahkan', label: 'Serahkan' });
    expect(nextAction(order({ status: 'siap_diambil' }), ['pesanan.lihat'])).toBeNull();
  });

  it('is nothing while waiting for the buyer or once finished', () => {
    for (const status of ['konfirmasi_harga', 'menunggu_bayar', 'selesai', 'dibatalkan'] as const) {
      expect(nextAction(order({ status }), ALL), status).toBeNull();
    }
  });

  it('is hidden without the permission the API asks for', () => {
    expect(nextAction(order({ canAcceptDirectly: true }), ['pesanan.lihat', 'pesanan.konfirmasi_harga'])).toBeNull();
    expect(nextAction(order(), ['pesanan.lihat', 'pesanan.proses'])).toBeNull();
    expect(nextAction(order({ status: 'disiapkan' }), ['pesanan.lihat'])).toBeNull();
  });
});

describe('card text', () => {
  it('lists what is being bought, leaving out sold-out lines', () => {
    expect(itemsSummary([
      orderLine({ productName: 'Bawang merah', unit: 'kg', requestedQuantity: '0.5' }),
      orderLine({ productName: 'Tomat', unit: 'kg', requestedQuantity: '1', finalQuantity: '1.2' }),
      orderLine({ productName: 'Kol', status: 'habis', finalQuantity: '0' }),
    ])).toBe('Bawang merah 0,5 kg, Tomat 1,2 kg');
  });

  it('still lists what was asked when nothing could be sold', () => {
    expect(itemsSummary([
      orderLine({ productName: 'Kol', unit: 'kg', requestedQuantity: '1', status: 'habis', finalQuantity: '0' }),
      orderLine({ productName: 'Sawi', status: 'habis', finalQuantity: '0', replacesItemId: 'x' }),
    ])).toBe('Kol 1 kg');
  });

  it('keeps one card for an order that moved between two status requests', () => {
    const before = order({ status: 'bayar_saat_ambil' });
    const after = { ...before, status: 'disiapkan' as const };
    expect(uniqueOrders([before, after])).toEqual([after]);
  });

  it('says plainly what the order waits for', () => {
    expect(orderChip(order()).label).toBe('Perlu konfirmasi harga');
    expect(orderChip(order({ canAcceptDirectly: true })).label).toBe('Siap diterima');
    expect(orderChip(order({ status: 'konfirmasi_harga' })).label).toBe('Menunggu jawaban pembeli');
    expect(orderChip(order({ status: 'dibatalkan' })).label).toBe('Dibatalkan');
  });
});

describe('the buyer\'s pinned point on a delivery order', () => {
  it('opens in a map only for a delivery order that has a point', () => {
    const kirim = { method: 'kirim' as const, address: 'Jl. Mawar 1', latitude: -7.251, longitude: 112.751, distanceKm: 0.16, fee: 2000 };
    expect(deliveryMapUrl(order({ delivery: kirim }))).toBe('https://www.google.com/maps?q=-7.251,112.751');
    expect(deliveryMapUrl(order({ delivery: { ...kirim, latitude: null, longitude: null } }))).toBeNull();
    expect(deliveryMapUrl(order())).toBeNull();
  });
});
