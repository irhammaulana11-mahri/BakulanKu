import { apiSchema, isSafeGatewayUrl, WA_PROVIDER_IDS, waProviderDefinition, waProviderUsesSession, type WaProviderId } from '@bakulanku/shared';
import type { RequestInput, ResponseOf } from '@/lib/api';

export type WaSettings = ResponseOf<'getWaSettings'>;
export type WaBody = RequestInput<'changeWaSettings'>['body'];

export interface WaForm {
  provider: WaProviderId;
  /** Wazap only. */
  sessionId: string;
  /** Empty: the server's own address. */
  baseUrl: string;
  /** Empty: the server's own time limit. */
  seconds: string;
  apiKey: string;
}

export const emptyWaForm: WaForm = { provider: 'wazap', sessionId: '', baseUrl: '', seconds: '', apiKey: '' };

export const WA_PROVIDER_OPTIONS = WA_PROVIDER_IDS.map((id) => ({ value: id, label: waProviderDefinition(id).label }));

/** The key is never sent back, so the form starts with what is stored and the key is typed again to change. */
export const waFormOf = (settings: WaSettings): WaForm => ({
  provider: settings.provider ?? 'wazap',
  sessionId: settings.sessionId ?? '',
  baseUrl: settings.baseUrl ?? '',
  seconds: settings.timeoutMs ? String(settings.timeoutMs / 1000) : '',
  apiKey: '',
});

export function waBody(form: WaForm): { body: WaBody } | { error: string } {
  const sessionId = form.sessionId.trim();
  const apiKey = form.apiKey.trim();
  const baseUrl = form.baseUrl.trim();
  const seconds = form.seconds.trim();
  const needsSession = waProviderUsesSession(form.provider);
  const sessionLabel = form.provider === 'watzap' ? 'Number Key' : 'ID sesi';
  if (needsSession) {
    if (!sessionId) return { error: `Isi ${sessionLabel}` };
    if (!/^[A-Za-z0-9_-]+$/.test(sessionId)) return { error: `${sessionLabel} hanya boleh huruf, angka, garis bawah, dan tanda hubung` };
    if (sessionId.length > 64) return { error: `${sessionLabel} terlalu panjang (maksimal 64 karakter)` };
  }
  if (baseUrl && !isSafeGatewayUrl(baseUrl)) return { error: 'Alamat API harus diawali https:// dan berupa nama situs huruf kecil, tanpa kata sandi atau nomor port' };
  let timeoutMs: number | undefined;
  if (seconds) {
    const value = Number(seconds);
    if (!Number.isFinite(value) || value < 1 || value > 60) return { error: 'Batas waktu 1 sampai 60 detik' };
    timeoutMs = Math.round(value * 1000);
  }
  if (!apiKey) return { error: 'Isi kunci API' };
  if (/\s/.test(apiKey)) return { error: 'Kunci API tidak boleh ada spasi. Salin ulang dari penyedia.' };
  if (apiKey.length < 8) return { error: 'Kunci API terlalu pendek. Salin ulang dari penyedia.' };
  if (apiKey.length > 256) return { error: 'Kunci API terlalu panjang' };
  const body = apiSchema.waSettingsBody.safeParse({
    provider: form.provider,
    ...(needsSession && { sessionId }),
    ...(baseUrl && { baseUrl }),
    ...(timeoutMs !== undefined && { timeoutMs }),
    apiKey,
  });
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
  gagal: 'Layanan WhatsApp menolak sesi ini. Sementara, pesan ke pembeli lewat WhatsApp BakulanKu. Periksa pengaturan dan kunci API di layanan itu, lalu uji lagi.',
};

/** True once a test has produced a result different from what was shown when it started. */
export const testFinished = (before: WaSettings, now: WaSettings) =>
  // A session released meanwhile (not configured any more) is not a finished test.
  now.configured && now.status !== 'belum_diuji' && (now.status !== before.status || now.testedAt !== before.testedAt);
