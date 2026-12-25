import { apiSchema } from '@bakulanku/shared';
import type { z } from 'zod';
import { endpoints, type EndpointName, type Endpoints } from './endpoints';
import { ApiError, ConnectionError, MESSAGES, isReauthRequired } from './errors';

type Input<E> =
  (E extends { params: infer P extends z.ZodType } ? { params: z.input<P> } : unknown)
  & (E extends { query: infer Q extends z.ZodType } ? { query?: z.input<Q> } : unknown)
  & (E extends { body: infer B extends z.ZodType } ? { body: z.input<B> } : unknown)
  // Create the key once per user action and reuse it on retry, so a resend never makes a duplicate.
  & (E extends { idempotent: true } ? { idempotencyKey: string } : unknown)
  & (E extends { orderToken: true } ? { orderToken?: string } : unknown)
  & { signal?: AbortSignal };

export type RequestInput<K extends EndpointName> = Input<Endpoints[K]>;
export type ResponseOf<K extends EndpointName> =
  Endpoints[K] extends { response: infer R extends z.ZodType } ? z.output<R> : undefined;

type Args<K extends EndpointName> = object extends RequestInput<K> ? [input?: RequestInput<K>] : [input: RequestInput<K>];

export interface ApiClientOptions {
  fetch?: typeof fetch;
  /** Same-origin proxy to the API (see next.config.ts), so the session cookie just works. */
  baseUrl?: string;
  /** A request with no answer after this long counts as a weak signal. */
  timeoutMs?: number;
  isOnline?: () => boolean;
  /**
   * A sensitive action answers 403 `reauth_required` until the owner confirms with a WhatsApp code. This is asked once:
   * resolve true when the code was accepted (the same request is then sent again) and false when the person gave up.
   */
  onReauthRequired?: () => Promise<boolean>;
  /** The server no longer knows the session (idle, expired, signed out elsewhere). Told once per such answer; the error is still thrown. */
  onSessionEnded?: (why: { replaced: boolean }) => void;
}

interface LooseInput {
  params?: Record<string, string>;
  query?: Record<string, unknown>;
  body?: unknown;
  idempotencyKey?: string;
  orderToken?: string;
  signal?: AbortSignal;
}

const TIMEOUT_REASON = Symbol('timeout');
/** Calls whose 401 is part of their own screen (login, loading who is signed in, signing out), not a session that ended. */
const OWN_SIGN_IN_SCREEN = new Set<EndpointName>(['getMe', 'logout', 'logoutAll', 'requestOtp', 'verifyOtp', 'adminLogin']);

/**
 * Reads without input that every part of a page may ask for at the same moment (the footer and the contact buttons
 * want the support contact; the header and the page both want who is signed in). They share one request while it is
 * on its way. Only these two: they need no input, and a shared answer is never kept once it has arrived.
 */
const SHARED_READS = new Set<EndpointName>(['getSupportContact', 'getMe']);

export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

function buildUrl(baseUrl: string, path: string, input: LooseInput): string {
  const filled = path.replace(/:(\w+)/g, (_, key: string) => {
    const value = input.params?.[key];
    if (value === undefined) throw new TypeError(`Missing path parameter: ${key}`);
    return encodeURIComponent(value);
  });
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(input.query ?? {})) {
    if (value !== undefined && value !== null) search.set(key, String(value));
  }
  const query = search.toString();
  return `${baseUrl}${filled}${query ? `?${query}` : ''}`;
}

