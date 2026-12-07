import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Git-ignored; CI uploads it as an artifact.
const SCREENSHOTS = path.join(import.meta.dirname, '..', 'screenshots');
const INTERACTIVE = 'button, a[href], input, select, textarea, [role="spinbutton"], [tabindex]:not([tabindex="-1"])';

async function checkA11y(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  const summary = results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  expect(summary).toEqual([]);
  expect(results.passes.length).toBeGreaterThan(10); // axe really ran
}

/** Size of every visible interactive element inside `scope`. */
async function targetSizes(page: Page, scope: string) {
  return page.locator(scope).locator(INTERACTIVE).evaluateAll((elements) =>
    elements
      .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden')
      .map((el) => {
        const box = el.getBoundingClientRect();
        const name = el.getAttribute('aria-label') ?? el.textContent?.trim() ?? el.tagName;
        return { name: `${el.tagName.toLowerCase()} "${name}"`, width: Math.round(box.width), height: Math.round(box.height) };
      }));
}

test.beforeEach(async ({ page }) => {
  await page.goto('/contoh-ui');
  await expect(page.getByRole('heading', { level: 1, name: 'Contoh komponen' })).toBeVisible();
});

test('fits a 360px screen without sideways scrolling', async ({ page }) => {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  await page.screenshot({ path: `${SCREENSHOTS}/contoh-ui-360.png`, fullPage: true });
});

test('every button, link and field is at least 48px tall and wide', async ({ page }) => {
  const sizes = await targetSizes(page, 'main');
  expect(sizes.length).toBeGreaterThan(15);
  const tooSmall = sizes.filter(({ width, height }) => height < 48 || width < 48);
  expect(tooSmall).toEqual([]);
});

test('has no automatically detectable accessibility problems', async ({ page }) => {
  await checkA11y(page);
});

test('stepper works with the keyboard and never shows float noise', async ({ page }) => {
  const chili = page.getByRole('spinbutton', { name: 'Cabai merah' });
  await expect(chili).toHaveAttribute('aria-valuetext', '0,5 kg');

  await chili.focus();
  await page.keyboard.press('ArrowUp');
  await expect(chili).toHaveAttribute('aria-valuetext', '0,75 kg');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(chili).toHaveAttribute('aria-valuetext', '0,25 kg');
  await page.keyboard.press('Home');
  await expect(chili).toHaveText('0 kg');

  const minus = page.getByRole('button', { name: 'Kurangi 0,25 kg' }).first();
  await expect(minus).toHaveAttribute('aria-disabled', 'true');
  await minus.click({ force: true }); // aria-disabled: still clickable, does nothing
  await expect(chili).toHaveText('0 kg');

  // Tab from the amount reaches the + button; Enter and Space both press it.
  await chili.focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Tambah 0,25 kg' }).first()).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  await expect(chili).toHaveText('0,5 kg');

  await chili.focus();
  await page.keyboard.press('End');
  await expect(chili).toHaveText('10 kg');
  await expect(page.getByRole('button', { name: 'Tambah 0,25 kg' }).first()).toHaveAttribute('aria-disabled', 'true');
});

test('sheet opens from the keyboard, keeps focus inside, and closes with Esc', async ({ page }) => {
  const opener = page.getByRole('button', { name: 'Ubah berat cabai' });
  await opener.focus();
  await page.keyboard.press('Enter');

  const sheet = page.getByRole('dialog', { name: 'Berat cabai merah' });
  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveAccessibleDescription('Sesuaikan dengan hasil timbangan.');

  for (let i = 0; i < 8; i += 1) {
    await page.keyboard.press('Tab');
    expect(await sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Shift+Tab');
  expect(await sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);

  const sizes = await targetSizes(page, 'dialog');
  expect(sizes.filter(({ width, height }) => height < 48 || width < 48)).toEqual([]);
  await checkA11y(page);
  await page.screenshot({ path: `${SCREENSHOTS}/sheet-360.png` });

  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(opener).toBeFocused();

  // Change the weight and save.
  await page.keyboard.press('Enter');
  await sheet.getByRole('spinbutton', { name: 'Berat' }).focus();
  await page.keyboard.press('ArrowUp');
  await sheet.getByRole('button', { name: 'Simpan berat' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText('Tersimpan: 0,5 kg')).toBeVisible();
});

test('tapping the dimmed area or the close button closes the sheet', async ({ page }) => {
  const sheet = page.getByRole('dialog', { name: 'Berat cabai merah' });
  await page.getByRole('button', { name: 'Ubah berat cabai' }).click();
  await sheet.getByRole('button', { name: 'Tutup' }).click();
  await expect(sheet).toBeHidden();

  await page.getByRole('button', { name: 'Ubah berat cabai' }).click();
  await expect(sheet).toBeVisible();
  await page.mouse.click(180, 20);
  await expect(sheet).toBeHidden();
});

test('error blocks speak Indonesian and offer a retry only when it can help', async ({ page }) => {
  const status = page.getByRole('region', { name: 'Status' });
  await expect(status.getByText('Tidak ada sinyal. Periksa internet Anda, lalu coba lagi.')).toBeVisible();
  await expect(status.getByText('Anda tidak punya izin untuk melihat buku kas.')).toBeVisible();
  // Connection and server errors get a retry; a permission error does not.
  await expect(status.getByRole('button', { name: 'Coba lagi' })).toHaveCount(2);
});

test('shows a banner while the phone is offline', async ({ page, context }) => {
  await context.setOffline(true);
  await expect(page.getByText('Sinyal putus. Periksa internet Anda.')).toBeVisible();
  await page.screenshot({ path: `${SCREENSHOTS}/offline-360.png` });
  await context.setOffline(false);
  await expect(page.getByText('Sinyal putus. Periksa internet Anda.')).toBeHidden();
});
