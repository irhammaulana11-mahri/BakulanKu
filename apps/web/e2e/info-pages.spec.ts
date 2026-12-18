import { expect, test } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkA11y, headingLevels, pageWidth, targetSizes } from './checks';
import { mockApi, ok, refused } from './mock-api';

const PAGES = [
  { path: '/kebijakan-privasi', title: 'Kebijakan Privasi', shot: 'kebijakan-privasi' },
  { path: '/syarat-layanan', title: 'Syarat Layanan', shot: 'syarat-layanan' },
  { path: '/bantuan', title: 'Bantuan', shot: 'bantuan' },
  { path: '/aplikasi', title: 'Pasang Aplikasi', shot: 'aplikasi' },
];

for (const info of PAGES) {
  test.describe(info.title, () => {
    test.beforeEach(async ({ page }) => {
      await page.goto(info.path);
      await expect(page.getByRole('heading', { level: 1, name: info.title })).toBeVisible();
    });

    test('is final: shows the date and an Indonesian title, with no draft notice', async ({ page }) => {
      await expect(page).toHaveTitle(`${info.title} · BakulanKu`);
      await expect(page.getByRole('note').getByText('Draf — menunggu persetujuan')).toHaveCount(0);
      await expect(page.getByText('«[')).toHaveCount(0);
      await expect(page.getByText(/Terakhir diperbarui \d{1,2} \w+ \d{4}/)).toBeVisible();
      await page.screenshot({ path: `${SCREENSHOTS}/${info.shot}-atas-360.png` });
    });

    test('fits a 360px screen without sideways scrolling', async ({ page }) => {
      expect(await pageWidth(page)).toBeLessThanOrEqual(360);
      await page.screenshot({ path: `${SCREENSHOTS}/${info.shot}-360.png`, fullPage: true });
    });

    test('every link and control is at least 48px tall and wide', async ({ page }) => {
      const sizes = await targetSizes(page, 'body');
      expect(sizes.length).toBeGreaterThan(5);
      expect(sizes.filter(({ width, height }) => height < 48 || width < 48)).toEqual([]);
    });

    test('has one h1 and never skips a heading level', async ({ page }) => {
      const levels = await headingLevels(page);
      expect(levels[0]).toBe(1);
      expect(levels.filter((level) => level === 1)).toHaveLength(1);
      const jumps = levels.flatMap((level, i) => (i > 0 && level > levels[i - 1]! + 1 ? [`h${levels[i - 1]} → h${level}`] : []));
      expect(jumps).toEqual([]);
    });

    test('has no automatically detectable accessibility problems', async ({ page }) => {
      await checkA11y(page);
    });

    test('table of contents jumps to each section', async ({ page }) => {
      const toc = page.getByRole('navigation', { name: 'Daftar isi' });
      const hrefs = await toc.getByRole('link').evaluateAll((links) => links.map((a) => a.getAttribute('href')!));
      expect(hrefs.length).toBeGreaterThanOrEqual(3);
      for (const href of hrefs) await expect(page.locator(`h2${href}`)).toHaveCount(1);

      const last = hrefs.at(-1)!;
      await toc.locator(`a[href="${last}"]`).click();
      await expect(page).toHaveURL(new RegExp(`${last}$`));
      await expect(page.locator(last)).toBeInViewport();
    });

    test('links to the other information pages from the footer', async ({ page }) => {
      const footer = page.getByRole('contentinfo').getByRole('navigation', { name: 'Informasi' });
      for (const other of PAGES) {
        const link = footer.getByRole('link', { name: other.title, exact: false });
        await expect(link).toHaveAttribute('href', other.path);
        if (other.path === info.path) await expect(link).toHaveAttribute('aria-current', 'page');
      }
      await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${SCREENSHOTS}/${info.shot}-bawah-360.png` });
    });
  });
}

test('privacy policy names who runs BakulanKu, with an address and contacts', async ({ page }) => {
  await page.goto('/kebijakan-privasi#kontak');
  await expect(page.getByText('Irham M').first()).toBeVisible();
  await expect(page.getByText('Probolinggo').first()).toBeVisible();
  await expect(page.getByText('irhammaulana11@gmail.com').first()).toBeVisible();
  await expect(page.getByText('18 tahun').first()).toBeVisible();
  await page.screenshot({ path: `${SCREENSHOTS}/kebijakan-privasi-kontak-360.png` });
});

test('help answers open with a tap and the support hours are stated', async ({ page }) => {
  await page.goto('/bantuan');
  const question = page.getByText('Bagaimana cara memesan?');
  await question.click();
  await expect(page.getByText(/Buka link toko/)).toBeVisible();
  await page.screenshot({ path: `${SCREENSHOTS}/bantuan-terbuka-360.png` });
  await expect(page.getByText('setiap hari, pukul 08.00 sampai 22.00 WIB').first()).toBeVisible();
});

test('landing page footer links to the information pages', async ({ page }) => {
  await page.route('**/api/v1/markets', (route) => route.fulfill({ json: { items: [] } }));
  await page.route('**/api/v1/plan-prices', (route) => route.fulfill({ json: { items: [] } }));
  await page.goto('/');
  const footer = page.getByRole('contentinfo');
  for (const info of PAGES) await expect(footer.getByRole('navigation', { name: 'Informasi' }).getByRole('link', { name: info.title })).toHaveAttribute('href', info.path);
  expect(await pageWidth(page)).toBeLessThanOrEqual(360);
  const sizes = await targetSizes(page, 'footer');
  expect(sizes.filter(({ width, height }) => height < 48 || width < 48)).toEqual([]);
  await checkA11y(page);
  await page.screenshot({ path: `${SCREENSHOTS}/landing-360.png`, fullPage: true });
});

// Product Owner decision (8 Dec 2026): unbuilt features are never presented as active.
test.describe('feature claims', () => {
  test('the terms show no "Dalam Pengembangan" block while nothing is in it and describe paying up front as QRIS or transfer to the merchant', async ({ page }) => {
    await page.goto('/syarat-layanan');
    await expect(page.getByRole('heading', { level: 3, name: 'Dalam Pengembangan' })).toHaveCount(0);
    await expect(page.getByText(/Bayar di muka: Anda membayar lewat QRIS atau transfer/)).toBeVisible();
    await expect(page.getByText(/bila toko (memakai|menyediakan) qris/i)).toHaveCount(0);
  });

  test('the help page explains paying up front and where employees are added', async ({ page }) => {
    await page.goto('/bantuan');
    await page.getByText('Bagaimana cara membayar?').click();
    await expect(page.getByText(/bayar di muka lewat QRIS atau transfer/)).toBeVisible();
    await page.getByText('Bisakah karyawan ikut memakai?').click();
    await expect(page.getByText(/menu Lainnya, bagian Karyawan/)).toBeVisible();
  });
});

test.describe('plan prices on help page', () => {
  test('shows admin-configured prices in "Berapa biayanya?"', async ({ page }) => {
    await mockApi(page, {
      'GET /v1/plan-prices': () => ok(apiSchema.publicPlanPrices, {
        items: [
          { plan: 'pedagang', cycle: 'bulanan', amount: 35_000 },
          { plan: 'pedagang', cycle: 'tahunan', amount: 350_000 },
          { plan: 'juragan', cycle: 'bulanan', amount: 75_000 },
          { plan: 'juragan', cycle: 'tahunan', amount: null },
        ],
      }),
    });
    await page.goto('/bantuan');
    await page.getByText('Berapa biayanya?').click();
    await expect(page.getByText(/Paket Pedagang Rp35\.000 per bulan \(atau Rp350\.000 per tahun\) dan Paket Juragan Rp75\.000 per bulan/)).toBeVisible();
  });

  test('shows gratis for 0 and Harga belum diumumkan for null in "Berapa biayanya?"', async ({ page }) => {
    await mockApi(page, {
      'GET /v1/plan-prices': () => ok(apiSchema.publicPlanPrices, {
        items: [
          { plan: 'pedagang', cycle: 'bulanan', amount: 0 },
          { plan: 'pedagang', cycle: 'tahunan', amount: null },
          { plan: 'juragan', cycle: 'bulanan', amount: null },
          { plan: 'juragan', cycle: 'tahunan', amount: null },
        ],
      }),
    });
    await page.goto('/bantuan');
    await page.getByText('Berapa biayanya?').click();
    await expect(page.getByText(/Paket Pedagang gratis; Paket Juragan: Harga belum diumumkan/)).toBeVisible();
  });

  test('shows fallback message when loading prices fails on help page', async ({ page }) => {
    await mockApi(page, {
      'GET /v1/plan-prices': () => refused(500, 'galat_server', 'Gagal memuat harga.'),
    });
    await page.goto('/bantuan');
    await page.getByText('Berapa biayanya?').click();
    await expect(page.getByText(/Hubungi bantuan untuk harga/)).toBeVisible();
  });
});
