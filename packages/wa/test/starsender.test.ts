import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { StarSenderAdapter, StarSenderError, createWhatsAppSender } from '../src';

const PHONE = '+6281234562210';
const TEXT = 'Kode masuk BakulanKu: 482910';
const KEY = 'ss_test_device_key_value';

interface Seen { method?: string; url?: string; headers: IncomingMessage['headers']; body: unknown }
let seen: Seen[] = [];
let reply: (res: ServerResponse) => void;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => { raw += chunk.toString(); });
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, headers: req.headers, body: raw ? JSON.parse(raw) : undefined });
      reply(res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});
afterAll(() => new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }));
beforeEach(() => { seen = []; });

const json = (status: number, body: unknown) => (res: ServerResponse) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};
const adapter = (timeoutMs = 2_000) => new StarSenderAdapter({ baseUrl, apiKey: KEY, timeoutMs });

/** Whatever the adapter throws must not reveal who the message was for, what it said, the key or the provider's free text. */
async function caught(promise: Promise<unknown>): Promise<StarSenderError> {
  const error = await promise.then(() => { throw new Error('expected a failure'); }, (e: unknown) => e);
  expect(error).toBeInstanceOf(StarSenderError);
  const dump = `${String(error)} ${JSON.stringify(error)} ${(error as Error).stack}`;
  for (const secret of [PHONE, PHONE.slice(1), '81234562210', TEXT, '482910', KEY, 'nomor 6281234562210 tidak valid']) expect(dump).not.toContain(secret);
  return error as StarSenderError;
}

describe('StarSenderAdapter', () => {
  it('posts a text message in the documented shape', async () => {
    reply = json(200, { success: true, data: {}, message: 'Success sent message' });
    await adapter().sendText({ to: PHONE, text: TEXT, idempotencyKey: 'notif-9' });
    expect(seen).toHaveLength(1);
    const [request] = seen;
    expect(request!.method).toBe('POST');
    expect(request!.url).toBe('/api/send');
    // The device key goes in the Authorization header as it is: no "Bearer".
    expect(request!.headers.authorization).toBe(KEY);
    expect(request!.headers['content-type']).toMatch(/application\/json/);
    expect(request!.body).toEqual({ messageType: 'text', to: '6281234562210', body: TEXT });
  });

  it('answers with a stable id even though StarSender returns none, so one notification keeps one id', async () => {
    reply = json(200, { success: true, data: {} });
    const first = await adapter().sendText({ to: PHONE, text: TEXT, idempotencyKey: 'notif-9' });
    const again = await adapter().sendText({ to: PHONE, text: TEXT, idempotencyKey: 'notif-9' });
    expect(first.messageId).toBe(again.messageId);
    expect(first.messageId).toMatch(/^starsender:/);
    expect(first.messageId).not.toContain('6281234562210');
  });

  it('uses the id StarSender gives when it gives one', async () => {
    reply = json(200, { success: true, data: { id: 'msg-5' } });
    await expect(adapter().sendText({ to: PHONE, text: TEXT })).resolves.toEqual({ messageId: 'msg-5' });
  });

  it('removes slashes at the end of the address', async () => {
    reply = json(200, { success: true, data: {} });
    await new StarSenderAdapter({ baseUrl: `${baseUrl}//`, apiKey: KEY }).sendText({ to: PHONE, text: TEXT });
    expect(seen[0]!.url).toBe('/api/send');
  });

  it('treats success:false on a 200 as a refusal that is not worth retrying', async () => {
    reply = json(200, { success: false, message: 'nomor 6281234562210 tidak valid' });
    const error = await caught(adapter().sendText({ to: PHONE, text: TEXT }));
    expect(error.retryable).toBe(false);
    expect(error.code).toBe('REJECTED');
  });

  it.each([
    [401, false], [403, false], [400, false], [404, false],
    [408, true], [429, true], [500, true], [502, true], [503, true],
  ])('status %i is retryable: %s, and the message holds only the status', async (status, retryable) => {
    reply = json(status, { success: false, message: 'nomor 6281234562210 tidak valid' });
    const error = await caught(adapter().sendText({ to: PHONE, text: TEXT }));
    expect(error.status).toBe(status);
    expect(error.retryable).toBe(retryable);
    expect(error.code).toBe(`HTTP_${status}`);
  });

  it('fails when a 200 is not JSON', async () => {
    reply = (res) => { res.writeHead(200); res.end('<html>maintenance</html>'); };
    const error = await caught(adapter().sendText({ to: PHONE, text: TEXT }));
    expect(error.code).toBe('BAD_RESPONSE');
  });

  it('gives up after the time limit and may be retried', async () => {
    reply = () => { /* never answers */ };
    const error = await caught(adapter(150).sendText({ to: PHONE, text: TEXT }));
    expect(error.code).toBe('TIMEOUT');
    expect(error.retryable).toBe(true);
  });

  it('reports an unreachable server without anything from the request', async () => {
    const dead = new StarSenderAdapter({ baseUrl: 'http://127.0.0.1:9/api', apiKey: KEY, timeoutMs: 1_000 });
    const error = await caught(dead.sendText({ to: PHONE, text: TEXT }));
    expect(error.code).toBe('NETWORK');
    expect(error.retryable).toBe(true);
  });

  it('needs an address and a key', () => {
    expect(() => new StarSenderAdapter({ baseUrl: '', apiKey: KEY })).toThrow();
    expect(() => new StarSenderAdapter({ baseUrl: baseUrl, apiKey: '' })).toThrow();
  });

  it('is built by the factory', () => {
    const sender = createWhatsAppSender({ provider: 'starsender', baseUrl, apiKey: KEY });
    expect(sender.provider).toBe('starsender');
  });
});

describe('an injected fetch', () => {
  it('is the one used to reach StarSender', async () => {
    const calls: string[] = [];
    const fake = (async (input: unknown) => { calls.push(String(input)); return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 }); }) as typeof fetch;
    await new StarSenderAdapter({ baseUrl: 'https://api.contoh.id/api', apiKey: KEY, fetch: fake }).sendText({ to: PHONE, text: TEXT });
    expect(calls).toEqual(['https://api.contoh.id/api/send']);
  });
});
