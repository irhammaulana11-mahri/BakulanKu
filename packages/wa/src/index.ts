import { BaileysAdapter, type BaileysSocket } from './baileys';
import { CloudApiAdapter } from './cloud-api';
import { OutboxSender } from './outbox';
import type { WhatsAppSender } from './types';
import { StarSenderAdapter, StarSenderError, type StarSenderOptions } from './starsender';
import { FonnteAdapter, FonnteError, type FonnteOptions } from './fonnte';
import { WatZapAdapter, WatZapError, type WatZapOptions } from './watzap';
import { WazapAdapter, WazapError, type WazapOptions } from './wazap';

export * from './baileys';
export * from './guarded-fetch';
export * from './cloud-api';
export * from './outbox';
export * from './starsender';
export * from './fonnte';
export * from './watzap';
export * from './types';
export * from './wazap';

export type SenderConfig =
  | { provider: 'baileys'; nodeEnv: string; socket?: BaileysSocket; allowPilot?: boolean }
  | { provider: 'cloud_api'; appSecret: string }
  | ({ provider: 'wazap' } & WazapOptions)
  | ({ provider: 'starsender' } & StarSenderOptions)
  | ({ provider: 'fonnte' } & FonnteOptions)
  | ({ provider: 'watzap' } & WatZapOptions)
  | { provider: 'outbox'; filePath: string; nodeEnv: string };

export function createWhatsAppSender(config: SenderConfig): WhatsAppSender {
  switch (config.provider) {
    case 'cloud_api':
      return new CloudApiAdapter({ appSecret: config.appSecret });
    case 'wazap':
      return new WazapAdapter(config);
    case 'starsender':
      return new StarSenderAdapter(config);
    case 'fonnte':
      return new FonnteAdapter(config);
    case 'watzap':
      return new WatZapAdapter(config);
    case 'outbox':
      return new OutboxSender({ filePath: config.filePath, nodeEnv: config.nodeEnv });
    case 'baileys':
      if (!config.socket) throw new Error('Baileys needs a connected socket');
      return new BaileysAdapter(config.socket, { nodeEnv: config.nodeEnv, allowPilot: config.allowPilot });
  }
}

/** A refusal or failure of one of the keyed gateways (its message holds no number, text or key). */
export const isGatewayError = (error: unknown): error is WazapError | StarSenderError | FonnteError | WatZapError =>
  error instanceof WazapError || error instanceof StarSenderError || error instanceof FonnteError || error instanceof WatZapError;

export type KeyedProvider = 'wazap' | 'starsender' | 'fonnte' | 'watzap';

/**
 * A sender for any gateway set up with an address and a key. `sessionId` is the session of Wazap or the number key of WatZap; the
 * other gateways have none. `fetch` is the guarded one for an address that someone typed.
 */
export function createKeyedSender(options: {
  provider: KeyedProvider; baseUrl: string; apiKey: string; sessionId?: string; timeoutMs: number; fetch?: typeof fetch;
}): WhatsAppSender {
  const { provider, baseUrl, apiKey, timeoutMs, fetch } = options;
  switch (provider) {
    case 'wazap':
      return new WazapAdapter({ baseUrl, apiKey, sessionId: options.sessionId!, timeoutMs, fetch });
    case 'watzap':
      return new WatZapAdapter({ baseUrl, apiKey, numberKey: options.sessionId!, timeoutMs, fetch });
    case 'starsender':
      return new StarSenderAdapter({ baseUrl, apiKey, timeoutMs, fetch });
    case 'fonnte':
      return new FonnteAdapter({ baseUrl, apiKey, timeoutMs, fetch });
  }
}
