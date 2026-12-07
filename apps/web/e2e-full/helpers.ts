import { createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, type Browser, type Page } from '@playwright/test';
import { OUTBOX } from './environment';

/** The newest WhatsApp message to `phone` (+62…) that matches; returns the first capture group or the whole text. */
export async function whatsApp(phone: string, pattern: RegExp): Promise<string> {
  let found = '';
  await expect.poll(async () => {
    const log = await readFile(OUTBOX, 'utf8').catch(() => '');
    for (const entry of log.split(/^--- /m).reverse()) {
      const match = entry.includes(` ke ${phone} `) && entry.match(pattern);
      if (match) {
        found = match[1] ?? match[0];
        return true;
      }
    }
    return false;
  }, { message: `WhatsApp message matching ${pattern}`, timeout: 20_000 }).toBe(true);
  return found;
}

/** One person's phone: its own cookies and storage. */
export async function phone(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  return context.newPage();
}

export async function signIn(page: Page, number: string) {
  await page.goto('/masuk');
  await page.getByLabel('Nomor WhatsApp').fill(number);
  await page.getByRole('button', { name: 'Kirim kode' }).click();
  await expect(page.getByLabel('Kode 6 angka')).toBeVisible();
  await page.getByLabel('Kode 6 angka').fill(await whatsApp(number, /Kode masuk BakulanKu: (\d{6})/));
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page).not.toHaveURL(/\/masuk/);
}

/** What the authenticator app would show now (RFC 6238), computed here so the test owes nothing to the API's code. */
export function authenticatorCode(key: string): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac('sha1', key).update(counter).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
