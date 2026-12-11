import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { WazapAdapter, WazapError, createWhatsAppSender } from '../src';

const PHONE = '+6281234562210';
const TEXT = 'Kode masuk BakulanKu: 482910';
const TOKEN = 'gwk_test_token_value';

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
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
});
afterAll(() => new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }));
beforeEach(() => { seen = []; });

const json = (status: number, body: unknown) => (res: ServerResponse) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};
const adapter = (timeoutMs = 2_000) => new WazapAdapter({ baseUrl, apiKey: TOKEN, sessionId: 'sesi-1', timeoutMs });

/** Whatever the adapter throws must not reveal who the message was for, what it said, or the key. */
async function caught(promise: Promise<unknown>): Promise<WazapError> {
  const error = await promise.then(() => { throw new Error('expected a failure'); }, (e: unknown) => e);
  expect(error).toBeInstanceOf(WazapError);
  const dump = `${String(error)} ${JSON.stringify(error)} ${(error as Error).stack}`;
  for (const secret of [PHONE, PHONE.slice(1), '81234562210', TEXT, '482910', TOKEN]) expect(dump).not.toContain(secret);
  return error as WazapError;
}

describe('WazapAdapter', () => {
  it('posts a text message in the documented shape and returns the WAZAP job id', async () => {
    reply = json(202, { success: true, data: { job_id: 'job-77', status: 'PENDING' } });
    await expect(adapter().sendText({ to: PHONE, text: TEXT, idempotencyKey: 'notif-9' }))
      .resolves.toEqual({ messageId: 'job-77' });
    expect(seen).toHaveLength(1);
    const [request] = seen;
    expect(request!.method).toBe('POST');
    expect(request!.url).toBe('/api/v1/messages/send');
    expect(request!.headers['x-api-key']).toBe(TOKEN);
    expect(request!.headers['content-type']).toMatch(/application\/json/);
    expect(request!.headers['idempotency-key']).toBe('notif-9');
    // WAZAP wants the country code without "+".
    expect(request!.body).toEqual({ session_id: 'sesi-1', to: '6281234562210', type: 'text', message: TEXT });
  });

  it('accepts a base URL with a trailing slash', async () => {
    reply = json(202, { success: true, data: { job_id: 'j' } });
    await new WazapAdapter({ baseUrl: `${baseUrl}/`, apiKey: TOKEN, sessionId: 's' }).sendText({ to: PHONE, text: TEXT });
    expect(seen[0]!.url).toBe('/api/v1/messages/send');
    expect(seen[0]!.headers['idempotency-key']).toBeUndefined();
  });

  it('fails on a server error, marked as worth retrying, without leaking the message', async () => {
    reply = json(503, { success: false, error: { code: 'SERVICE_UNAVAILABLE', message: `cannot reach ${PHONE}` } });
    const error = await caught(adapter().sendText({ to: PHONE, text: TEXT }));
    expect(error.status).toBe(503);
    expect(error.code).toBe('SERVICE_UNAVAILABLE');
    expect(error.retryable).toBe(true);
  });

  it('treats rate limits and a disconnected session as worth retrying', async () => {
    reply = json(429, { success: false, error: { code: 'RATE_LIMITED', message: 'slow down' } });
    expect((await caught(adapter().sendText({ to: PHONE, text: TEXT }))).retryable).toBe(true);
    reply = json(409, { success: false, error: { code: 'SESSION_UNAVAILABLE', message: 'not connected' } });
    expect((await caught(adapter().sendText({ to: PHONE, text: TEXT }))).retryable).toBe(true);
  });

  it('treats a bad key or a rejected request as final', async () => {
    reply = json(401, { success: false, error: { code: 'UNAUTHENTICATED', message: 'bad key' } });
    expect((await caught(adapter().sendText({ to: PHONE, text: TEXT }))).retryable).toBe(false);
    reply = json(400, { success: false, error: { code: 'VALIDATION_ERROR', message: `to ${PHONE} invalid` } });
    expect((await caught(adapter().sendText({ to: PHONE, text: TEXT }))).retryable).toBe(false);
  });

  it('fails when a 2xx answer has no job id', async () => {
    reply = (res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html>ok</html>'); };
    expect((await caught(adapter().sendText({ to: PHONE, text: TEXT }))).retryable).toBe(true);
  });

  it('gives up after the timeout', async () => {
    reply = () => { /* never answers */ };
    const started = Date.now();
    const error = await caught(adapter(200).sendText({ to: PHONE, text: TEXT }));
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(error.code).toBe('TIMEOUT');
    expect(error.retryable).toBe(true);
  });

  it('fails when the service cannot be reached', async () => {
    const offline = new WazapAdapter({ baseUrl: 'http://127.0.0.1:1/api/v1', apiKey: TOKEN, sessionId: 's' });
    expect((await caught(offline.sendText({ to: PHONE, text: TEXT }))).code).toBe('NETWORK');
  });

  it('refuses to start without its settings', () => {
    expect(() => new WazapAdapter({ baseUrl: '', apiKey: TOKEN, sessionId: 's' })).toThrow(/WA_WAZAP_URL/);
    expect(() => new WazapAdapter({ baseUrl, apiKey: '', sessionId: 's' })).toThrow(/WA_WAZAP_TOKEN/);
    expect(() => new WazapAdapter({ baseUrl, apiKey: TOKEN, sessionId: '' })).toThrow(/WA_WAZAP_SESSION_ID/);
  });

  it('is built by createWhatsAppSender', () => {
    const sender = createWhatsAppSender({ provider: 'wazap', baseUrl, apiKey: TOKEN, sessionId: 's' });
    expect(sender.provider).toBe('wazap');
  });
});

describe('an injected fetch', () => {
  it('is the one used to reach WAZAP', async () => {
    const calls: string[] = [];
    const fake = (async (input: unknown) => { calls.push(String(input)); return new Response(JSON.stringify({ success: true, data: { job_id: 'j1' } }), { status: 202 }); }) as typeof fetch;
    await new WazapAdapter({ baseUrl: 'https://api.contoh.id/api/v1', apiKey: TOKEN, sessionId: 's', fetch: fake }).sendText({ to: PHONE, text: TEXT });
    expect(calls).toEqual(['https://api.contoh.id/api/v1/messages/send']);
  });
});
