import { describe, expect, it, vi } from 'vitest';
import { ApiError, ConnectionError, createApiClient, errorMessage, isLoginRequired, isRetryable } from '@/lib/api';

const STORE_ID = '0b9f3f1e-8f4c-4c38-9a53-1f6f0c1c2a10';
const PRODUCT_ID = '6d1f0a2e-4b7c-4f6e-8a1d-2c3b4a5d6e7f';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function fakeFetch(...responses: (Response | Error)[]) {
  const fn = vi.fn<typeof fetch>(async () => {
    const next = responses.shift();
    if (!next) throw new Error('no more fake responses');
    if (next instanceof Error) throw next;
    return next;
  });
  return fn;
}

const lastCall = (fn: ReturnType<typeof fakeFetch>) => {
  const [url, init] = fn.mock.calls.at(-1)!;
  return { url: String(url), init: init!, headers: new Headers(init!.headers) };
};

const markets = { items: [{ id: STORE_ID, name: 'Pasar Gede', city: 'Surakarta' }] };

describe('api client: requests', () => {
  it('calls the same-origin proxy with cookies and parses the response', async () => {
    const fetch = fakeFetch(json(200, markets));
    const api = createApiClient({ fetch });
    await expect(api.request('listMarkets')).resolves.toEqual(markets);
    const { url, init } = lastCall(fetch);
    expect(url).toBe('/api/v1/markets');
    expect(init.method).toBe('GET');
    expect(init.credentials).toBe('same-origin');
  });

  it('fills path params (encoded) and query string, skipping undefined values', async () => {
    const fetch = fakeFetch(json(200, { items: [], nextCursor: null }));
    const api = createApiClient({ fetch });
    await api.request('listMerchantOrders', { params: { storeId: STORE_ID }, query: { status: 'baru', cursor: undefined } });
    expect(lastCall(fetch).url).toBe(`/api/v1/merchant/stores/${STORE_ID}/orders?status=baru`);

    const fetch2 = fakeFetch(json(404, { error: { code: 'tidak_ditemukan', message: 'Toko tidak ditemukan' } }));
    await createApiClient({ fetch: fetch2 }).request('getStore', { params: { slug: 'a b/c' } }).catch(() => {});
    expect(lastCall(fetch2).url).toBe('/api/v1/stores/a%20b%2Fc');
  });

  it('sends a JSON body', async () => {
    const fetch = fakeFetch(json(200, { resendAfterSeconds: 45, expiresInSeconds: 300 }));
    await createApiClient({ fetch }).request('requestOtp', { body: { phone: '081234567890' } });
    const { init, headers } = lastCall(fetch);
    expect(init.method).toBe('POST');
    expect(headers.get('content-type')).toBe('application/json');
    expect(JSON.parse(String(init.body))).toEqual({ phone: '081234567890' });
  });

  it('sends the Idempotency-Key the caller chose, so a retry reuses it', async () => {
    const created = {
      id: PRODUCT_ID, category: 'kulakan', amount: 50000, note: null, date: '2026-12-07', channel: 'tunai',
      voidedAt: null, createdAt: '2026-12-07T01:00:00.000Z',
    };
    const fetch = fakeFetch(new TypeError('Failed to fetch'), json(201, created));
    const api = createApiClient({ fetch });
    const input = {
      params: { storeId: STORE_ID }, idempotencyKey: 'key-12345678', body: { category: 'kulakan' as const, amount: 50000 },
    };
    await expect(api.request('createExpense', input)).rejects.toBeInstanceOf(ConnectionError);
    await expect(api.request('createExpense', input)).resolves.toEqual(created);
    expect(fetch.mock.calls.map(([, init]) => new Headers(init!.headers).get('idempotency-key')))
      .toEqual(['key-12345678', 'key-12345678']);
  });

  it('sends the order token header only when given', async () => {
    const fetch = fakeFetch(json(500, {}), json(500, {}));
    const api = createApiClient({ fetch });
    await api.request('getOrder', { params: { orderId: STORE_ID }, orderToken: 'secret-token' }).catch(() => {});
    expect(lastCall(fetch).headers.get('x-order-token')).toBe('secret-token');
    await api.request('getOrder', { params: { orderId: STORE_ID } }).catch(() => {});
    expect(lastCall(fetch).headers.has('x-order-token')).toBe(false);
  });

  it('resolves 204 responses to undefined', async () => {
    const fetch = fakeFetch(new Response(null, { status: 204 }));
    await expect(createApiClient({ fetch }).request('logout')).resolves.toBeUndefined();
  });
});

