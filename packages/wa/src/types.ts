export interface TextMessage {
  /** E.164, e.g. +6281234567890 */
  to: string;
  text: string;
}

export interface WhatsAppSender {
  readonly provider: 'baileys' | 'cloud_api';
  sendText(message: TextMessage): Promise<{ messageId: string }>;
}
