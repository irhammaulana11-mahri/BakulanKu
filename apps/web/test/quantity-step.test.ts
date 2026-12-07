import { describe, expect, it } from 'vitest';
import { canStep, stepQuantity, toQuantity } from '@/lib/quantity-step';

const kg = { step: '0.25', min: '0', max: '10' };

describe('toQuantity', () => {
  it('turns thousandths back into the shortest decimal string', () => {
    expect(toQuantity(250n)).toBe('0.25');
    expect(toQuantity(1000n)).toBe('1');
    expect(toQuantity(1500n)).toBe('1.5');
    expect(toQuantity(25n)).toBe('0.025');
    expect(toQuantity(0n)).toBe('0');
  });
  it('refuses negative or too large values', () => {
    expect(() => toQuantity(-1n)).toThrow(RangeError);
    expect(() => toQuantity(10_000_000_000n)).toThrow(RangeError);
  });
});

describe('stepQuantity', () => {
  it('adds and subtracts the step without float error', () => {
    expect(stepQuantity('0.25', 'up', kg)).toBe('0.5');
    expect(stepQuantity('0.5', 'down', kg)).toBe('0.25');
    expect(stepQuantity('0.1', 'up', { step: '0.1', min: '0', max: '1' })).toBe('0.2');
    expect(stepQuantity('0.2', 'up', { step: '0.1', min: '0', max: '1' })).toBe('0.3'); // 0.30000000000000004 in floats
  });
  it('snaps an off-grid value to the next step in that direction', () => {
    expect(stepQuantity('0.3', 'up', kg)).toBe('0.5');
    expect(stepQuantity('0.3', 'down', kg)).toBe('0.25');
  });
  it('stays within min and max', () => {
    expect(stepQuantity('0', 'down', kg)).toBe('0');
    expect(stepQuantity('10', 'up', kg)).toBe('10');
    expect(stepQuantity('9.9', 'up', kg)).toBe('10');
    expect(stepQuantity('1', 'down', { step: '1', min: '1', max: '99' })).toBe('1');
  });
  it('counts whole units', () => {
    expect(stepQuantity('2', 'up', { step: '1', min: '1', max: '99' })).toBe('3');
  });
  it('rejects a step of zero and invalid strings', () => {
    expect(() => stepQuantity('1', 'up', { step: '0', min: '0', max: '1' })).toThrow();
    expect(() => stepQuantity('1,5', 'up', kg)).toThrow();
  });
});

describe('canStep', () => {
  it('is false at the bounds', () => {
    expect(canStep('0', 'down', kg)).toBe(false);
    expect(canStep('0', 'up', kg)).toBe(true);
    expect(canStep('10', 'up', kg)).toBe(false);
    expect(canStep('10', 'down', kg)).toBe(true);
  });
});
