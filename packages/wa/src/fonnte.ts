/**
 * Fonnte (fonnte.com), a hosted WhatsApp gateway.
 * API per https://docs.fonnte.com/api-send-message/: POST {base}/send with the device token as the `Authorization` header (no
 * "Bearer"), a form body `target`, `message`, `countryCode` (strings), answer `{ status: true, id: ['80367170'], detail, requestid }`
 * or `{ status: false, reason }` (the key is sometimes written `Status`). The docs list no HTTP status codes. There is no
 * idempotency key, so a retry after a timeout can send the text twice.
 */
import { GuardedFetchError } from './guarded-fetch';
import type { TextMessage, WhatsAppSender } from './types';

export const FONNTE_DEFAULT_URL = 'https://api.fonnte.com';

export interface FonnteOptions {
  /** Default: the hosted service. */
  baseUrl?: string;
  /** The token of one device (WhatsApp number). */
  apiKey: string;
  timeoutMs?: number;
  /** For an address someone else typed: a `fetch` that refuses private addresses (see guarded-fetch). Default: the global one. */
  fetch?: typeof fetch;
}

/** The message holds only the HTTP status and a code of ours, never the recipient, the text or Fonnte's own wording. */
export class FonnteError extends Error {
  readonly status: number | undefined;
  readonly code: string;
  readonly retryable: boolean;

  constructor(message: string, { status, code, retryable }: { status?: number; code: string; retryable?: boolean }) {
    super(`${message} (${status ?? 'no response'} ${code})`);
    this.name = 'FonnteError';
    this.status = status;
    this.code = code;
    this.retryable = retryable ?? (status === undefined || status === 408 || status === 429 || status >= 500);
  }
}

const read = (value: unknown, ...path: string[]): unknown => {
  let current = value;
  for (const key of path) {
    if (typeof current !== 'object' || current === null) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
};

export class FonnteAdapter implements WhatsAppSender {
  readonly provider = 'fonnte';
  private readonly endpoint: string;
  private readonly timeoutMs: number;

  constructor(private readonly options: FonnteOptions) {
    const base = options.baseUrl ?? FONNTE_DEFAULT_URL;
    if (!base) throw new Error('Fonnte needs an address');
    if (!options.apiKey) throw new Error('Fonnte needs a device token');
    this.endpoint = `${base.replace(/\/+$/, '')}/send`;
    this.timeoutMs = options.timeoutMs ?? 15_000;
  }

  async sendText({ to, text }: TextMessage): Promise<{ messageId: string }> {
    let response: Response;
    try {
      response = await (this.options.fetch ?? fetch)(this.endpoint, {
        method: 'POST',
        // `target` and `countryCode` must be strings; the number is already international, so no leading 0 is replaced.
        headers: { authorization: this.options.apiKey, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ target: to.replace(/^\+/, ''), message: text, countryCode: '0' }).toString(),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      if (error instanceof GuardedFetchError && error.blocked) throw new FonnteError('Fonnte address was refused', { code: 'BLOCKED', retryable: false });
      const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      throw new FonnteError(timedOut ? 'Fonnte did not answer in time' : 'Fonnte could not be reached', { code: timedOut ? 'TIMEOUT' : 'NETWORK' });
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      body = undefined;
    }
    const reason = String(read(body, 'reason') ?? '').toLowerCase();
    // Fonnte answers a refusal with `status: false`; the key is `Status` in some examples.
    const refused = read(body, 'status') === false || read(body, 'Status') === false;
    if (response.status === 401 || response.status === 403 || (refused && reason === 'token invalid')) {
      throw new FonnteError('Fonnte refused the token', { status: 401, code: 'TOKEN', retryable: false });
    }
    if (!response.ok) throw new FonnteError('Fonnte refused the message', { status: response.status, code: `HTTP_${response.status}` });
    if (body === undefined) throw new FonnteError('Fonnte answered with something unreadable', { status: 502, code: 'BAD_RESPONSE' });
    if (read(body, 'status') !== true && read(body, 'Status') !== true) throw new FonnteError('Fonnte refused the message', { status: response.status, code: 'REJECTED', retryable: false });

    const ids = read(body, 'id');
    const first = Array.isArray(ids) ? ids[0] : ids;
    if ((typeof first === 'string' && first !== '') || typeof first === 'number') return { messageId: String(first) };
    const request = read(body, 'requestid');
    return { messageId: `fonnte:${typeof request === 'number' || typeof request === 'string' ? request : Date.now()}` };
  }
}
