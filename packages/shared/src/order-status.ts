export const ORDER_STATUSES = [
  'baru', 'konfirmasi_harga', 'menunggu_bayar', 'bayar_saat_ambil',
  'disiapkan', 'siap_diambil', 'selesai', 'dibatalkan',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** `sistem` covers automatic moves such as a payment webhook. */
export const ORDER_ACTORS = ['pembeli', 'pedagang', 'sistem'] as const;
export type OrderActor = (typeof ORDER_ACTORS)[number];

type Transitions = Partial<Record<OrderStatus, readonly OrderActor[]>>;

const TRANSITIONS: Record<OrderStatus, Transitions> = {
  baru: { konfirmasi_harga: ['pedagang'], dibatalkan: ['pembeli', 'pedagang'] },
  konfirmasi_harga: {
    menunggu_bayar: ['pembeli', 'sistem'],
    bayar_saat_ambil: ['pembeli', 'sistem'],
    dibatalkan: ['pembeli', 'pedagang'],
  },
  menunggu_bayar: {
    disiapkan: ['sistem'],
    bayar_saat_ambil: ['pembeli'],
    dibatalkan: ['pembeli', 'pedagang'],
  },
  bayar_saat_ambil: { disiapkan: ['pedagang'], dibatalkan: ['pembeli', 'pedagang'] },
  disiapkan: { siap_diambil: ['pedagang'], dibatalkan: ['pedagang'] },
  siap_diambil: { selesai: ['pedagang'], dibatalkan: ['pedagang'] },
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

export function canTransition(from: OrderStatus, to: OrderStatus, actor: OrderActor): boolean {
  return TRANSITIONS[from][to]?.includes(actor) ?? false;
}

export function assertTransition(from: OrderStatus, to: OrderStatus, actor: OrderActor): void {
  if (!canTransition(from, to, actor)) throw new OrderTransitionError(from, to, actor);
}

export function nextStatuses(from: OrderStatus, actor?: OrderActor): OrderStatus[] {
  const targets = Object.keys(TRANSITIONS[from]) as OrderStatus[];
  return actor ? targets.filter((to) => canTransition(from, to, actor)) : targets;
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  baru: 'Pesanan baru',
  konfirmasi_harga: 'Menunggu total harga',
  menunggu_bayar: 'Menunggu pembayaran',
  bayar_saat_ambil: 'Bayar saat ambil',
  disiapkan: 'Sedang disiapkan',
  siap_diambil: 'Siap diambil',
  selesai: 'Selesai',
  dibatalkan: 'Dibatalkan',
};
