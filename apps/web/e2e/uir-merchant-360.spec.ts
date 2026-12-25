/** UIR-04: the daily merchant screens at phone width: nothing squeezed, nothing running into its neighbour, the main list in reach. */
import { expect, test } from '@playwright/test';
import { merchantRoutes, mockApi, storePath } from './support/merchant';

const emptyOrders = { [`GET ${storePath('/orders')}`]: () => ({ items: [], nextCursor: null }) };

test('bottom menu: every label stays inside its own slot', async ({ page }) => {
  await mockApi(page, merchantRoutes(emptyOrders));
  await page.goto('/pedagang/pesanan');
  const nav = page.getByRole('navigation', { name: 'Menu utama' });
  await expect(nav).toBeVisible();
  const slots = await nav.locator('li > a').evaluateAll((links) => links.map((link) => {
    const range = document.createRange();
    const text = [...link.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).at(-1)!;
    range.selectNodeContents(text);
    const label = range.getBoundingClientRect();
    const slot = link.getBoundingClientRect();
    return { name: link.textContent, left: label.left, right: label.right, over: Math.max(slot.left - label.left, label.right - slot.right, 0) };
  }));
  for (const slot of slots) expect(slot.over, `${slot.name} spills out of its menu slot`).toBeLessThanOrEqual(0.5);
  // Neighbouring words must not touch ("DashboardPesanan").
  slots.slice(1).forEach((slot, index) => expect(slot.left - slots[index]!.right, `${slots[index]!.name} and ${slot.name} touch`).toBeGreaterThanOrEqual(3));
});

test('order board: the "Siap diambil" card keeps its hint readable beside the action', async ({ page }) => {
  await mockApi(page, merchantRoutes(emptyOrders));
  await page.goto('/pedagang/pesanan');
  const hint = page.getByText('Menunggu pembeli', { exact: true });
  await expect(hint).toBeVisible();
  const box = (await hint.boundingBox())!;
  // One short line, not a column of broken words.
  expect(box.height).toBeLessThan(36);
});

test('products: the list starts in the first screen, and the header actions take at most two rows', async ({ page }) => {
  await mockApi(page, merchantRoutes());
  await page.goto('/pedagang/produk');
  const search = page.getByRole('searchbox').or(page.getByPlaceholder('Cari barang atau kategori…'));
  await expect(search.first()).toBeVisible();
  const top = (await search.first().boundingBox())!.y;
  expect(top).toBeLessThan(800);
  const buttons = await page.getByRole('main').locator('a, button').filter({ hasText: /Harga hari ini|Tambah barang/ }).evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(new Set(buttons).size).toBeLessThanOrEqual(2);
});

test('cash: every tab is reachable without sideways scrolling, and the Kasir page-size choice stays in its card', async ({ page }) => {
  await mockApi(page, merchantRoutes({ [`GET ${storePath('/cash/entries')}`]: () => ({ items: [], nextCursor: null }) }));
  await page.goto('/pedagang/kas');
  const tablist = page.getByRole('tablist').first();
  await expect(tablist).toBeVisible();
  const clipped = await tablist.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
  expect(clipped, 'a tab is cut off at the edge').toBe(false);

  await page.goto('/pedagang/kasir');
  const group = page.getByRole('radiogroup', { name: 'Jumlah barang per halaman' });
  await expect(group).toBeVisible();
  const box = (await group.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(360 - 8);
});
