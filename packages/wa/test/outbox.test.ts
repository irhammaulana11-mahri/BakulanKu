import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { OutboxSender, createWhatsAppSender } from '../src';

const dir = await mkdtemp(path.join(tmpdir(), 'bakulanku-outbox-'));
afterAll(() => rm(dir, { recursive: true, force: true }));

describe('OutboxSender', () => {
  it('appends every message to the file, creating the folder', async () => {
    const file = path.join(dir, 'nested', 'wa.log');
    const sender = new OutboxSender({ filePath: file });
    const first = await sender.sendText({ to: '+6281234562210', text: 'Kode masuk BakulanKu: 111111\n\nBerlaku 5 menit.' });
    const second = await sender.sendText({ to: '+6285700000001', text: 'Pesanan siap diambil' });
    expect(first.messageId).not.toBe(second.messageId);
    const content = await readFile(file, 'utf8');
    expect(content).toContain('+6281234562210');
    expect(content).toContain('Kode masuk BakulanKu: 111111\n\nBerlaku 5 menit.');
    expect(content.indexOf('111111')).toBeLessThan(content.indexOf('Pesanan siap diambil'));
  });

  it('keeps the file readable by its owner only', async () => {
    const file = path.join(dir, 'private.log');
    await new OutboxSender({ filePath: file }).sendText({ to: '+6281234562210', text: 'Halo' });
    expect((await stat(file)).mode & 0o077).toBe(0);
  });

  it('is never allowed in production', () => {
    expect(() => new OutboxSender({ filePath: path.join(dir, 'x.log'), nodeEnv: 'production' })).toThrow(/production/);
  });

  it('is built by createWhatsAppSender', () => {
    const sender = createWhatsAppSender({ provider: 'outbox', filePath: path.join(dir, 'y.log'), nodeEnv: 'test' });
    expect(sender.provider).toBe('outbox');
  });
});
