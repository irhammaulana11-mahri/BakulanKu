import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const WEB_ROOT = path.resolve(import.meta.dirname, '..');
const SCAN_ROOTS = ['src/components', 'src/app'] as const;
/** A QR code must be black on white (#fff / #000) so phone cameras read it on any theme. */
const ALLOWED_FILES = new Set([
  'src/components/qr-code.tsx',
  // The browser's address bar and the installed app's splash screen take a color value, never a CSS variable.
  'src/app/manifest.ts',
  'src/app/layout.tsx',
]);

// A color written in code follows a quote, a backtick, a colon, a comma or a bracket; "Pesanan #A12" in a sentence does not.
const HEX_LITERAL = /(?<=['"`:,(])#[0-9a-fA-F]{3,8}\b/g;

function collectSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
    } else if (
      entry.isFile()
      && entry.name !== 'globals.css'
      && !/\.test\.[^/]+$/.test(entry.name)
      && (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx'))
    ) {
      files.push(fullPath);
    }
  }
  return files;
}

function isCommentLine(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*') || trimmed.startsWith('{/*');
}

function isUrlFragment(line: string, index: number, length: number): boolean {
  const before = line.slice(0, index);
  const after = line.slice(index + length);
  if (before.endsWith('/')) return true;
  if (/href\s*=\s*["'{`]?$/.test(before)) return true;
  if (after.startsWith('=') || after.startsWith('-')) return true;
  return false;
}

function findHexOffenses(filePath: string): string[] {
  const relPath = path.relative(WEB_ROOT, filePath).split(path.sep).join('/');
  if (ALLOWED_FILES.has(relPath)) return [];

  const lines = readFileSync(filePath, 'utf8').split(/\r?\n/);
  const offenses: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (isCommentLine(line)) continue;

    // Strip HTML character references (e.g. &#39;, &#x27;) before scanning for hex colors.
    const sanitized = line.replace(/&#x?[0-9a-fA-F]+;/g, '');
    for (const match of sanitized.matchAll(HEX_LITERAL)) {
      if (isUrlFragment(sanitized, match.index, match[0].length)) continue;
      offenses.push(`${relPath}:${i + 1}: ${match[0]}`);
    }
  }

  return offenses;
}

describe('design tokens', () => {
  it('forbids hard-coded hex colors in components and app routes (except qr-code.tsx)', () => {
    const files = SCAN_ROOTS.flatMap((root) => collectSourceFiles(path.join(WEB_ROOT, root)));
    expect(files.length).toBeGreaterThan(0);

    const offenses = files.flatMap(findHexOffenses);
    expect(offenses, offenses.join('\n')).toEqual([]);
    // Reads every source file: well under a second alone, but the local gate runs it beside other heavy work.
  }, 30_000);
});
