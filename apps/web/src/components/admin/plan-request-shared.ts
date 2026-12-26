import { type ResponseOf } from '@/lib/api';

export type Item = ResponseOf<'adminListPlanRequests'>['items'][number];
export type Filter = 'menunggu_review' | 'disetujui' | 'ditolak';

export interface PlanRequestPreview {
  item: Item;
  proofIndex: number;
  rejecting?: boolean;
}

export const REFUSAL_PRESETS = [
  'Nominal transfer kurang dari tarif paket.',
  'Bukti transfer tidak terbaca atau terpotong.',
  'Dana belum masuk ke rekening penerima.',
];

export const CYCLE = { bulanan: 'Bulanan', tahunan: 'Tahunan' } as const;
export const time = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'TK';
}

export function statusTone(status: Item['status']): 'warning' | 'success' | 'neutral' {
  if (status === 'disetujui') return 'success';
  if (status === 'menunggu_review') return 'warning';
  return 'neutral';
}

