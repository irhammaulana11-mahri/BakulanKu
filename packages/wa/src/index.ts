import { BaileysAdapter, type BaileysSocket } from './baileys';
import { CloudApiAdapter } from './cloud-api';
import { OutboxSender } from './outbox';
import type { WhatsAppSender } from './types';
import { WazapAdapter, type WazapOptions } from './wazap';

export * from './baileys';
export * from './cloud-api';
export * from './outbox';
export * from './types';
export * from './wazap';

export type SenderConfig =
  | { provider: 'baileys'; nodeEnv: string; socket?: BaileysSocket; allowPilot?: boolean }
  | { provider: 'cloud_api'; appSecret: string }
  | ({ provider: 'wazap' } & WazapOptions)
  | { provider: 'outbox'; filePath: string; nodeEnv: string };

export function createWhatsAppSender(config: SenderConfig): WhatsAppSender {
  switch (config.provider) {
    case 'cloud_api':
      return new CloudApiAdapter({ appSecret: config.appSecret });
    case 'wazap':
      return new WazapAdapter(config);
    case 'outbox':
      return new OutboxSender({ filePath: config.filePath, nodeEnv: config.nodeEnv });
    case 'baileys':
      if (!config.socket) throw new Error('Baileys needs a connected socket');
      return new BaileysAdapter(config.socket, { nodeEnv: config.nodeEnv, allowPilot: config.allowPilot });
  }
}