function retryAfter(response: Response): number | undefined {
  const seconds = Number(response.headers.get('retry-after'));
  return Number.isInteger(seconds) && seconds > 0 ? seconds : undefined;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

export function createApiClient(options: ApiClientOptions = {}) {
  const doFetch = options.fetch ?? ((url, init) => globalThis.fetch(url, init));
  const baseUrl = options.baseUrl ?? '/api';
  const timeoutMs = options.timeoutMs ?? 20_000;
  const isOnline = options.isOnline ?? (() => typeof navigator === 'undefined' || navigator.onLine !== false);

  const sharedReads = new Map<EndpointName, Promise<unknown>>();

  /** Gives one caller its own way out of a request it shares with others: leaving never cancels the request itself. */
  function withOwnSignal<T>(shared: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
    if (!signal) return shared;
    if (signal.aborted) return Promise.reject(signal.reason);
    return new Promise<T>((resolve, reject) => {
      const leave = () => reject(signal.reason);
      signal.addEventListener('abort', leave, { once: true });
      shared.then(resolve, reject).finally(() => signal.removeEventListener('abort', leave));
    });
  }

  async function request<K extends EndpointName>(name: K, ...args: Args<K>): Promise<ResponseOf<K>> {
    if (endpoints[name].method !== 'GET') {
      // Signing in or out, or saving something, can change what a read says: never hand out an answer asked for before.
      // Cleared again when it is over: a read that began while it was running may have seen the old session.
      sharedReads.clear();
      try {
        return await requestOnce(name, ...args);
      } finally {
        sharedReads.clear();
      }
    }
    if (!SHARED_READS.has(name)) return requestOnce(name, ...args);

    const signal = (args[0] as LooseInput | undefined)?.signal;
    let running = sharedReads.get(name);
    if (!running) {
      // Started without anybody's signal: one caller leaving must not cancel the answer the others wait for.
      const started: Promise<unknown> = requestOnce(name, ...([] as unknown as Args<K>)).finally(() => {
        if (sharedReads.get(name) === started) sharedReads.delete(name);
      });
      // Whoever joins handles the outcome; if the only caller already left, nobody does, and that is fine.
      started.catch(() => {});
      sharedReads.set(name, started);
      running = started;
    }
    return withOwnSignal(running as Promise<ResponseOf<K>>, signal);
  }

  async function requestOnce<K extends EndpointName>(name: K, ...args: Args<K>): Promise<ResponseOf<K>> {
    try {
      return await send(name, ...args);
    } catch (error) {
      const confirming = name === 'requestReauth' || name === 'verifyReauth';
      if (!isReauthRequired(error) || confirming || !(await options.onReauthRequired?.())) throw error;
      // Same input, so the same Idempotency-Key: if the first try had gone through, it cannot happen twice.
      return send(name, ...args);
    }
  }

  async function send<K extends EndpointName>(name: K, ...[maybeInput]: Args<K>): Promise<ResponseOf<K>> {
    const endpoint: { method: string; path: string; response?: z.ZodType } = endpoints[name];
    const input = (maybeInput ?? {}) as LooseInput;
    if (!isOnline()) throw new ConnectionError('offline');

    const headers = new Headers({ accept: 'application/json' });
    if (input.body !== undefined) headers.set('content-type', 'application/json');
    if (input.idempotencyKey) headers.set('idempotency-key', input.idempotencyKey);
    if (input.orderToken) headers.set('x-order-token', input.orderToken);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(TIMEOUT_REASON), timeoutMs);
    const forwardAbort = () => controller.abort(input.signal?.reason);
    input.signal?.addEventListener('abort', forwardAbort, { once: true });

    let response: Response;
    try {
      response = await doFetch(buildUrl(baseUrl, endpoint.path, input), {
        method: endpoint.method,
        headers,
        body: input.body === undefined ? undefined : JSON.stringify(input.body),
        credentials: 'same-origin',
        signal: controller.signal,
      });
    } catch (error) {
      if (input.signal?.aborted) throw input.signal.reason;
      throw new ConnectionError(controller.signal.reason === TIMEOUT_REASON ? 'timeout' : 'network', { cause: error });
    } finally {
      clearTimeout(timer);
      input.signal?.removeEventListener('abort', forwardAbort);
    }

    if (!response.ok) {
      const parsed = apiSchema.errorSchema.safeParse(await readJson(response));
      if (parsed.success) {
        const { code, message } = parsed.data.error;
        if (response.status === 401 && (code === 'perlu_masuk' || code === 'sesi_diganti') && !OWN_SIGN_IN_SCREEN.has(name)) {
          options.onSessionEnded?.({ replaced: code === 'sesi_diganti' });
        }
        throw new ApiError(response.status, code, message, retryAfter(response));
      }
      throw response.status >= 500
        ? new ApiError(response.status, 'server_bermasalah', MESSAGES.server)
        : new ApiError(response.status, 'galat_tidak_dikenal', MESSAGES.unknown);
    }

    if (!endpoint.response || response.status === 204) return undefined as ResponseOf<K>;
    const parsed = endpoint.response.safeParse(await readJson(response));
    if (!parsed.success) throw new ApiError(response.status, 'respons_tidak_valid', MESSAGES.invalidResponse);
    return parsed.data as ResponseOf<K>;
  }

  return { request };
}

export type ApiClient = ReturnType<typeof createApiClient>;

/** The client the app uses in the browser. */
export const api = createApiClient({ onReauthRequired: () => askForReauth(), onSessionEnded: (why) => sessionEndedHandler?.(why) });

let sessionEndedHandler: ((why: { replaced: boolean }) => void) | undefined;
/** The "session ended" sheet registers itself here while it is on screen (see `SessionEndedProvider`). */
export function setSessionEndedHandler(handler: ((why: { replaced: boolean }) => void) | undefined) {
  sessionEndedHandler = handler;
}

let reauthHandler: (() => Promise<boolean>) | undefined;
/** The confirmation dialog registers itself here while it is on screen (see `ReauthProvider`). */
export function setReauthHandler(handler: (() => Promise<boolean>) | undefined) {
  reauthHandler = handler;
}
async function askForReauth(): Promise<boolean> {
  return reauthHandler ? reauthHandler() : false;
}
