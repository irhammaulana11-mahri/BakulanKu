export interface CreateQrisInput {
  /** Our payment id; comes back in the webhook. */
  referenceId: string;
  amount: number;
  /** The merchant's sub-account at the gateway, so money settles to them. */
  merchantAccountId: string;
}

export interface QrisCharge {
  gatewayId: string;
  qrString: string;
  expiresAt: Date;
}

export interface PaymentEvent {
  /** Unique per delivery-independent event; used for idempotency. */
  eventId: string;
  referenceId: string;
  amount: number;
  status: 'lunas' | 'gagal';
}

export class WebhookRejectedError extends Error {
  override name = 'WebhookRejectedError';
}

export interface PaymentGateway {
  readonly provider: string;
  createQris(input: CreateQrisInput): Promise<QrisCharge>;
  /** Verifies the request is from the gateway, then parses it. Throws WebhookRejectedError. */
  parseWebhook(rawBody: string, headers: Record<string, string | string[] | undefined>): PaymentEvent;
}
