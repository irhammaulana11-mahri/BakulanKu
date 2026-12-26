import type { REGISTRATION_STATUSES } from '@bakulanku/shared';
import type { ResponseOf } from '@/lib/api';

export type Registration = ResponseOf<'listRegistrations'>['items'][number];
export type Status = (typeof REGISTRATION_STATUSES)[number];
export type SummaryData = ResponseOf<'getAdminSummary'>;

export const FILTERS: Status[] = ['menunggu_verifikasi', 'menunggu_otp', 'disetujui', 'ditolak'];
