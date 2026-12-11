import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { appPage } from '@/content/app';

const text = (node: unknown) => renderToStaticMarkup(node as never).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const all = () => [appPage.intro, ...appPage.sections.map((s) => s.body)].map(text).join(' ');

describe('app page (/aplikasi)', () => {
  it('lives at /aplikasi and is not marked as a legal draft', () => {
    expect(appPage.path).toBe('/aplikasi');
    expect(appPage.legalDraft).toBe(false);
  });

  it('explains installing from Chrome, which works today', () => {
    expect(all()).toContain('Chrome');
    expect(all()).toMatch(/layar utama/i);
  });

  it('says honestly that the APK is not available yet and offers no download link', () => {
    const html = [appPage.intro, ...appPage.sections.map((s) => s.body)].map((n) => renderToStaticMarkup(n as never)).join('');
    expect(all()).toMatch(/APK/);
    expect(all()).toContain('Dalam Pengembangan');
    expect(html).not.toMatch(/href="[^"]*(\.apk|\/unduh)/);
  });

  it('never claims offline use and addresses the reader as "Anda"', () => {
    const body = all();
    expect(body).toMatch(/butuh internet/i);
    expect(body).not.toMatch(/tanpa internet (bisa|tetap)|bisa dipakai offline|mode offline/i);
    expect(body).not.toMatch(/\bkamu\b/i);
  });
});
