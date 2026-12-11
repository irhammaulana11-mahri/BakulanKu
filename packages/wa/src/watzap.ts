/**
 * WatZap (watzap.id), a hosted WhatsApp gateway. Not the same service as `wazap.ts`.
 * API per https://docs.watzap.id: POST {base}/send_message with NO auth header; the account key and the key of the number go in the
 * JSON body `{ api_key, number_key, phone_no, message }`. The HTTP status is always 200: the answer's `status` says what happened
 * ("200" sent; "1001" bad parameters, "1002" wrong account key, "1003" number key unknown or package expired, "1004" number of another
 * account, "1005" number offline, "3001" package too small; `false` for the rate limit). No message id, and no idempotency key:
 * WatZap's own advice is to check before sending again, so a retry after a timeout can send the text twice.
 */
import { createHash } from 'node:crypto';
import { GuardedFetchError } from './guarded-fetch';
import type { TextMessage, WhatsAppSender } from './types';

export const WATZAP_DEFAULT_URL = 'https://api.watzap.id/v1';

export interface WatZapOptions {
  /** Default: the hosted service. */
  baseUrl?: string;
  /** The account key (member area, Integrations). */
  apiKey: string;
  /** The key of the WhatsApp number (not secret by itself: it does nothing without the account key). */
  numberKey: string;
  timeoutMs?: number;
  /** For an address someone else typed: a `fetch` that refuses private addresses (see guarded-fetch). Default: the global one. */
  fetch?: typeof fetch;
}

/** The message holds only the HTTP status and a code of ours, never the recipient, the text or WatZap's own wording. */
export class WatZapError extends Error {
  readonly status: number | undefined;
  readonly code: string;
  readonly retryable: boolean;

  constructor(message: string, { status, code, retryable }: { status?: number; code: string; retryable?: boolean }) {
    super(`${message} (${status ?? 'no response'} ${code})`);
    this.name = 'WatZapError';
    this.status = status;
    this.code = code;
    this.retryable = retryable ?? (status === undefined || status === 408 || status === 429 || status >= 500);
  }
}

export class WatZapAdapter implements WhatsAppSender {
  readonly provider = 'watzap';
  private readonly endpoint: string;
  private readonly timeoutMs: number;

  constructor(private readonly options: WatZapOptions) {
    const base = options.baseUrl ?? WATZAP_DEFAULT_URL;
    if (!base) throw new Error('WatZap needs an address');
    if (!options.apiKey) throw new Error('WatZap needs an account key');
    if (!options.numberKey) throw new Error('WatZap needs a number key');
    this.endpoint = `${base.replace(/\/+$/, '')}/send_message`;
    this.timeoutMs = options.timeoutMs ?? 15_000;
  }

  async sendText({ to, text, idempotencyKey }: TextMessage): Promise<{ messageId: string }> {
    let response: Response;
    try {
      response = await (this.options.fetch ?? fetch)(this.endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ api_key: this.options.apiKey, number_key: this.options.numberKey, phone_no: to.replace(/^\+/, ''), message: text }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      if (error instanceof GuardedFetchError && error.blocked) throw new WatZapError('WatZap address was refused', { code: 'BLOCKED', retryable: false });
      const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      throw new WatZapError(timedOut ? 'WatZap did not answer in time' : 'WatZap could not be reached', { code: timedOut ? 'TIMEOUT' : 'NETWORK' });
    }

    if (!response.ok) throw new WatZapError('WatZap refused the message', { status: response.status, code: `HTTP_${response.status}` });
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      body = undefined;
    }
    if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new WatZapError('WatZap answered with something unreadable', { status: 502, code: 'BAD_RESPONSE' });
    const status = (body as Record<string, unknown>).status;
    if (String(status) === '200') {
      return { messageId: `watzap:${createHash('sha256').update(idempotencyKey ?? `${Date.now()}-${Math.random()}`).digest('hex').slice(0, 24)}` };
    }
    // The key or the number is wrong: the owner has to look at the session (the same as a 401 elsewhere).
    if (['1002', '1003', '1004'].includes(String(status))) throw new WatZapError('WatZap refused the keys', { status: 401, code: 'KEYS', retryable: false });
    // The number is offline: it may be back soon.
    if (String(status) === '1005') throw new WatZapError('The WhatsApp number is offline', { status: 503, code: 'OFFLINE', retryable: true });
    // Over the limit (30 a minute for one number): later.
    if (status === false) throw new WatZapError('WatZap limit reached', { status: 429, code: 'LIMIT', retryable: true });
    throw new WatZapError('WatZap refused the message', { status: 200, code: 'REJECTED', retryable: false });
  }
}
