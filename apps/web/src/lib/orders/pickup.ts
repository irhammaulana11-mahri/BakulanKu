import { PICKUP_CODE_LENGTH } from '@bakulanku/shared';

export const cleanPickupCode = (text: string) => text.replace(/\D/g, '').slice(0, PICKUP_CODE_LENGTH);

export const pickupHref = (orderId?: string) => `/pedagang/pesanan/ambil${orderId ? `?pesanan=${orderId}` : ''}`;
