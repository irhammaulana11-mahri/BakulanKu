import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { BaileysAdapter, CloudApiAdapter, createWhatsAppSender } from '../src';

describe('BaileysAdapter', () => {
  it('sends to the WhatsApp jid of the number', async () => {
    const sendMessage = vi.fn().mockResolvedValue({ key: { id: 'abc' } });
    const sender = new BaileysAdapter({ sendMessage }, { nodeEnv: 'development' });
    await expect(sender.sendText({ to: '+6281234562210', text: 'Halo' })).resolves.toEqual({ messageId: 'abc' });
    expect(sendMessage).toHaveBeenCalledWith('6281234562210@s.whatsapp.net', { text: 'Halo' });
  });
  it('refuses to run in production unless the pilot flag is set', () => {
    const socket = { sendMessage: vi.fn() };
    expect(() => new BaileysAdapter(socket, { nodeEnv: 'production' })).toThrow(/produksi|production/i);
    expect(() => new BaileysAdapter(socket, { nodeEnv: 'production', allowPilot: true })).not.toThrow();
  });
});

describe('CloudApiAdapter', () => {
  const adapter = new CloudApiAdapter({ appSecret: 'app-secret' });
  const body = '{"entry":[]}';
  const sign = (secret: string) => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

  it('is a stub that fails loudly instead of dropping messages', async () => {
    await expect(adapter.sendText({ to: '+6281234562210', text: 'Halo' })).rejects.toThrow(/not implemented/i);
  });
  it('accepts a correctly signed webhook only', () => {
    expect(adapter.verifyWebhookSignature(body, sign('app-secret'))).toBe(true);
    expect(adapter.verifyWebhookSignature(body, sign('other'))).toBe(false);
    expect(adapter.verifyWebhookSignature(body + ' ', sign('app-secret'))).toBe(false);
    expect(adapter.verifyWebhookSignature(body, undefined)).toBe(false);
    expect(adapter.verifyWebhookSignature(body, 'sha256=00')).toBe(false);
  });
  it('rejects every webhook when no app secret is configured', () => {
    expect(new CloudApiAdapter({ appSecret: '' }).verifyWebhookSignature(body, sign(''))).toBe(false);
  });
});

describe('createWhatsAppSender', () => {
  it('needs a socket for baileys', () => {
    expect(() => createWhatsAppSender({ provider: 'baileys', nodeEnv: 'development' })).toThrow(/socket/i);
  });
});
