import { BaileysAdapter, type BaileysSocket } from './baileys';
import { CloudApiAdapter } from './cloud-api';
import type { WhatsAppSender } from './types';

export * from './baileys';
export * from './cloud-api';
export * from './types';

export type SenderConfig =
  | { provider: 'baileys'; nodeEnv: string; socket?: BaileysSocket; allowPilot?: boolean }
  | { provider: 'cloud_api'; appSecret: string };

export function createWhatsAppSender(config: SenderConfig): WhatsAppSender {
  if (config.provider === 'cloud_api') return new CloudApiAdapter({ appSecret: config.appSecret });
  if (!config.socket) throw new Error('Baileys needs a connected socket');
  return new BaileysAdapter(config.socket, { nodeEnv: config.nodeEnv, allowPilot: config.allowPilot });
}
