/**
 * The WhatsApp gateways that are set up with an address (or a hosted default), settings that are not secret, and one secret key.
 * Used by the platform (admin page) and by a store's own session alike, so a new gateway is one entry here, one adapter in
 * `packages/wa` and nothing else on this side. The key is never part of the config: it is sealed on its own.
 */
import { z } from 'zod';

export const WA_PROVIDER_IDS = ['wazap', 'starsender', 'fonnte', 'watzap'] as const;
export type WaProviderId = (typeof WA_PROVIDER_IDS)[number];

/** Gateways that also need an identifier of the connected number or session next to the key (kept in the `session_id` column). */
export const waProviderUsesSession = (id: string): boolean => id === 'wazap' || id === 'watzap';

export const WA_DEFAULT_TIMEOUT_MS = 15_000;
const STARSENDER_URL = 'https://api.starsender.online/api';
const FONNTE_URL = 'https://api.fonnte.com';
const WATZAP_URL = 'https://api.watzap.id/v1';

/**
 * A gateway address the server will call, so it must not be a way into our own network. Plain https on the standard port, a real
 * public host name (never an IP address in any notation, never a single label or an internal suffix), no credentials, query or
 * fragment. The text must already be in the form the database check accepts (lower case ASCII host of at most 150 characters, no
 * port, a path of at most 150), so a value that passes here is stored as it is and never turns into a database error: a host in
 * capitals, an IDN host or `:443` is refused instead of being rewritten. This checks the text only; the worker resolves the name
 * again when it connects.
 */
export function isSafeGatewayUrl(value: string): boolean {
  if (value.length === 0 || value.length > 200 || /\s/.test(value) || [...value].some((char) => char.charCodeAt(0) < 32)) return false;
  if (!/^https:\/\/[a-z0-9.-]{1,150}(\/\S{0,150})?$/.test(value)) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash) return false;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (host.startsWith('[') || host.includes(':')) return false;
  const labels = host.split('.');
  if (labels.length < 2 || labels.some((label) => label === '')) return false;
  // Every IPv4 notation (dotted, decimal, hex, octal) ends in a label that is only digits or 0x digits.
  const last = labels[labels.length - 1]!;
  if (/^(0x[0-9a-f]*|[0-9]+)$/.test(last)) return false;
  if (['localhost', 'local', 'internal', 'lan', 'home', 'corp', 'intranet', 'localdomain', 'test', 'invalid'].includes(last)) return false;
  return /^[a-z0-9.-]+$/.test(host);
}

const address = z.string().refine(isSafeGatewayUrl, 'Alamat harus diawali https:// dan berupa nama situs huruf kecil, tanpa kata sandi atau nomor port');
const timeoutMs = z.number().int().min(1_000).max(60_000);
const sessionId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

const CONFIGS = {
  wazap: z.object({ baseUrl: address, sessionId, timeoutMs: timeoutMs.default(WA_DEFAULT_TIMEOUT_MS) }).strict(),
  starsender: z.object({ baseUrl: address.default(STARSENDER_URL), timeoutMs: timeoutMs.default(WA_DEFAULT_TIMEOUT_MS) }).strict(),
  fonnte: z.object({ baseUrl: address.default(FONNTE_URL), timeoutMs: timeoutMs.default(WA_DEFAULT_TIMEOUT_MS) }).strict(),
  watzap: z.object({ baseUrl: address.default(WATZAP_URL), sessionId, timeoutMs: timeoutMs.default(WA_DEFAULT_TIMEOUT_MS) }).strict(),
} as const;

/** The hosted address of a gateway that has one (Wazap is always given an address). */
export const waProviderDefaultUrl = (id: WaProviderId): string | undefined =>
  id === 'starsender' ? STARSENDER_URL : id === 'fonnte' ? FONNTE_URL : id === 'watzap' ? WATZAP_URL : undefined;

export const waProviderConfig = <Id extends WaProviderId>(id: Id): (typeof CONFIGS)[Id] => CONFIGS[id];

export interface WaProviderField {
  key: string;
  label: string;
  hint: string;
  /** Absent: not required (a default is used). */
  required: boolean;
  placeholder?: string;
}

export interface WaProviderDefinition {
  id: WaProviderId;
  label: string;
  description: string;
  fields: readonly WaProviderField[];
  secretLabel: string;
  secretHint: string;
}

const DEFINITIONS: Record<WaProviderId, WaProviderDefinition> = {
  wazap: {
    id: 'wazap',
    label: 'Wazap',
    description: 'Gateway di wazap.bolinggo.org. Isi alamat API, ID sesi, dan kunci API dari akun Wazap Anda.',
    fields: [
      { key: 'baseUrl', label: 'Alamat API', hint: 'Contoh: https://api-wazap.bolinggo.org/api/v1', required: true },
      { key: 'sessionId', label: 'ID sesi', hint: 'Ada di dashboard Wazap, di sesi WhatsApp yang dipakai.', required: true },
    ],
    secretLabel: 'Kunci API',
    secretHint: 'Dari akun Wazap Anda, dengan izin pesan keluar (messages:send).',
  },
  starsender: {
    id: 'starsender',
    label: 'StarSender',
    description: 'Gateway di starsender.online. Isi kunci API dari perangkat (nomor WhatsApp) di akun StarSender Anda.',
    fields: [
      { key: 'baseUrl', label: 'Alamat API', hint: `Biarkan kosong untuk memakai ${STARSENDER_URL}`, required: false, placeholder: STARSENDER_URL },
    ],
    secretLabel: 'Kunci API perangkat',
    secretHint: 'Ada di menu Perangkat pada dashboard StarSender.',
  },
  fonnte: {
    id: 'fonnte',
    label: 'Fonnte',
    description: 'Gateway di fonnte.com. Isi token perangkat (nomor WhatsApp) dari akun Fonnte Anda.',
    fields: [
      { key: 'baseUrl', label: 'Alamat API', hint: `Biarkan kosong untuk memakai ${FONNTE_URL}`, required: false, placeholder: FONNTE_URL },
    ],
    secretLabel: 'Token perangkat',
    secretHint: 'Ada di menu Device pada dashboard Fonnte. Siapa pun yang memegang token bisa mengirim pesan dari nomor Anda.',
  },
  watzap: {
    id: 'watzap',
    label: 'WatZap',
    description: 'Gateway di watzap.id. Isi Number Key nomor yang dipakai, dan API Key akun dari area member WatZap.',
    fields: [
      { key: 'baseUrl', label: 'Alamat API', hint: `Biarkan kosong untuk memakai ${WATZAP_URL}`, required: false, placeholder: WATZAP_URL },
      { key: 'sessionId', label: 'Number Key', hint: 'Ada di menu WhatsApp, tab API, pada nomor yang dipakai.', required: true },
    ],
    secretLabel: 'API Key akun',
    secretHint: 'Ada di menu Integrations, API Key, di area member WatZap.',
  },
};

export const waProviderDefinition = (id: WaProviderId): WaProviderDefinition => DEFINITIONS[id];
