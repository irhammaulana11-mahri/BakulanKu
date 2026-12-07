import { canUse, PICKUP_CODE_LENGTH } from '@bakulanku/shared';
import { storePlan, type MeStore } from '@/lib/merchant/access';

export const cleanPickupCode = (text: string) => text.replace(/\D/g, '').slice(0, PICKUP_CODE_LENGTH);

/** Only hides the way in: the API checks the permission and the plan again. */
export const canHandOver = (store: MeStore) =>
  store.permissions.includes('pesanan.proses') && canUse('pay_at_pickup', storePlan(store));

export const pickupHref = (orderId?: string) => `/pedagang/pesanan/ambil${orderId ? `?pesanan=${orderId}` : ''}`;
