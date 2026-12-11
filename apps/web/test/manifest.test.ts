/** The web app manifest: what Chrome on Android shows when it offers to install BakulanKu, and where the shortcuts lead. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from '../src/app/manifest';

const PUBLIC = join(__dirname, '..', 'public');
const APP = join(__dirname, '..', 'src', 'app');
const m = manifest();

/** Width, height and PNG colour type from the header, so no image library is needed. */
function pngInfo(src: string) {
  const file = join(PUBLIC, src);
  expect(existsSync(file), `${src} exists`).toBe(true);
  const bytes = readFileSync(file);
  expect(bytes.subarray(1, 4).toString()).toBe('PNG');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), colorType: bytes[25] };
}
const sizeOf = (sizes: string | undefined) => sizes?.split('x').map(Number) ?? [];

describe('identity and display', () => {
  it('has a stable id, stays inside its own scope and opens like an app', () => {
    expect(m.id).toBe('/');
    expect(m.scope).toBe('/');
    expect(m.start_url?.startsWith(m.scope ?? '/')).toBe(true);
    expect(m.display).toBe('standalone');
    expect(m.orientation).toBe('portrait');
    expect(m.lang).toBe('id');
  });

  it('names the app, in Indonesian and without claiming offline use', () => {
    expect(m.name).toBe('BakulanKu');
    expect(m.short_name).toBe('BakulanKu');
    expect(m.description).toBeTruthy();
    expect(JSON.stringify(m).toLowerCase()).not.toContain('offline');
  });

  it('uses the brand colours', () => {
    expect(m.theme_color?.toLowerCase()).toBe('#b5562e');
    expect(m.background_color?.toLowerCase()).toBe('#f6f1e7');
  });
});

describe('icons', () => {
  const icons = m.icons ?? [];
  const find = (size: number, purpose: string) =>
    icons.find((icon) => sizeOf(icon.sizes)[0] === size && (icon.purpose ?? 'any') === purpose);

  it.each([192, 512])('has a %i px icon for "any" and one for "maskable"', (size) => {
    expect(find(size, 'any')).toBeDefined();
    expect(find(size, 'maskable')).toBeDefined();
  });

  it('never mixes purposes in one entry (Chrome warns about "any maskable")', () => {
    for (const icon of icons) expect(['any', 'maskable', undefined]).toContain(icon.purpose);
  });

  it('points at real PNG files whose size is the declared size', () => {
    for (const icon of icons) {
      expect(icon.type).toBe('image/png');
      const info = pngInfo(icon.src);
      expect([info.width, info.height]).toEqual(sizeOf(icon.sizes));
    }
  });

  it('keeps maskable icons fully opaque (RGB, no alpha), or the launcher shows a hole in the corners', () => {
    for (const icon of icons.filter((i) => i.purpose === 'maskable')) expect(pngInfo(icon.src).colorType).toBe(2);
  });
});

describe('shortcuts', () => {
  const shortcuts = m.shortcuts ?? [];

  it('opens Pesanan, Kasir and Kas', () => {
    expect(shortcuts.map((s) => s.name)).toEqual(['Pesanan', 'Kasir', 'Kas']);
  });

  it('leads to merchant pages that exist, inside the scope', () => {
    for (const shortcut of shortcuts) {
      expect(shortcut.url.startsWith('/pedagang/')).toBe(true);
      const route = shortcut.url.replace('/pedagang/', '');
      expect(existsSync(join(APP, '(pedagang)', 'pedagang', route, 'page.tsx')), shortcut.url).toBe(true);
      expect(shortcut.short_name?.length ?? 0).toBeLessThanOrEqual(12);
    }
  });
});

describe('screenshots', () => {
  const screenshots = m.screenshots ?? [];

  it('has a narrow (phone) and a wide screenshot, each labelled in Indonesian', () => {
    expect(screenshots.some((s) => s.form_factor === 'narrow')).toBe(true);
    expect(screenshots.some((s) => s.form_factor === 'wide')).toBe(true);
    for (const shot of screenshots) expect(shot.label).toBeTruthy();
  });

  it('points at real PNG files whose size is the declared size', () => {
    for (const shot of screenshots) {
      const info = pngInfo(shot.src);
      expect([info.width, info.height]).toEqual(sizeOf(shot.sizes));
    }
  });

  it('are served from a path the sign-in proxy leaves alone', () => {
    for (const shot of screenshots) expect(shot.src.startsWith('/icons/')).toBe(true);
  });
});

describe('categories', () => {
  it('describes the app as business and shopping', () => {
    expect(m.categories).toEqual(expect.arrayContaining(['business', 'shopping']));
  });
});
