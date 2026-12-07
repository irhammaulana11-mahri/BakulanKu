import { describe, expect, it, vi } from 'vitest';
import { InMemoryWebhookEventStore, WebhookRejectedError, XenditSandboxGateway, processWebhook } from '../src';

const payload = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    event: 'qr.payment',
    data: { id: 'qrpy_1', reference_id: 'pay-1', amount: 51800, status: 'SUCCEEDED', ...over },
  });
const headers = { 'x-callback-token': 'tok-sandbox' };

const gateway = (fetchImpl: typeof fetch = vi.fn()) =>
  new XenditSandboxGateway({ secretKey: 'xnd_development_x', webhookToken: 'tok-sandbox', fetch: fetchImpl });

describe('XenditSandboxGateway', () => {
  it('refuses a live key', () => {
    expect(() => new XenditSandboxGateway({ secretKey: 'xnd_production_x', webhookToken: 't' })).toThrow(/sandbox/i);
  });

  it('creates a dynamic QRIS on the merchant sub-account', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 'qr_1', qr_string: '000201', expires_at: '2026-12-07T10:00:00Z' })),
    );
    const qr = await gateway(fetchImpl).createQris({ referenceId: 'pay-1', amount: 51800, merchantAccountId: 'sub_1' });
    expect(qr).toEqual({ gatewayId: 'qr_1', qrString: '000201', expiresAt: new Date('2026-12-07T10:00:00Z') });
    const [, init] = fetchImpl.mock.calls[0]!;
    expect(init.headers['for-user-id']).toBe('sub_1');
    expect(JSON.parse(init.body)).toMatchObject({ reference_id: 'pay-1', type: 'DYNAMIC', amount: 51800, currency: 'IDR' });
  });

  it('parses a verified webhook', () => {
    expect(gateway().parseWebhook(payload(), headers)).toEqual({
      eventId: 'qrpy_1', referenceId: 'pay-1', amount: 51800, status: 'lunas',
    });
  });

  it.each([{}, { 'x-callback-token': 'wrong' }, { 'x-callback-token': 'tok-sandbox2' }])(
    'rejects bad credentials %o',
    (bad) => expect(() => gateway().parseWebhook(payload(), bad)).toThrow(WebhookRejectedError),
  );

  it('rejects a malformed or fractional payload', () => {
    expect(() => gateway().parseWebhook('{', headers)).toThrow(WebhookRejectedError);
    expect(() => gateway().parseWebhook(payload({ amount: 10.5 }), headers)).toThrow(WebhookRejectedError);
  });
});

describe('processWebhook', () => {
  const event = { eventId: 'qrpy_1', referenceId: 'pay-1', amount: 51800, status: 'lunas' } as const;

  it('applies an event once however often it is delivered', async () => {
    const store = new InMemoryWebhookEventStore();
    const apply = vi.fn().mockResolvedValue(undefined);
    await expect(processWebhook('xendit', event, store, apply)).resolves.toBe('processed');
    await expect(processWebhook('xendit', event, store, apply)).resolves.toBe('duplicate');
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it('lets the gateway retry after a failure', async () => {
    const store = new InMemoryWebhookEventStore();
    const apply = vi.fn().mockRejectedValueOnce(new Error('db down')).mockResolvedValue(undefined);
    await expect(processWebhook('xendit', event, store, apply)).rejects.toThrow('db down');
    await expect(processWebhook('xendit', event, store, apply)).resolves.toBe('processed');
  });
});
