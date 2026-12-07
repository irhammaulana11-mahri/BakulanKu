import { describe, expect, it, vi } from 'vitest';
import { handleNotification } from '../src/jobs/notification';

describe('handleNotification', () => {
  it('sends a validated message through the sender', async () => {
    const sendText = vi.fn().mockResolvedValue({ messageId: '1' });
    await handleNotification({ to: '081234562210', text: 'Pesanan siap diambil' }, { provider: 'baileys', sendText });
    expect(sendText).toHaveBeenCalledWith({ to: '+6281234562210', text: 'Pesanan siap diambil' });
  });
  it('rejects bad job data without sending', async () => {
    const sendText = vi.fn();
    await expect(handleNotification({ to: 'x', text: '' }, { provider: 'baileys', sendText })).rejects.toThrow();
    expect(sendText).not.toHaveBeenCalled();
  });
});
