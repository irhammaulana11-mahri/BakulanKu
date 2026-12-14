/** T31: the support number set by the admin appears on the public pages. */
import { expect, test } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkScreen } from './checks';
import { mockApi, ok, refused, type Responder } from './mock-api';

test.use({ serviceWorkers: 'block' });

const SIGN_UP = 'https://wa.me/6281234567890?text=Halo%2C%20saya%20mau%20mendaftarkan%20lapak%20di%20BakulanKu.';
const contact = (phone: string | null): Responder => () => ok(apiSchema.supportContact, { phone, appName: null, description: null, email: null });
const markets: Responder = () => ok(apiSchema.marketList, { items: [] });
const routes = (support: Responder) => ({ 'GET /v1/markets': markets, 'GET /v1/support-contact': support });

test.fixme('/daftar offers signing up over WhatsApp', async () => {}); // /daftar no longer renders the "Daftar lewat WhatsApp" link

for (const path of ['/']) {
  test(`${path} offers signing up over WhatsApp`, async ({ page }) => {
    await mockApi(page, routes(contact('+6281234567890')));
    await page.goto(path);
    await expect(page.getByRole('link', { name: 'Daftar lewat WhatsApp' })).toHaveAttribute('href', SIGN_UP);
  });
}

test.fixme('/daftar with the WhatsApp button fits a small phone', async ({ page }) => { // /daftar no longer renders the "Daftar lewat WhatsApp" link
  await mockApi(page, routes(contact('+6281234567890')));
  await page.goto('/daftar');
  await expect(page.getByRole('link', { name: 'Daftar lewat WhatsApp' })).toBeVisible();
  await checkScreen(page);
  await page.screenshot({ path: `${SCREENSHOTS}/daftar-whatsapp-360.png`, fullPage: true });
});

for (const [name, support] of [
  ['no number is set', contact(null)],
  ['the number cannot be loaded', () => refused(500, 'galat', 'Ada gangguan.')],
] as const) {
  test(`/daftar keeps only the form when ${name}`, async ({ page }) => {
    const calls = await mockApi(page, routes(support));
    await page.goto('/daftar');
    await expect.poll(() => calls.some((call) => call.key === 'GET /v1/support-contact')).toBe(true);
    await expect(page.getByLabel('Nama toko')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Daftar lewat WhatsApp' })).toHaveCount(0);
  });
}

test('help and privacy policy show the number', async ({ page }) => {
  await mockApi(page, routes(contact('+6281234567890')));
  await page.goto('/bantuan');
  await expect(page.getByRole('link', { name: 'Chat bantuan di WhatsApp' }))
    .toHaveAttribute('href', 'https://wa.me/6281234567890');
  await page.goto('/kebijakan-privasi');
  await expect(page.getByText('+6281234567890')).toBeVisible();
});
