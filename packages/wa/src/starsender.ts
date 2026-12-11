/**
 * StarSender (starsender.online), a hosted WhatsApp gateway.
 * API per https://docs.starsender.online/docs/message-api/kirim-pesan: POST {base}/send with the device key as the
 * `Authorization` header (no "Bearer"), JSON `{ messageType: 'text', to, body }`, answer `{ success: true, data: {}, message }`.
 * Not documented on that page, so handled cautiously: the id of the message (we derive one) and the error codes (only 408, 429
 * and 5xx are retried). StarSender has no idempotency header, so a retry after a timeout can send the text twice.
 */
import { createHash } from 'node:crypto';
import { GuardedFetchError } from './guarded-fetch';
import type { TextMessage, WhatsAppSender } from './types';

export const STARSENDER_DEFAULT_URL = 'https://api.starsender.online/api';

export interface StarSenderOptions {
  /** Default: the hosted service. */
  baseUrl?: string;
  /** The key of one connected device (WhatsApp number). */
  apiKey: string;
  timeoutMs?: number;
  /** For an address someone else typed: a `fetch` that refuses private addresses (see guarded-fetch). Default: the global one. */
  fetch?: typeof fetch;
}

/** The message holds only the HTTP status and a code of ours, never the recipient, the text or StarSender's own wording. */
export class StarSenderError extends Error {
  readonly status: number | undefined;
  readonly code: string;
  /** False when sending again cannot help (bad key, rejected request); the worker then stops retrying. */
  readonly retryable: boolean;

  constructor(message: string, { status, code, retryable }: { status?: number; code: string; retryable?: boolean }) {
    super(`${message} (${status ?? 'no response'} ${code})`);
    this.name = 'StarSenderError';
    this.status = status;
    this.code = code;
    this.retryable = retryable ?? (status === undefined || status === 408 || status === 429 || status >= 500);
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

function field(value: unknown, ...path: string[]): unknown {
  let current = value;
  for (const key of path) {
    if (typeof current !== 'object' || current === null) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

export class StarSenderAdapter implements WhatsAppSender {
  readonly provider = 'starsender';
  private readonly endpoint: string;
  private readonly timeoutMs: number;

  constructor(private readonly options: StarSenderOptions) {
    const base = options.baseUrl ?? STARSENDER_DEFAULT_URL;
    if (!base) throw new Error('StarSender needs an address');
    if (!options.apiKey) throw new Error('StarSender needs a device key');
    this.endpoint = `${base.replace(/\/+$/, '')}/send`;
    this.timeoutMs = options.timeoutMs ?? 15_000;
  }

  async sendText({ to, text, idempotencyKey }: TextMessage): Promise<{ messageId: string }> {
    let response: Response;
    try {
      response = await (this.options.fetch ?? fetch)(this.endpoint, {
        method: 'POST',
        headers: { authorization: this.options.apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({ messageType: 'text', to: to.replace(/^\+/, ''), body: text }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      // No `cause`: fetch errors can carry the request.
      // The address itself was refused (not public, an IP number, not https): another try cannot help.
      if (error instanceof GuardedFetchError && error.blocked) throw new StarSenderError('StarSender address was refused', { code: 'BLOCKED', retryable: false });
      const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      throw new StarSenderError(timedOut ? 'StarSender did not answer in time' : 'StarSender could not be reached', {
        code: timedOut ? 'TIMEOUT' : 'NETWORK',
      });
    }

    if (!response.ok) {
      throw new StarSenderError('StarSender refused the message', { status: response.status, code: `HTTP_${response.status}` });
    }
    const body = await readJson(response);
    if (body === undefined) throw new StarSenderError('StarSender answered with something unreadable', { status: 502, code: 'BAD_RESPONSE' });
    // A 200 can still carry a refusal.
    if (field(body, 'success') !== true) throw new StarSenderError('StarSender refused the message', { status: response.status, code: 'REJECTED' });

    const given = field(body, 'data', 'id') ?? field(body, 'data', 'message_id');
    if (typeof given === 'string' && given !== '') return { messageId: given };
    // No id in the answer: one notification keeps one id across retries, without writing the recipient into it.
    const seed = idempotencyKey ?? `${Date.now()}-${Math.random()}`;
    return { messageId: `starsender:${createHash('sha256').update(seed).digest('hex').slice(0, 24)}` };
  }
}
