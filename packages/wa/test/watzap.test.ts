import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { WatZapAdapter, WatZapError, createWhatsAppSender, isGatewayError } from '../src';

const PHONE = '+6281234562210';
const TEXT = 'Kode masuk BakulanKu: 482910';
const KEY = 'watzap_account_key_value';
const NUMBER = 'NUMBERKEY123';

interface Seen { method?: string; url?: string; headers: IncomingMessage['headers']; body: unknown }
let seen: Seen[] = [];
let reply: (res: ServerResponse) => void;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => { raw += chunk.toString(); });
    req.on('end', () => { seen.push({ method: req.method, url: req.url, headers: req.headers, body: raw ? JSON.parse(raw) : undefined }); reply(res); });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});
afterAll(() => new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }));
beforeEach(() => { seen = []; });

const json = (status: number, body: unknown) => (res: ServerResponse) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};
const adapter = () => new WatZapAdapter({ baseUrl, apiKey: KEY, numberKey: NUMBER, timeoutMs: 2_000 });
async function caught(promise: Promise<unknown>): Promise<WatZapError> {
  const error = await promise.then(() => { throw new Error('expected a failure'); }, (e: unknown) => e);
  expect(error).toBeInstanceOf(WatZapError);
  const e = error as WatZapError;
  expect(`${e.message} ${JSON.stringify(e)}`).not.toMatch(/6281234562210|482910|watzap_account_key|NUMBERKEY123|License|Secret/);
  return e;
}

describe('WatZapAdapter', () => {
  it('posts the keys in the body, with no auth header, and answers with a stable id', async () => {
    reply = json(200, { status: '200', message: 'Successfully', ack: 'successfully', number_key: NUMBER, sender_number: '62811' });
    const first = await adapter().sendText({ to: PHONE, text: TEXT, idempotencyKey: 'n-1' });
    const again = await adapter().sendText({ to: PHONE, text: TEXT, idempotencyKey: 'n-1' });
    expect(first.messageId).toMatch(/^watzap:[0-9a-f]{24}$/);
    expect(again).toEqual(first);
    expect(seen[0]).toMatchObject({ method: 'POST', url: '/v1/send_message', body: { api_key: KEY, number_key: NUMBER, phone_no: '6281234562210', message: TEXT } });
    expect(seen[0]!.headers.authorization).toBeUndefined();
  });

  it('reads the refusal from the body, since the HTTP status is always 200', async () => {
    const cases: Array<[unknown, Partial<WatZapError>]> = [
      [{ status: '1002', message: 'Invalid Secret Key', ack: 'fatal_error' }, { status: 401, code: 'KEYS', retryable: false }],
      [{ status: '1003', message: 'License Not Found', ack: 'fatal_error' }, { status: 401, code: 'KEYS', retryable: false }],
      [{ status: '1004', message: 'Pairing Failed, Access Denied' }, { status: 401, code: 'KEYS', retryable: false }],
      [{ status: '1005', message: 'offline' }, { code: 'OFFLINE', retryable: true }],
      [{ status: false, message: 'Limit Exceeded Please Try Again, in 1 Minutes' }, { code: 'LIMIT', retryable: true }],
      [{ status: '1001', message: 'Wrong Parameters' }, { code: 'REJECTED', retryable: false }],
      [{ status: '3001', message: 'Need Upgrade Package' }, { code: 'REJECTED', retryable: false }],
    ];
    for (const [body, expected] of cases) {
      reply = json(200, body);
      expect(await caught(adapter().sendText({ to: PHONE, text: TEXT }))).toMatchObject(expected);
    }
  });

  it('retries a 5xx, not a 400, and rejects an unreadable answer', async () => {
    reply = json(502, {});
    expect(await caught(adapter().sendText({ to: PHONE, text: TEXT }))).toMatchObject({ code: 'HTTP_502', retryable: true });
    reply = json(400, {});
    expect(await caught(adapter().sendText({ to: PHONE, text: TEXT }))).toMatchObject({ retryable: false });
    reply = json(200, []);
    expect(await caught(adapter().sendText({ to: PHONE, text: TEXT }))).toMatchObject({ code: 'BAD_RESPONSE' });
    reply = (res) => { res.end('nope'); };
    expect(await caught(adapter().sendText({ to: PHONE, text: TEXT }))).toMatchObject({ code: 'BAD_RESPONSE' });
  });

  it('is built by the factory, is a gateway error, and needs both keys', () => {
    expect(createWhatsAppSender({ provider: 'watzap', apiKey: KEY, numberKey: NUMBER }).provider).toBe('watzap');
    expect(isGatewayError(new WatZapError('x', { code: 'X' }))).toBe(true);
    expect(() => new WatZapAdapter({ apiKey: KEY, numberKey: '' })).toThrow();
    expect(() => new WatZapAdapter({ apiKey: '', numberKey: NUMBER })).toThrow();
  });
});
