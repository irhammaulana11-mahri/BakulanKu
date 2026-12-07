import { describe, expect, it } from 'vitest';
import {
  ORDER_ACTORS, ORDER_STATUSES, assertTransition, canTransition, nextStatuses,
  OrderTransitionError, type OrderActor, type OrderStatus,
} from '../src/order-status';

// The legal transitions, written out independently of the implementation.
const LEGAL: [OrderStatus, OrderStatus, OrderActor[]][] = [
  ['baru', 'konfirmasi_harga', ['pedagang']],
  ['baru', 'dibatalkan', ['pembeli', 'pedagang']],
  ['konfirmasi_harga', 'menunggu_bayar', ['pembeli', 'sistem']],
  ['konfirmasi_harga', 'bayar_saat_ambil', ['pembeli', 'sistem']],
  ['konfirmasi_harga', 'dibatalkan', ['pembeli', 'pedagang']],
  ['menunggu_bayar', 'disiapkan', ['sistem']],
  ['menunggu_bayar', 'bayar_saat_ambil', ['pembeli']],
  ['menunggu_bayar', 'dibatalkan', ['pembeli', 'pedagang']],
  ['bayar_saat_ambil', 'disiapkan', ['pedagang']],
  ['bayar_saat_ambil', 'dibatalkan', ['pembeli', 'pedagang']],
  ['disiapkan', 'siap_diambil', ['pedagang']],
  ['disiapkan', 'dibatalkan', ['pedagang']],
  ['siap_diambil', 'selesai', ['pedagang']],
  ['siap_diambil', 'dibatalkan', ['pedagang']],
];

const allCombos = ORDER_STATUSES.flatMap((from) =>
  ORDER_STATUSES.flatMap((to) => ORDER_ACTORS.map((actor) => ({ from, to, actor }))),
);
const isLegal = (from: OrderStatus, to: OrderStatus, actor: OrderActor) =>
  LEGAL.some(([f, t, actors]) => f === from && t === to && actors.includes(actor));

describe('order state machine', () => {
  it('has exactly the statuses from the PRD', () => {
    expect([...ORDER_STATUSES]).toEqual([
      'baru', 'konfirmasi_harga', 'menunggu_bayar', 'bayar_saat_ambil',
      'disiapkan', 'siap_diambil', 'selesai', 'dibatalkan',
    ]);
  });

  it.each(allCombos.filter((c) => isLegal(c.from, c.to, c.actor)))(
    'allows $from -> $to by $actor',
    ({ from, to, actor }) => {
      expect(canTransition(from, to, actor)).toBe(true);
      expect(() => assertTransition(from, to, actor)).not.toThrow();
    },
  );

  it.each(allCombos.filter((c) => !isLegal(c.from, c.to, c.actor)))(
    'rejects $from -> $to by $actor',
    ({ from, to, actor }) => {
      expect(canTransition(from, to, actor)).toBe(false);
      expect(() => assertTransition(from, to, actor)).toThrow(OrderTransitionError);
    },
  );

  it('treats selesai and dibatalkan as final', () => {
    expect(nextStatuses('selesai')).toEqual([]);
    expect(nextStatuses('dibatalkan')).toEqual([]);
  });

  it('does not let a buyer cancel once the order is being prepared', () => {
    expect(nextStatuses('disiapkan', 'pembeli')).toEqual([]);
    expect(nextStatuses('siap_diambil', 'pembeli')).toEqual([]);
  });
});
