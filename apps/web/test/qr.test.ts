import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { encodeQr } from '@/lib/qr';

const PYTHON = process.env.QR_VERIFY_PYTHON;

describe('encodeQr', () => {
  it('draws a square with the three finder patterns', () => {
    const m = encodeQr('HELLO');
    expect(m.length).toBe(21);
    expect(m.every((row) => row.length === 21)).toBe(true);
    expect([m[0]![0], m[0]![6], m[6]![0], m[6]![6], m[0]![14], m[14]![0]]).toEqual([true, true, true, true, true, true]);
  });
  it('grows the version with the text and refuses what cannot fit', () => {
    expect(encodeQr('a'.repeat(300)).length).toBeGreaterThan(encodeQr('a'.repeat(20)).length);
    expect(() => encodeQr('a'.repeat(3000))).toThrow(RangeError);
  });
  // Decoded by zxing-cpp when QR_VERIFY_PYTHON points at a Python with zxing-cpp and numpy (not needed for the normal run).
  it.skipIf(!PYTHON)('is read back by an independent decoder at many lengths', () => {
    for (const length of (process.env.QR_LENGTHS ?? '5,40,120,200,260,330,420,520,600').split(',').map(Number)) {
      const text = Array.from({ length }, (_v, i) => String.fromCharCode(48 + ((i * 7) % 43))).join('');
      const m = encodeQr(text);
      const scale = 8, quiet = 4, side = (m.length + quiet * 2) * scale;
      const pgm = Buffer.alloc(side * side, 255);
      m.forEach((row, y) => row.forEach((dark, x) => {
        if (dark) for (let dy = 0; dy < scale; dy += 1) for (let dx = 0; dx < scale; dx += 1) pgm[((y + quiet) * scale + dy) * side + (x + quiet) * scale + dx] = 0;
      }));
      writeFileSync('/tmp/qr-check.raw', pgm);
      const out = execFileSync(PYTHON!, ['-c', `import zxingcpp,numpy as np;a=np.fromfile('/tmp/qr-check.raw',dtype=np.uint8).reshape(${side},${side});r=zxingcpp.read_barcode(a);print(r.text if r else '')`]).toString().trim();
      expect(out, `length ${length}`).toBe(text);
    }
  });
});
