import { type ResponseOf } from '@/lib/api';

export type Data = ResponseOf<'listPlanRequests'>;
export type Request = Data['items'][number];

export const CYCLE_LABELS = { bulanan: 'Bulanan', tahunan: 'Tahunan' } as const;
export const when = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' });
export const TONES = { menunggu_bukti: 'warning', menunggu_review: 'warning', disetujui: 'success', ditolak: 'outline', dibatalkan: 'neutral' } as const;
