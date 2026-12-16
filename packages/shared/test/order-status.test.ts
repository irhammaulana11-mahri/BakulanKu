import { describe, expect, it } from 'vitest';
import {
  ORDER_ACTORS, ORDER_STATUSES, acceptedStatus, assertTransition, canTransition, nextStatuses,
  OrderTransitionError, type OrderActor, type OrderStatus, type TransitionFacts,
} from '../src/order-status';

// The legal transitions, written out independently of the implementation.
// A fourth entry is a fact the caller must have established; without it the move is refused.
type Rule = [OrderStatus, OrderStatus, OrderActor[], (keyof TransitionFacts)?];
const LEGAL: Rule[] = [
  ['baru', 'konfirmasi_harga', ['pedagang']],
  ['baru', 'menunggu_bayar', ['pedagang', 'sistem'], 'stockCoversPackagedOrder'],
  ['baru', 'bayar_saat_ambil', ['pedagang', 'sistem'], 'stockCoversPackagedOrder'],
  ['baru', 'dibatalkan', ['pembeli', 'pedagang']],
  ['konfirmasi_harga', 'menunggu_bayar', ['pembeli', 'sistem'], 'allSubstitutionsAnswered'],
  ['konfirmasi_harga', 'bayar_saat_ambil', ['pembeli', 'sistem'], 'allSubstitutionsAnswered'],
  ['konfirmasi_harga', 'dibatalkan', ['pembeli', 'pedagang']],
  ['konfirmasi_harga', 'dibatalkan', ['sistem'], 'nothingLeftToSell'],
  ['menunggu_bayar', 'disiapkan', ['sistem']],
  // The merchant says the money came in only with proof to look at.
  ['menunggu_bayar', 'disiapkan', ['pedagang'], 'paymentProofWaiting'],
  ['menunggu_bayar', 'bayar_saat_ambil', ['pembeli']],
  ['menunggu_bayar', 'dibatalkan', ['pembeli', 'pedagang']],
  ['bayar_saat_ambil', 'disiapkan', ['pedagang']],
  ['bayar_saat_ambil', 'dibatalkan', ['pembeli', 'pedagang']],
  ['disiapkan', 'siap_diambil', ['pedagang']],
  ['disiapkan', 'dibatalkan', ['pedagang']],
  ['siap_diambil', 'selesai', ['pedagang']],
  ['siap_diambil', 'dibatalkan', ['pedagang']],
];

const ALL_FACTS: Required<TransitionFacts> = {
  stockCoversPackagedOrder: true, allSubstitutionsAnswered: true, nothingLeftToSell: true,
  paymentProofWaiting: true,
};
const allCombos = ORDER_STATUSES.flatMap((from) =>
  ORDER_STATUSES.flatMap((to) => ORDER_ACTORS.map((actor) => ({ from, to, actor }))),
);
const ruleFor = (from: OrderStatus, to: OrderStatus, actor: OrderActor) =>
  LEGAL.find(([f, t, actors]) => f === from && t === to && actors.includes(actor));

describe('order state machine', () => {
  it('has exactly the statuses from the PRD', () => {
    expect([...ORDER_STATUSES]).toEqual([
      'baru', 'bill_terbuka', 'konfirmasi_harga', 'menunggu_bayar', 'bayar_saat_ambil',
      'disiapkan', 'siap_diambil', 'selesai', 'dibatalkan',
    ]);
  });

  it.each(allCombos.filter((c) => ruleFor(c.from, c.to, c.actor)))(
    'allows $from -> $to by $actor',
    ({ from, to, actor }) => {
      expect(canTransition(from, to, actor, ALL_FACTS)).toBe(true);
      expect(() => assertTransition(from, to, actor, ALL_FACTS)).not.toThrow();
    },
  );

  it.each(allCombos.filter((c) => !ruleFor(c.from, c.to, c.actor)))(
    'rejects $from -> $to by $actor whatever the facts',
    ({ from, to, actor }) => {
      expect(canTransition(from, to, actor, ALL_FACTS)).toBe(false);
      expect(() => assertTransition(from, to, actor, ALL_FACTS)).toThrow(OrderTransitionError);
    },
  );

  it.each(allCombos.filter((c) => ruleFor(c.from, c.to, c.actor)?.[3]))(
    'refuses $from -> $to by $actor until its condition is established',
    ({ from, to, actor }) => {
      const needed = ruleFor(from, to, actor)![3]!;
      expect(canTransition(from, to, actor)).toBe(false);
      expect(canTransition(from, to, actor, { ...ALL_FACTS, [needed]: false })).toBe(false);
      expect(canTransition(from, to, actor, { [needed]: true })).toBe(true);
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

  it('sends an accepted order to the status of its payment method', () => {
    expect(acceptedStatus('bayar_saat_ambil')).toBe('bayar_saat_ambil');
    expect(acceptedStatus('qris')).toBe('menunggu_bayar');
  });
});
