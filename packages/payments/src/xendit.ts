import { createHash, timingSafeEqual } from 'node:crypto';
import { rupiahSchema } from '@bakulanku/shared';
import { z } from 'zod';
import {
  WebhookRejectedError, type CreateQrisInput, type PaymentEvent, type PaymentGateway, type QrisCharge,
} from './types';

const qrResponseSchema = z.object({ id: z.string(), qr_string: z.string(), expires_at: z.coerce.date() });
const webhookSchema = z.object({
  event: z.literal('qr.payment'),
  data: z.object({
    id: z.string().min(1),
    reference_id: z.string().min(1),
    amount: rupiahSchema,
    status: z.enum(['SUCCEEDED', 'FAILED']),
  }),
});

export interface XenditConfig {
  secretKey: string;
  webhookToken: string;
  fetch?: typeof fetch;
}

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * Xendit QRIS, sandbox keys only. Not yet exercised against the real sandbox (phase 2).
 *
 * Xendit authenticates webhooks with a shared `x-callback-token`, not a body signature.
 * Before marking an order paid, phase 2 must also re-read the payment from Xendit's API.
 */
export class XenditSandboxGateway implements PaymentGateway {
  readonly provider = 'xendit';

  constructor(private readonly config: XenditConfig) {
    if (!config.secretKey.startsWith('xnd_development_')) {
      throw new Error('XenditSandboxGateway only accepts sandbox (xnd_development_) keys');
    }
  }

  async createQris({ referenceId, amount, merchantAccountId }: CreateQrisInput): Promise<QrisCharge> {
    const response = await (this.config.fetch ?? fetch)('https://api.xendit.co/qr_codes', {
      method: 'POST',
      headers: {
        authorization: `Basic ${Buffer.from(`${this.config.secretKey}:`).toString('base64')}`,
        'content-type': 'application/json',
        'api-version': '2022-07-31',
        'for-user-id': merchantAccountId,
      },
      body: JSON.stringify({ reference_id: referenceId, type: 'DYNAMIC', currency: 'IDR', amount }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Xendit createQris failed with HTTP ${response.status}`);
    const qr = qrResponseSchema.parse(await response.json());
    return { gatewayId: qr.id, qrString: qr.qr_string, expiresAt: qr.expires_at };
  }

  parseWebhook(rawBody: string, headers: Record<string, string | string[] | undefined>): PaymentEvent {
    const token = headers['x-callback-token'];
    if (!this.config.webhookToken || typeof token !== 'string' ||
        !timingSafeEqual(digest(token), digest(this.config.webhookToken))) {
      throw new WebhookRejectedError('Invalid webhook token');
    }
    let json: unknown;
    try {
      json = JSON.parse(rawBody);
    } catch {
      throw new WebhookRejectedError('Body is not JSON');
    }
    const parsed = webhookSchema.safeParse(json);
    if (!parsed.success) throw new WebhookRejectedError('Unexpected webhook payload');
    const { data } = parsed.data;
    return {
      eventId: data.id,
      referenceId: data.reference_id,
      amount: data.amount,
      status: data.status === 'SUCCEEDED' ? 'lunas' : 'gagal',
    };
  }
}
