import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { RESERVED_SLUGS } from '@bakulanku/shared';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '../src/app');
const css = readFileSync(path.join(root, 'globals.css'), 'utf8');
const token = (name: string) => new RegExp(`--${name}:\\s*(#[0-9a-f]{6});`, 'i').exec(css)![1]!;

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(token(a)), luminance(token(b))].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

describe('design tokens', () => {
  it.each([
    ['earth', 'sand'], ['earth', 'white'], ['earth-soft', 'sand'], ['earth', 'surface'], ['earth-soft', 'surface'], ['terracotta-dark', 'surface'], ['earth-soft', 'white'],
    ['white', 'terracotta'], ['white', 'terracotta-dark'], ['white', 'olive'],
    ['terracotta-dark', 'sand'], ['terracotta-dark', 'white'], ['olive', 'sand'],
    // Status chips: warning, success and neutral.
    ['terracotta-dark', 'terracotta-soft'], ['olive-dark', 'olive-soft'], ['earth-soft', 'sand-deep'], ['earth', 'sand-deep'],
  ])('%s on %s is readable (>= 4.5:1)', (text, background) => {
    expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5);
  });
});

/** First URL segment of every page, looking through route groups. */
function topSegments(dir: string): string[] {
  return readdirSync(dir)
    .filter((name) => statSync(path.join(dir, name)).isDirectory())
    .flatMap((name) => (name.startsWith('(') ? topSegments(path.join(dir, name)) : [name]));
}

describe('routes', () => {
  it('reserves every top-level path so no store can shadow it', () => {
    for (const segment of topSegments(root).filter((name) => !name.startsWith('['))) {
      expect(RESERVED_SLUGS as readonly string[]).toContain(segment);
    }
  });
});
