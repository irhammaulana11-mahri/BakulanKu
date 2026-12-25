/** Errors the API client throws. Every one carries a message that can be shown to the user as is. */

export const MESSAGES = {
  offline: 'Tidak ada sinyal. Periksa internet Anda, lalu coba lagi.',
  timeout: 'Sinyal lemah, permintaan terlalu lama. Coba lagi.',
  server: 'Server sedang bermasalah. Coba lagi sebentar lagi.',
  invalidResponse: 'Jawaban server tidak bisa dibaca. Coba lagi.',
  unknown: 'Terjadi kesalahan. Coba lagi.',
} as const;

/**
 * Codes the API is known to send (see docs/api.md). Other codes may appear; always show `message`.
 * 400 input_tidak_valid, kode_salah, kode_tidak_berlaku · 401 perlu_masuk, sesi_diganti · 403 tidak_diizinkan,
 * fitur_paket, asal_tidak_diizinkan, reauth_required · 404 toko_tidak_ditemukan · 429 terlalu_sering · 501 belum_tersedia
 */
export type ApiErrorCode =
  | 'input_tidak_valid' | 'kode_salah' | 'kode_tidak_berlaku' | 'perlu_masuk' | 'sesi_diganti' | 'tidak_diizinkan' | 'fitur_paket'
  | 'asal_tidak_diizinkan' | 'reauth_required' | 'toko_tidak_ditemukan' | 'terlalu_sering' | 'belum_tersedia'
  // Made by the client itself when the answer has no usable error.
  | 'server_bermasalah' | 'galat_tidak_dikenal' | 'respons_tidak_valid'
  | (string & {});

/** The server answered with an error. `message` comes from the API and is already in Indonesian. */
export class ApiError extends Error {
  override readonly name = 'ApiError';
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    /** From Retry-After on 429: how long to wait before trying again. */
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

export type ConnectionFailure = 'offline' | 'network' | 'timeout';

/** The request never got an answer: no signal, dropped connection, or too slow. Safe to retry. */
export class ConnectionError extends Error {
  override readonly name = 'ConnectionError';
  constructor(readonly reason: ConnectionFailure, options?: ErrorOptions) {
    super(reason === 'timeout' ? MESSAGES.timeout : MESSAGES.offline, options);
  }
}

export function isConnectionError(error: unknown): error is ConnectionError {
  return error instanceof ConnectionError;
}

/** True when trying again may succeed: no answer, rate limit, or a server-side failure. */
export function isRetryable(error: unknown): boolean {
  if (error instanceof ConnectionError) return true;
  if (error instanceof ApiError) return error.status === 429 || error.status >= 500;
  return false;
}

/** A sensitive action needs a fresh WhatsApp code first (rule 4): confirm, then repeat the action. */
export function isReauthRequired(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403 && error.code === 'reauth_required';
}

/** The session is missing or expired: send the user to the login screen. */
export function isLoginRequired(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 401 || error.code === 'perlu_masuk');
}

/** Text to show for any thrown value. Never shows raw technical errors. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError || error instanceof ConnectionError) return error.message;
  return MESSAGES.unknown;
}
