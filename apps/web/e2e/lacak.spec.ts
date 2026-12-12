import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { checkScreen } from './checks';
import { mockApi, ok, refused, uuid } from './mock-api';

const ORDER_ID = uuid(501);

test.describe('Lacak pesanan', () => {
  test('is on the landing page and the footer, and a code with the number leads to the order link', async ({ page }) => {
    const calls = await mockApi(page, {
      'POST /v1/orders/lookup': () => ok(apiSchema.orderLookup, { orderId: ORDER_ID, trackingToken: 'rahasia/token+1' }),
    });
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Lacak pesanan' }).first()).toHaveAttribute('href', '/lacak');
    await page.goto('/lacak');
    await expect(page.getByRole('heading', { level: 1, name: 'Lacak pesanan' })).toBeVisible();
    await checkScreen(page);

    await page.getByLabel('Kode pesanan').fill('bk 7k3m9q');
    await page.getByLabel('Nomor WhatsApp saat memesan').fill('0812 3456 7890');
    await page.getByRole('button', { name: 'Lacak pesanan' }).click();
    await page.waitForURL(`**/pesanan/${ORDER_ID}#t=rahasia%2Ftoken%2B1`);
    expect(calls.find((c) => c.key === 'POST /v1/orders/lookup')!.body).toEqual({ code: 'BK-7K3M9Q', phone: '0812 3456 7890' });
  });

  test('says what is wrong with the form before asking the server', async ({ page }) => {
    const calls = await mockApi(page, {});
    await page.goto('/lacak');
    await page.getByRole('button', { name: 'Lacak pesanan' }).click();
    await expect(page.getByText(/Kode pesanan terdiri dari 6 huruf dan angka/)).toBeVisible();
    await expect(page.getByText(/Isi nomor WhatsApp yang dipakai saat memesan/)).toBeVisible();
    await page.getByLabel('Kode pesanan').fill('BK-0K3M9Q');
    await page.getByLabel('Nomor WhatsApp saat memesan').fill('0812 3456 7890');
    await page.getByRole('button', { name: 'Lacak pesanan' }).click();
    await expect(page.getByText(/Kode pesanan terdiri dari 6 huruf dan angka/)).toBeVisible();
    expect(calls.filter((c) => c.key.startsWith('POST'))).toHaveLength(0);
  });

  test('shows the same words for a pair that does not match, and when there were too many tries', async ({ page }) => {
    let answer = refused(404, 'pesanan_tidak_ditemukan', 'Pesanan tidak ditemukan. Periksa kode dan nomor WhatsApp yang dipakai saat memesan.');
    await mockApi(page, { 'POST /v1/orders/lookup': () => answer });
    await page.goto('/lacak');
    await page.getByLabel('Kode pesanan').fill('BK-7K3M9Q');
    await page.getByLabel('Nomor WhatsApp saat memesan').fill('0812 3456 7890');
    await page.getByRole('button', { name: 'Lacak pesanan' }).click();
    await expect(page.getByText(/Pesanan tidak ditemukan\. Periksa kode/)).toBeVisible();
    await expect(page).toHaveURL(/\/lacak$/);
    answer = refused(429, 'terlalu_sering', 'Terlalu banyak percobaan. Coba lagi satu jam lagi, atau buka link pesanan dari WhatsApp.');
    await page.getByRole('button', { name: 'Lacak pesanan' }).click();
    await expect(page.getByText(/Terlalu banyak percobaan/)).toBeVisible();
    await checkScreen(page);
  });
});
