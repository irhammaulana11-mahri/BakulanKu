import type { ResponseOf } from '@/lib/api';

export type OrderItem = ResponseOf<'listMerchantOrders'>['items'][number];
export type CashSummary = ResponseOf<'getCashSummary'>;