describe('api client: errors', () => {
  it('turns { error: { code, message } } into an ApiError with the Indonesian message', async () => {
    const fetch = fakeFetch(json(403, { error: { code: 'tidak_diizinkan', message: 'Anda tidak punya izin untuk ini' } }));
    const error = await createApiClient({ fetch }).request('getMe').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 403, code: 'tidak_diizinkan', message: 'Anda tidak punya izin untuk ini' });
    expect(isRetryable(error)).toBe(false);
    expect(errorMessage(error)).toBe('Anda tidak punya izin untuk ini');
  });

  it('keeps Retry-After of a rate limit so the screen can say when to try again', async () => {
    const response = json(429, { error: { code: 'terlalu_sering', message: 'Terlalu sering. Coba lagi nanti.' } });
    response.headers.set('retry-after', '45');
    const error = await createApiClient({ fetch: fakeFetch(response) })
      .request('requestOtp', { body: { phone: '081234567890' } }).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 429, code: 'terlalu_sering', retryAfterSeconds: 45 });
    expect(isRetryable(error)).toBe(true);
  });

  it('marks an expired session so the app can send the user to log in', async () => {
    const fetch = fakeFetch(json(401, { error: { code: 'perlu_masuk', message: 'Silakan masuk dulu' } }));
    const error = await createApiClient({ fetch }).request('getMe').catch((e: unknown) => e);
    expect(isLoginRequired(error)).toBe(true);
    expect(isLoginRequired(new ApiError(403, 'tidak_diizinkan', 'x'))).toBe(false);
  });

  it('gives a friendly message when the server answers without the error shape', async () => {
    const fetch = fakeFetch(new Response('<html>Bad Gateway</html>', { status: 502 }));
    const error = await createApiClient({ fetch }).request('getMe').catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 502, code: 'server_bermasalah' });
    expect(isRetryable(error)).toBe(true);
    expect(errorMessage(error)).toMatch(/server/i);
  });

  it('rejects a success response that does not match the schema', async () => {
    const fetch = fakeFetch(json(200, { items: [{ id: 'not-a-uuid' }] }));
    const error = await createApiClient({ fetch }).request('listMarkets').catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'respons_tidak_valid' });
  });

  it('reports a failed fetch as no connection, with a retryable Indonesian message', async () => {
    const fetch = fakeFetch(new TypeError('Failed to fetch'));
    const error = await createApiClient({ fetch }).request('getMe').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConnectionError);
    expect(error).toMatchObject({ reason: 'network' });
    expect(isRetryable(error)).toBe(true);
    expect(errorMessage(error)).toBe('Tidak ada sinyal. Periksa internet Anda, lalu coba lagi.');
  });

  it('does not even try when the phone is offline', async () => {
    const fetch = fakeFetch();
    const error = await createApiClient({ fetch, isOnline: () => false }).request('getMe').catch((e: unknown) => e);
    expect(error).toMatchObject({ reason: 'offline' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('gives up on a slow request and calls it a weak signal', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>((_url, init) => new Promise((_resolve, reject) => {
      init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason));
    }));
    const error = await createApiClient({ fetch, timeoutMs: 10 }).request('getMe').catch((e: unknown) => e);
    expect(error).toMatchObject({ reason: 'timeout' });
    expect(errorMessage(error)).toMatch(/sinyal lemah/i);
  });

  it('passes the caller abort through untouched', async () => {
    const controller = new AbortController();
    const fetch = vi.fn<typeof globalThis.fetch>((_url, init) => new Promise((_resolve, reject) => {
      init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason));
    }));
    const pending = createApiClient({ fetch }).request('getMe', { signal: controller.signal }).catch((e: unknown) => e);
    controller.abort();
    const error = await pending;
    expect(error).not.toBeInstanceOf(ConnectionError);
    expect((error as Error).name).toBe('AbortError');
  });

  it('has a fallback message for anything else', () => {
    expect(errorMessage(new Error('boom'))).toBe('Terjadi kesalahan. Coba lagi.');
  });
});

