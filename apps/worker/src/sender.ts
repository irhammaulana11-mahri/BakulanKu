import { createWhatsAppSender, type WhatsAppSender } from '@bakulanku/wa';
import type { Config } from './config';

export function buildSender(config: Config): WhatsAppSender {
  if (config.WA_PROVIDER === 'cloud_api') {
    return createWhatsAppSender({ provider: 'cloud_api', appSecret: config.WA_CLOUD_APP_SECRET });
  }
  // The Baileys session (pairing, credential storage) is a Phase 1 task, see docs/plan.md.
  // Until then jobs fail and stay in the queue's failed list instead of vanishing.
  return {
    provider: 'baileys',
    sendText: async () => {
      throw new Error('WhatsApp session is not connected yet');
    },
  };
}
