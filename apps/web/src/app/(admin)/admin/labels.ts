import type { REGISTRATION_STATUSES } from '@bakulanku/shared';

export const STATUS_LABELS: Record<(typeof REGISTRATION_STATUSES)[number], string> = {
  menunggu_verifikasi: 'Perlu diperiksa',
  menunggu_otp: 'Belum isi kode',
  disetujui: 'Disetujui',
  ditolak: 'Ditolak',
};

// The admin team works in WIB; the zone is shown so nobody has to guess.
const time = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });

export const formatTime = (iso: string) => `${time.format(new Date(iso))} WIB`;
