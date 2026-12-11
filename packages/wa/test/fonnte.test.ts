import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FonnteAdapter, FonnteError, createWhatsAppSender, isGatewayError } from '../src';

const PHONE = '+6281234562210';
const TEXT = 'Kode masuk BakulanKu: 482910';
const KEY = 'fonnte_device_token_value';

interface Seen { method?: string; url?: string; headers: IncomingMessage['headers']; body: string }
let seen: Seen[] = [];
let reply: (res: ServerResponse) => void;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => { raw += chunk.toString(); });
    req.on('end', () => { seen.push({ method: req.method, url: req.url, headers: req.headers, body: raw }); reply(res); });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }));
beforeEach(() => { seen = []; });

const json = (status: number, body: unknown) => (res: ServerResponse) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};
const adapter = () => new FonnteAdapter({ baseUrl, apiKey: KEY, timeoutMs: 2_000 });
async function caught(promise: Promise<unknown>): Promise<FonnteError> {
  const error = await promise.then(() => { throw new Error('expected a failure'); }, (e: unknown) => e);
  expect(error).toBeInstanceOf(FonnteError);
  const e = error as FonnteError;
  expect(`${e.message} ${JSON.stringify(e)}`).not.toMatch(/6281234562210|482910|fonnte_device_token|token invalid|insufficient/);
  return e;
}

describe('FonnteAdapter', () => {
  it('posts a form with the token as the Authorization header and returns the id', async () => {
    reply = json(200, { detail: 'success! message in queue', id: ['80367170'], process: 'pending', requestid: 2937124, status: true, target: ['6281234562210'] });
    await expect(adapter().sendText({ to: PHONE, text: TEXT })).resolves.toEqual({ messageId: '80367170' });
    expect(seen[0]).toMatchObject({ method: 'POST', url: '/send' });
    expect(seen[0]!.headers.authorization).toBe(KEY);
    expect(seen[0]!.headers['content-type']).toContain('application/x-www-form-urlencoded');
    const form = new URLSearchParams(seen[0]!.body);
    expect(Object.fromEntries(form)).toEqual({ target: '6281234562210', message: TEXT, countryCode: '0' });
  });

  it('accepts the key written as Status', async () => {
    reply = json(200, { Status: true, id: ['5'] });
    await expect(adapter().sendText({ to: PHONE, text: TEXT })).resolves.toEqual({ messageId: '5' });
  });

  it('falls back to the request id when no message id comes back', async () => {
    reply = json(200, { status: true, requestid: 77 });
    await expect(adapter().sendText({ to: PHONE, text: TEXT })).resolves.toEqual({ messageId: 'fonnte:77' });
  });

  it('treats a refused token as final (401), whichever way the key is written', async () => {
    for (const body of [{ Status: false, reason: 'token invalid', requestid: 1 }, { status: false, reason: 'token invalid' }]) {
      reply = json(200, body);
      const error = await caught(adapter().sendText({ to: PHONE, text: TEXT }));
      expect(error).toMatchObject({ status: 401, code: 'TOKEN', retryable: false });
    }
  });

  it('does not retry other refusals (quota, bad target) and says nothing of the reason', async () => {
    for (const reason of ['insufficient quota', 'target invalid', 'input invalid']) {
      reply = json(200, { status: false, reason, requestid: 1 });
      expect(await caught(adapter().sendText({ to: PHONE, text: TEXT }))).toMatchObject({ code: 'REJECTED', retryable: false });
    }
  });

  it('retries a 5xx and a server that does not answer, not a 400', async () => {
    reply = json(503, {});
    expect(await caught(adapter().sendText({ to: PHONE, text: TEXT }))).toMatchObject({ code: 'HTTP_503', retryable: true });
    reply = json(400, {});
    expect(await caught(adapter().sendText({ to: PHONE, text: TEXT }))).toMatchObject({ code: 'HTTP_400', retryable: false });
    reply = (res) => { res.end('<html>'); };
    expect(await caught(adapter().sendText({ to: PHONE, text: TEXT }))).toMatchObject({ code: 'BAD_RESPONSE' });
  });

  it('is built by the factory, is a gateway error, and needs a token', () => {
    expect(createWhatsAppSender({ provider: 'fonnte', apiKey: KEY }).provider).toBe('fonnte');
    expect(isGatewayError(new FonnteError('x', { code: 'X' }))).toBe(true);
    expect(() => new FonnteAdapter({ apiKey: '' })).toThrow();
  });
});
