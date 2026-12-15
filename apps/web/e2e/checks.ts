import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

// Git-ignored; CI uploads it as an artifact.
export const SCREENSHOTS = path.join(import.meta.dirname, '..', 'screenshots');
const INTERACTIVE = 'button, summary, a[href], input, select, textarea, [role="spinbutton"], [tabindex]:not([tabindex="-1"])';

export async function checkA11y(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  const summary = results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  expect(summary).toEqual([]);
  expect(results.passes.length).toBeGreaterThan(10); // axe really ran
}

/** Size of every visible interactive element inside `scope`. */
export async function targetSizes(page: Page, scope: string) {
  return page.locator(scope).locator(INTERACTIVE).evaluateAll((elements) =>
    elements
      .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden')
      // Leaflet's own zoom buttons and tile-provider attribution links: fixed, tiny by the library and by the
      // providers' terms, not a BakulanKu control. Pinch/scroll-wheel zoom works without them.
      .filter((el) => !el.closest('.leaflet-control-container'))
      .map((el) => {
        const box = el.getBoundingClientRect();
        const name = el.getAttribute('aria-label') ?? el.textContent?.trim() ?? el.tagName;
        return { name: `${el.tagName.toLowerCase()} "${name}"`, width: Math.round(box.width), height: Math.round(box.height) };
      }));
}

export async function pageWidth(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth);
}

/** The layout rules of the Definition of Done at once: 360px wide, 48px targets, no axe violations. */
export async function checkScreen(page: Page, scope = 'main') {
  expect(await pageWidth(page)).toBeLessThanOrEqual(360);
  const sizes = await targetSizes(page, scope);
  expect(sizes.filter(({ width, height }) => height < 48 || width < 48)).toEqual([]);
  await checkA11y(page);
}

/** Heading levels in document order, e.g. [1, 2, 2, 3, 2]. */
export async function headingLevels(page: Page) {
  return page.locator('h1, h2, h3, h4, h5, h6').evaluateAll((els) => els.map((el) => Number(el.tagName.slice(1))));
}
