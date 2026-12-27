import { describe, expect, it } from 'vitest';
import { splitFoundOrders } from '../src/lib/buyer/found-orders';

const order = (code: string, status: 'baru' | 'siap_diambil' | 'selesai' | 'dibatalkan') => ({ code, status });

describe('splitFoundOrders', () => {
  it('puts running orders first and the finished or cancelled ones in the history, each in the order given', () => {
    const { running, history } = splitFoundOrders([
      order('A', 'baru'), order('B', 'selesai'), order('C', 'siap_diambil'), order('D', 'dibatalkan'),
    ]);
    expect(running.map((o) => o.code)).toEqual(['A', 'C']);
    expect(history.map((o) => o.code)).toEqual(['B', 'D']);
  });

  it('gives two empty lists for no orders', () => {
    expect(splitFoundOrders([])).toEqual({ running: [], history: [] });
  });
});
