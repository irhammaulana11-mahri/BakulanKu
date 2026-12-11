/**
 * WAZAP (wazap.bolinggo.org), the hosted WhatsApp gateway chosen for the MVP.
 * API per https://wazap.bolinggo.org/docs: POST {base}/messages/send with `X-API-Key`,
 * body `{ session_id, to, type: 'text', message }`, `to` in international form without "+",
 * answer 202 `{ success: true, data: { job_id } }` (queued, not yet delivered).
 */
import { GuardedFetchError } from './guarded-fetch';
import type { TextMessage, WhatsAppSender } from './types';

export interface WazapOptions {
  /** e.g. https://api-wazap.bolinggo.org/api/v1 */
  baseUrl: string;
  /** API key with the `messages:send` scope. */
  apiKey: string;
  /** The connected WhatsApp session (one linked number). */
  sessionId: string;
  timeoutMs?: number;
  /** For an address someone else typed: a `fetch` that refuses private addresses (see guarded-fetch). Default: the global one. */
  fetch?: typeof fetch;
}

/**
 * Failure talking to WAZAP. The message holds only the HTTP status and WAZAP's error code,
 * never the recipient, the text or WAZAP's free-text error (it may echo the number).
 */
export class WazapError extends Error {
  readonly status: number | undefined;
  readonly code: string;
  /** False when sending again cannot help (bad key, rejected request); the worker then stops retrying. */
  readonly retryable: boolean;

  constructor(message: string, { status, code, retryable }: { status?: number; code: string; retryable?: boolean }) {
    super(`${message} (${status ?? 'no response'} ${code})`);
    this.name = 'WazapError';
    this.status = status;
    this.code = code;
    // 408 timeout, 409 session not connected / quota, 429 rate limit, 5xx: may work later.
    this.retryable = retryable ?? (status === undefined || status === 408 || status === 409 || status === 429 || status >= 500);
  }
}

const ERROR_CODE = /^[A-Z][A-Z0-9_]{0,63}$/;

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

export class WazapAdapter implements WhatsAppSender {
  readonly provider = 'wazap';
  private readonly endpoint: string;
  private readonly timeoutMs: number;

  constructor(private readonly options: WazapOptions) {
    if (!options.baseUrl) throw new Error('WAZAP needs WA_WAZAP_URL');
    if (!options.apiKey) throw new Error('WAZAP needs WA_WAZAP_TOKEN');
    if (!options.sessionId) throw new Error('WAZAP needs WA_WAZAP_SESSION_ID');
    this.endpoint = `${options.baseUrl.replace(/\/+$/, '')}/messages/send`;
    this.timeoutMs = options.timeoutMs ?? 15_000;
  }

  async sendText({ to, text, idempotencyKey }: TextMessage): Promise<{ messageId: string }> {
    const headers: Record<string, string> = { 'x-api-key': this.options.apiKey, 'content-type': 'application/json' };
    if (idempotencyKey) headers['idempotency-key'] = idempotencyKey;

    let response: Response;
    try {
      response = await (this.options.fetch ?? fetch)(this.endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({ session_id: this.options.sessionId, to: to.replace(/^\+/, ''), type: 'text', message: text }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      // No `cause`: fetch errors can carry the request.
      // The address itself was refused (not public, an IP number, not https): another try cannot help.
      if (error instanceof GuardedFetchError && error.blocked) throw new WazapError('WAZAP address was refused', { code: 'BLOCKED', retryable: false });
      const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      throw new WazapError(timedOut ? 'WAZAP did not answer in time' : 'WAZAP could not be reached', {
        code: timedOut ? 'TIMEOUT' : 'NETWORK',
      });
    }

    const body = await readJson(response);
    if (!response.ok) {
      const code = field(body, 'error', 'code');
      throw new WazapError('WAZAP refused the message', {
        status: response.status, code: typeof code === 'string' && ERROR_CODE.test(code) ? code : 'UNKNOWN',
      });
    }
    const jobId = field(body, 'data', 'job_id');
    if (typeof jobId !== 'string' || jobId === '') {
      throw new WazapError('WAZAP answered without a job id', { status: 502, code: 'BAD_RESPONSE' });
    }
    return { messageId: jobId };
  }
}
