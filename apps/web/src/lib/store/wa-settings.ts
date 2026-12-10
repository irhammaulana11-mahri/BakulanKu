import { apiSchema } from '@bakulanku/shared';
import type { RequestInput, ResponseOf } from '@/lib/api';

export type WaSettings = ResponseOf<'getWaSettings'>;
export type WaBody = RequestInput<'changeWaSettings'>['body'];

export interface WaForm {
  sessionId: string;
  apiKey: string;
}

export const emptyWaForm: WaForm = { sessionId: '', apiKey: '' };

/** The key is never sent back, so the form starts with the session id only and the key is typed again to change. */
export const waFormOf = (settings: WaSettings): WaForm => ({ sessionId: settings.sessionId ?? '', apiKey: '' });

export function waBody(form: WaForm): { body: WaBody } | { error: string } {
  const sessionId = form.sessionId.trim();
  const apiKey = form.apiKey.trim();
  if (!sessionId) return { error: 'Isi ID sesi' };
  if (!/^[A-Za-z0-9_-]+$/.test(sessionId)) return { error: 'ID sesi hanya boleh huruf, angka, garis bawah, dan tanda hubung' };
  if (sessionId.length > 64) return { error: 'ID sesi terlalu panjang (maksimal 64 karakter)' };
  if (!apiKey) return { error: 'Isi kunci API' };
  if (/\s/.test(apiKey)) return { error: 'Kunci API tidak boleh ada spasi. Salin ulang dari WAZAP.' };
  if (apiKey.length < 8) return { error: 'Kunci API terlalu pendek. Salin ulang dari WAZAP.' };
  if (apiKey.length > 256) return { error: 'Kunci API terlalu panjang' };
  const body = apiSchema.waSettingsBody.safeParse({ sessionId, apiKey });
  return body.success ? { body: body.data } : { error: 'Data WhatsApp belum benar. Periksa lagi.' };
}

export type WaStatus = NonNullable<WaSettings['status']>;

export const WA_STATUS_LABEL: Record<WaStatus, string> = {
  belum_diuji: 'Belum diuji',
  terhubung: 'Tersambung',
  gagal: 'Gagal',
};

/** What the status means for the owner's messages, in plain words. */
export const WA_STATUS_EXPLANATION: Record<WaStatus, string> = {
  belum_diuji: 'Pesan ke pembeli masih lewat WhatsApp BakulanKu sampai sesi ini lolos uji kirim.',
  terhubung: 'Pesan ke pembeli dikirim lewat sesi WhatsApp lapak Anda.',
  gagal: 'WAZAP menolak sesi ini. Sementara, pesan ke pembeli lewat WhatsApp BakulanKu. Periksa kunci API di WAZAP, lalu uji lagi.',
};

/** True once a test has produced a result different from what was shown when it started. */
export const testFinished = (before: WaSettings, now: WaSettings) =>
  // A session released meanwhile (not configured any more) is not a finished test.
  now.configured && now.status !== 'belum_diuji' && (now.status !== before.status || now.testedAt !== before.testedAt);