describe('api client: confirmation of a sensitive action (W-17d)', () => {
  const needed = () => json(403, { error: { code: 'reauth_required', message: 'Konfirmasi dulu dengan kode WhatsApp.' } });
  const cancelInput = { params: { storeId: STORE_ID, orderId: PRODUCT_ID }, body: { reason: 'Pembeli tidak jadi' } } as const;

  it('asks for the code, then repeats the very same request once', async () => {
    const ask = vi.fn(async () => true);
    const retry = fakeFetch(needed(), json(200, markets));
    const client = createApiClient({ fetch: retry, onReauthRequired: ask });
    await expect(client.request('listMarkets')).resolves.toEqual(markets);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(retry).toHaveBeenCalledTimes(2);
    expect(lastCall(retry).url).toBe('/api/v1/markets');
  });

  it('sends the same idempotency key on the repeat, so the action cannot happen twice', async () => {
    const fetch = fakeFetch(needed(), json(200, {}));
    const api = createApiClient({ fetch, onReauthRequired: async () => true });
    await api.request('adjustStock', {
      params: { storeId: STORE_ID },
      body: { productId: PRODUCT_ID, kind: 'masuk', quantity: '1' },
      idempotencyKey: 'key-1',
    } as never).catch(() => undefined);
    const keys = fetch.mock.calls.map(([, init]) => new Headers(init!.headers).get('idempotency-key'));
    expect(keys).toEqual(['key-1', 'key-1']);
  });

  it('gives the original error when the person closes the dialog, and does not repeat', async () => {
    const fetch = fakeFetch(needed());
    const api = createApiClient({ fetch, onReauthRequired: async () => false });
    await expect(api.request('cancelOrder', cancelInput as never)).rejects.toMatchObject({ status: 403, code: 'reauth_required' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('does not loop: a second refusal after confirming is shown as it is', async () => {
    const fetch = fakeFetch(needed(), needed());
    const ask = vi.fn(async () => true);
    const api = createApiClient({ fetch, onReauthRequired: ask });
    await expect(api.request('cancelOrder', cancelInput as never)).rejects.toMatchObject({ code: 'reauth_required' });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('without a handler the refusal is thrown at once', async () => {
    const api = createApiClient({ fetch: fakeFetch(needed()) });
    await expect(api.request('cancelOrder', cancelInput as never)).rejects.toBeInstanceOf(ApiError);
  });

  it('does not ask for a code while the confirmation itself is being sent', async () => {
    const ask = vi.fn(async () => true);
    const api = createApiClient({ fetch: fakeFetch(needed()), onReauthRequired: ask });
    await expect(api.request('verifyReauth', { body: { code: '123456' } })).rejects.toBeInstanceOf(ApiError);
    expect(ask).not.toHaveBeenCalled();
  });
});

describe('api client: a session that ended in the middle of work (W-17e)', () => {
  const gone = () => json(401, { error: { code: 'perlu_masuk', message: 'Sesi Anda sudah berakhir. Silakan masuk lagi.' } });

  it('tells the app once per answer and still throws, so the screen keeps what the person typed', async () => {
    const ended = vi.fn();
    const api = createApiClient({ fetch: fakeFetch(gone()), onSessionEnded: ended });
    await expect(api.request('listExpenses', { params: { storeId: STORE_ID } } as never)).rejects.toMatchObject({ status: 401 });
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it('says whether the session was replaced by a sign-in on another device', async () => {
    const replaced = json(401, { error: { code: 'sesi_diganti', message: 'Akun Anda masuk di perangkat lain. Silakan masuk lagi.' } });
    const ended = vi.fn();
    await createApiClient({ fetch: fakeFetch(replaced), onSessionEnded: ended }).request('listExpenses', { params: { storeId: STORE_ID } } as never).catch(() => undefined);
    expect(ended).toHaveBeenCalledWith({ replaced: true });
    const plain = vi.fn();
    await createApiClient({ fetch: fakeFetch(gone()), onSessionEnded: plain }).request('listExpenses', { params: { storeId: STORE_ID } } as never).catch(() => undefined);
    expect(plain).toHaveBeenCalledWith({ replaced: false });
  });

  it.each(['getMe', 'logout', 'logoutAll', 'requestOtp', 'verifyOtp'] as const)('stays quiet for %s: it has its own screen', async (name) => {
    const ended = vi.fn();
    const api = createApiClient({ fetch: fakeFetch(gone()), onSessionEnded: ended });
    await api.request(name, { body: { phone: '+6281234567890', code: '123456' } } as never).catch(() => undefined);
    expect(ended).not.toHaveBeenCalled();
  });

  it('is not triggered by other refusals', async () => {
    const ended = vi.fn();
    const api = createApiClient({ fetch: fakeFetch(json(403, { error: { code: 'tidak_diizinkan', message: 'Tidak boleh.' } })), onSessionEnded: ended });
    await api.request('listMarkets').catch(() => undefined);
    expect(ended).not.toHaveBeenCalled();
  });
});

describe('api client: shared public reads', () => {
  const contact = { phone: null, appName: null, description: null, email: null };

  it('sends one request when several parts of a page ask for the support contact at once', async () => {
    const fetch = fakeFetch(json(200, contact));
    const api = createApiClient({ fetch });
    const answers = await Promise.all([api.request('getSupportContact'), api.request('getSupportContact'), api.request('getSupportContact')]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(answers[0]).toEqual(answers[2]);
  });

  it('asks again once the first answer is in, and a failure is not remembered', async () => {
    const fetch = fakeFetch(json(500, { error: { code: 'galat', message: 'x' } }), json(200, contact));
    const api = createApiClient({ fetch });
    await expect(api.request('getSupportContact')).rejects.toBeInstanceOf(ApiError);
    await expect(api.request('getSupportContact')).resolves.toEqual(contact);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('does not share other reads', async () => {
    const fetch = fakeFetch(json(200, markets), json(200, markets));
    const api = createApiClient({ fetch });
    await Promise.all([api.request('listMarkets'), api.request('listMarkets')]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe('api client: who is signed in is read once at a time', () => {
  const who = { user: { id: PRODUCT_ID, name: 'Bu Sri', phone: '6281234567890', isPlatformAdmin: false }, stores: [] };

  /** A fetch whose answers are released by hand, so the calls overlap. */
  function manualFetch() {
    const pending: { url: string; method: string; release: (r: Response) => void; signal?: AbortSignal | null }[] = [];
    const fn = vi.fn<typeof fetch>((url, init) => new Promise<Response>((resolve) => {
      pending.push({ url: String(url), method: String(init?.method), release: resolve, signal: init?.signal });
    }));
    return { fn, pending };
  }
  const meCalls = (pending: { url: string }[]) => pending.filter((p) => p.url.endsWith('/v1/me'));

  it('sends one request when the header and the page both ask at once, even if only one passes a signal', async () => {
    const { fn, pending } = manualFetch();
    const api = createApiClient({ fetch: fn });
    const first = api.request('getMe');
    const second = api.request('getMe', { signal: new AbortController().signal });
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    pending[0]!.release(json(200, who));
    await expect(Promise.all([first, second])).resolves.toEqual([who, who]);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('lets each caller cancel on its own without cancelling the other or the request', async () => {
    const { fn, pending } = manualFetch();
    const api = createApiClient({ fetch: fn });
    const leaving = new AbortController();
    const staying = api.request('getMe');
    const left = api.request('getMe', { signal: leaving.signal });
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    leaving.abort(new DOMException('gone', 'AbortError'));
    await expect(left).rejects.toMatchObject({ name: 'AbortError' });
    expect(pending[0]!.signal?.aborted).toBe(false);
    pending[0]!.release(json(200, who));
    await expect(staying).resolves.toEqual(who);
  });

  it('does not reuse an answer that was asked for before a sign-in, sign-out or save', async () => {
    const { fn, pending } = manualFetch();
    const api = createApiClient({ fetch: fn });
    const before = api.request('getMe');
    await vi.waitFor(() => expect(meCalls(pending)).toHaveLength(1));
    const leaving = api.request('logout');
    await vi.waitFor(() => expect(pending).toHaveLength(2));
    const after = api.request('getMe');
    await vi.waitFor(() => expect(meCalls(pending)).toHaveLength(2));
    pending[1]!.release(new Response(null, { status: 204 }));
    pending[0]!.release(json(200, who));
    pending[2]!.release(json(401, { error: { code: 'perlu_masuk', message: 'Silakan masuk.' } }));
    await leaving;
    await expect(before).resolves.toEqual(who);
    await expect(after).rejects.toBeInstanceOf(ApiError);
  });

  it('does not hand a read that began while a sign-in was on its way to a caller who asks after it finished', async () => {
    const { fn, pending } = manualFetch();
    const api = createApiClient({ fetch: fn });
    const signingIn = api.request('logout');
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    const during = api.request('getMe'); // asked while the sign-out is still running
    await vi.waitFor(() => expect(pending).toHaveLength(2));
    pending[0]!.release(new Response(null, { status: 204 }));
    await signingIn;
    const after = api.request('getMe'); // asked once it is over: must be a fresh request
    await vi.waitFor(() => expect(pending).toHaveLength(3));
    pending[1]!.release(json(200, who));
    pending[2]!.release(json(401, { error: { code: 'perlu_masuk', message: 'Silakan masuk.' } }));
    await expect(during).resolves.toEqual(who);
    await expect(after).rejects.toMatchObject({ status: 401 });
  });

  it('leaves no unhandled rejection when the only caller had already given up', async () => {
    const { fn, pending } = manualFetch();
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      const api = createApiClient({ fetch: fn });
      const gone = new AbortController();
      gone.abort(new DOMException('gone', 'AbortError'));
      await expect(api.request('getMe', { signal: gone.signal })).rejects.toMatchObject({ name: 'AbortError' });
      await vi.waitFor(() => expect(pending.length).toBeLessThanOrEqual(1));
      pending[0]?.release(json(401, { error: { code: 'perlu_masuk', message: 'Silakan masuk.' } }));
      await new Promise((r) => setTimeout(r, 20));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });

  it('shares a failure with everyone waiting, and asks again afterwards', async () => {
    const { fn, pending } = manualFetch();
    const api = createApiClient({ fetch: fn });
    const a = api.request('getMe');
    const b = api.request('getMe');
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    pending[0]!.release(json(401, { error: { code: 'perlu_masuk', message: 'Silakan masuk.' } }));
    await expect(a).rejects.toMatchObject({ status: 401 });
    await expect(b).rejects.toMatchObject({ status: 401 });
    const again = api.request('getMe');
    await vi.waitFor(() => expect(pending).toHaveLength(2));
    pending[1]!.release(json(200, who));
    await expect(again).resolves.toEqual(who);
  });
});
