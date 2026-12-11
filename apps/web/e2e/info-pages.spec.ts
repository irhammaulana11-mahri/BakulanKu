import { expect, test } from '@playwright/test';
import { SCREENSHOTS, checkA11y, headingLevels, pageWidth, targetSizes } from './checks';

const PAGES = [
  { path: '/kebijakan-privasi', title: 'Kebijakan Privasi', shot: 'kebijakan-privasi' },
  { path: '/syarat-layanan', title: 'Syarat Layanan', shot: 'syarat-layanan' },
  { path: '/bantuan', title: 'Bantuan', shot: 'bantuan' },
  // No legal text, so no "Draf" notice.
  { path: '/aplikasi', title: 'Pasang Aplikasi', shot: 'aplikasi', draft: false },
];

for (const info of PAGES) {
  test.describe(info.title, () => {
    test.beforeEach(async ({ page }) => {
      await page.goto(info.path);
      await expect(page.getByRole('heading', { level: 1, name: info.title })).toBeVisible();
    });

    test('shows the draft notice, the date and an Indonesian title', async ({ page }) => {
      await expect(page).toHaveTitle(`${info.title} · BakulanKu`);
      const notice = page.getByRole('note').getByText('Draf — menunggu persetujuan');
      if (info.draft === false) await expect(notice).toHaveCount(0);
      else await expect(notice).toBeVisible();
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

test('privacy policy marks undecided facts visibly', async ({ page }) => {
  await page.goto('/kebijakan-privasi#kontak');
  const placeholder = page.getByText('«[belum ditentukan: alamat kantor]»').first();
  await expect(placeholder).toBeVisible();
  await page.screenshot({ path: `${SCREENSHOTS}/kebijakan-privasi-kontak-360.png` });
});

test('help answers open with a tap and the support number is a placeholder', async ({ page }) => {
  await page.goto('/bantuan');
  const question = page.getByText('Bagaimana cara memesan?');
  await question.click();
  await expect(page.getByText(/Buka link toko/)).toBeVisible();
  await page.screenshot({ path: `${SCREENSHOTS}/bantuan-terbuka-360.png` });
  await expect(page.getByText('«[belum ditentukan: nomor WhatsApp bantuan]»').first()).toBeVisible();
});

test('landing page footer links to the information pages', async ({ page }) => {
  await page.route('**/api/v1/markets', (route) => route.fulfill({ json: { items: [] } }));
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
  test('the terms list unbuilt features under "Dalam Pengembangan" and say online QRIS is not available', async ({ page }) => {
    await page.goto('/syarat-layanan');
    await expect(page.getByRole('heading', { level: 3, name: 'Dalam Pengembangan' })).toBeVisible();
    await expect(page.getByText('Pembayaran QRIS lewat BakulanKu (bayar di muka) belum tersedia.')).toBeVisible();
    await expect(page.getByText(/bila toko (memakai|menyediakan) qris/i)).toHaveCount(0);
  });

  test('the help page says online QRIS is not available yet and where employees are added', async ({ page }) => {
    await page.goto('/bantuan');
    await page.getByText('Bagaimana cara membayar?').click();
    await expect(page.getByText(/Pembayaran QRIS di muka lewat BakulanKu belum tersedia/)).toBeVisible();
    await page.getByText('Bisakah karyawan ikut memakai?').click();
    await expect(page.getByText(/menu Lainnya, bagian Karyawan/)).toBeVisible();
  });
});
