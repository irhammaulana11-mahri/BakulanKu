import { describe, expect, it } from 'vitest';
import { distanceKm } from '../src/geo';

describe('distanceKm', () => {
  it('is zero at the same point', () => {
    expect(distanceKm({ latitude: -7.25, longitude: 112.75 }, { latitude: -7.25, longitude: 112.75 })).toBe(0);
  });
  it('is about 111 km for one degree of longitude at the equator', () => {
    const d = distanceKm({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 });
    expect(d).toBeGreaterThan(110);
    expect(d).toBeLessThan(112);
  });
  it('does not care about the order of the two points', () => {
    const a = { latitude: -7.2575, longitude: 112.7521 };
    const b = { latitude: -7.3, longitude: 112.8 };
    expect(distanceKm(a, b)).toBeCloseTo(distanceKm(b, a), 10);
  });
});
