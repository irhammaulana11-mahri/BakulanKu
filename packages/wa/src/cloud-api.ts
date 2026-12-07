import { createHmac, timingSafeEqual } from 'node:crypto';
import type { TextMessage, WhatsAppSender } from './types';

export interface CloudApiOptions {
  appSecret: string;
}

/** Official WhatsApp Business Cloud API. Sending is implemented in phase 4. */
export class CloudApiAdapter implements WhatsAppSender {
  readonly provider = 'cloud_api';

  constructor(private readonly options: CloudApiOptions) {}

  async sendText(_message: TextMessage): Promise<{ messageId: string }> {
    throw new Error('CloudApiAdapter.sendText is not implemented yet');
  }

  /** Checks the `X-Hub-Signature-256` header against the raw request body. */
  verifyWebhookSignature(rawBody: string | Buffer, header: string | undefined): boolean {
    if (!this.options.appSecret || !header) return false;
    const expected = Buffer.from(`sha256=${createHmac('sha256', this.options.appSecret).update(rawBody).digest('hex')}`);
    const received = Buffer.from(header);
    return received.length === expected.length && timingSafeEqual(received, expected);
  }
}
