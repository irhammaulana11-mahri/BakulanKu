import type { TextMessage, WhatsAppSender } from './types';

/** The slice of a Baileys socket we use. The worker owns the session. */
export interface BaileysSocket {
  sendMessage(jid: string, content: { text: string }): Promise<{ key?: { id?: string | null } } | undefined>;
}

export interface BaileysOptions {
  nodeEnv: string;
  /** Explicit opt-in for the single-market pilot. Unofficial client: the number can be banned. */
  allowPilot?: boolean;
}

/** Unofficial WhatsApp client. Development and pilot only. */
export class BaileysAdapter implements WhatsAppSender {
  readonly provider = 'baileys';

  constructor(
    private readonly socket: BaileysSocket,
    options: BaileysOptions,
  ) {
    if (options.nodeEnv === 'production' && !options.allowPilot) {
      throw new Error('BaileysAdapter is not allowed in production; use CloudApiAdapter');
    }
  }

  async sendText({ to, text }: TextMessage): Promise<{ messageId: string }> {
    const result = await this.socket.sendMessage(`${to.replace(/^\+/, '')}@s.whatsapp.net`, { text });
    const messageId = result?.key?.id;
    if (!messageId) throw new Error('WhatsApp message was not accepted');
    return { messageId };
  }
}
