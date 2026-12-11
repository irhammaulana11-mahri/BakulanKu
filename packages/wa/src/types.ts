export interface TextMessage {
  /** E.164, e.g. +6281234567890 */
  to: string;
  text: string;
  /** Same value on every retry of one notification, so the provider sends it at most once. */
  idempotencyKey?: string;
}

export interface WhatsAppSender {
  readonly provider: 'baileys' | 'cloud_api' | 'wazap' | 'starsender' | 'fonnte' | 'watzap' | 'outbox';
  sendText(message: TextMessage): Promise<{ messageId: string }>;
}
