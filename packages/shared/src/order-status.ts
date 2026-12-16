import type { PAYMENT_METHODS } from './constants';

export const ORDER_STATUSES = [
  'baru', 'bill_terbuka', 'konfirmasi_harga', 'menunggu_bayar', 'bayar_saat_ambil',
  'disiapkan', 'siap_diambil', 'selesai', 'dibatalkan',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** `sistem` covers automatic moves such as a payment webhook. */
export const ORDER_ACTORS = ['pembeli', 'pedagang', 'sistem'] as const;
export type OrderActor = (typeof ORDER_ACTORS)[number];

/**
 * Conditions the caller has established inside the same database transaction.
 * Anything omitted counts as false, so a handler that forgets a check is refused.
 */
export interface TransitionFacts {
  /** `canAcceptDirectly` is true: only packaged goods, all covered by available stock. */
  stockCoversPackagedOrder?: boolean;
  /** No substitute is still waiting for the buyer. True when none was offered. */
  allSubstitutionsAnswered?: boolean;
  /** Every item is sold out or its substitute was rejected. */
  nothingLeftToSell?: boolean;
  /** The buyer sent proof of payment that the merchant has not yet answered. */
  paymentProofWaiting?: boolean;
}

type Rule = Partial<Record<OrderActor, true | keyof TransitionFacts>>;

const buyerOrMerchant: Rule = { pembeli: true, pedagang: true };
const accept: Rule = { pedagang: 'stockCoversPackagedOrder', sistem: 'stockCoversPackagedOrder' };
const afterConfirmation: Rule = { pembeli: 'allSubstitutionsAnswered', sistem: 'allSubstitutionsAnswered' };

const TRANSITIONS: Record<OrderStatus, Partial<Record<OrderStatus, Rule>>> = {
  baru: {
    konfirmasi_harga: { pedagang: true },
    menunggu_bayar: accept,
    bayar_saat_ambil: accept,
    dibatalkan: buyerOrMerchant,
  },
  konfirmasi_harga: {
    menunggu_bayar: afterConfirmation,
    bayar_saat_ambil: afterConfirmation,
    dibatalkan: { ...buyerOrMerchant, sistem: 'nothingLeftToSell' },
  },
  menunggu_bayar: {
    // A payment provider (the system) needs no proof; the merchant says the money came in only once there is proof to look at.
    disiapkan: { sistem: true, pedagang: 'paymentProofWaiting' },
    bayar_saat_ambil: { pembeli: true },
    dibatalkan: buyerOrMerchant,
  },
  bayar_saat_ambil: { disiapkan: { pedagang: true }, dibatalkan: buyerOrMerchant },
  disiapkan: { siap_diambil: { pedagang: true }, dibatalkan: { pedagang: true } },
  siap_diambil: { selesai: { pedagang: true }, dibatalkan: { pedagang: true } },
  // An open bill moves only through the bill routes, never through the online order state machine.
  bill_terbuka: {},
  selesai: {},
  dibatalkan: {},
};

export class OrderTransitionError extends Error {
  constructor(
    readonly from: OrderStatus,
    readonly to: OrderStatus,
    readonly actor: OrderActor,
  ) {
    super(`Illegal order transition ${from} -> ${to} by ${actor}`);
    this.name = 'OrderTransitionError';
  }
}

export function canTransition(from: OrderStatus, to: OrderStatus, actor: OrderActor, facts: TransitionFacts = {}): boolean {
  const condition = TRANSITIONS[from][to]?.[actor];
  if (condition === undefined) return false;
  return condition === true || facts[condition] === true;
}

export function assertTransition(from: OrderStatus, to: OrderStatus, actor: OrderActor, facts?: TransitionFacts): void {
  if (!canTransition(from, to, actor, facts)) throw new OrderTransitionError(from, to, actor);
}

/** Statuses reachable from `from`, including conditional ones. */
export function nextStatuses(from: OrderStatus, actor?: OrderActor): OrderStatus[] {
  const targets = Object.entries(TRANSITIONS[from]) as [OrderStatus, Rule][];
  return targets.filter(([, rule]) => !actor || rule[actor] !== undefined).map(([to]) => to);
}

/**
 * Orders in these statuses hold their goods: reserved stock is computed from them, never stored.
 * The database function `stok_dicadangkan` uses the same list.
 */
export const STOCK_RESERVING_STATUSES = [
  'menunggu_bayar', 'bayar_saat_ambil', 'disiapkan', 'siap_diambil',
] as const satisfies readonly OrderStatus[];

/** Where an order goes once its total is final. */
export function acceptedStatus(method: (typeof PAYMENT_METHODS)[number]): OrderStatus {
  return method === 'qris' ? 'menunggu_bayar' : 'bayar_saat_ambil';
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  baru: 'Pesanan baru',
  bill_terbuka: 'Bill terbuka',
  konfirmasi_harga: 'Menunggu total harga',
  menunggu_bayar: 'Menunggu pembayaran',
  bayar_saat_ambil: 'Bayar saat ambil',
  disiapkan: 'Sedang disiapkan',
  siap_diambil: 'Siap diambil',
  selesai: 'Selesai',
  dibatalkan: 'Dibatalkan',
};
