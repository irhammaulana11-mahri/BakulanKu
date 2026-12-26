import { BOARD_TABS, type Order, type TabId } from '@/lib/orders/board';

export type ViewId = TabId | 'aktif';

/** The statuses of every tab except the finished one: the orders that still need work. */
export const ACTIVE = BOARD_TABS.filter((tab) => tab.id !== 'selesai').flatMap((tab) => tab.statuses);
export const ALL_ACTIVE_VIEW = { id: 'aktif', label: 'Semua aktif', statuses: ACTIVE, empty: 'Belum ada pesanan aktif' } as const;
export const STATUS_CHIPS = [ALL_ACTIVE_VIEW, ...BOARD_TABS];
export const FINISHED = BOARD_TABS.find((tab) => tab.id === 'selesai')!.statuses;

export function pickupLabel(order: Order): string {
  const verb = order.delivery.method === 'kirim' ? 'Kirim' : 'Ambil';
  if (!order.pickupAt) return `${verb} secepatnya`;
  return `${verb} ${new Date(order.pickupAt).toLocaleString('id-ID', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'PB';
}

const MONTH_KEY_FORMAT = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', timeZone: 'Asia/Jakarta' });

export function monthKeyOf(iso: string): string {
  return MONTH_KEY_FORMAT.format(new Date(iso)).slice(0, 7);
}
