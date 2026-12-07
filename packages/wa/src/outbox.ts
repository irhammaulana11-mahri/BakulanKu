import { randomUUID } from 'node:crypto';
import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { TextMessage, WhatsAppSender } from './types';

export interface OutboxOptions {
  /** Absolute path of the file messages are appended to. Keep it git-ignored. */
  filePath: string;
  nodeEnv?: string;
}

/**
 * Development sender: appends each message to a local file so a developer can read OTPs without WhatsApp.
 * The file holds phone numbers and codes, so it is owner-only and refused in production.
 */
export class OutboxSender implements WhatsAppSender {
  readonly provider = 'outbox';

  constructor(private readonly options: OutboxOptions) {
    if (options.nodeEnv === 'production') throw new Error('OutboxSender is not allowed in production');
  }

  async sendText({ to, text }: TextMessage): Promise<{ messageId: string }> {
    const messageId = randomUUID();
    await mkdir(path.dirname(this.options.filePath), { recursive: true, mode: 0o700 });
    const entry = `--- ${new Date().toISOString()} ke ${to} (${messageId})\n${text}\n\n`;
    await appendFile(this.options.filePath, entry, { encoding: 'utf8', mode: 0o600 });
    return { messageId };
  }
}
