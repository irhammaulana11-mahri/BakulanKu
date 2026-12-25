import { describe, expect, it } from 'vitest';
import { buildLaundryTagLines } from '@/lib/merchant/printer';
import { order, orderLine } from './support/orders';

describe('laundry basket tag formatter', () => {
  it('formats 58mm (32-column) tag with order code, buyer, piece count, items, ready time, and note', () => {
    const sample = order({
      code: 'BK-9LAUND',
      buyerName: 'Ibu Rina',
      itemPieceCount: 14,
      pickupAt: '2026-12-28T10:00:00.000Z',
      note: 'Pisahkan baju putih',
      items: [
        orderLine({ productName: 'Cuci Setrika Reguler', unit: 'kg', finalQuantity: '3.25', status: 'tersedia' }),
        orderLine({ productName: 'Bed Cover Besar', unit: 'pcs', finalQuantity: '1', status: 'tersedia' }),
      ],
    });

    const lines = buildLaundryTagLines(sample, 'Laundry Berkah Jaya', 32);
    const joined = lines.join('\n');

    expect(joined).toContain('LAUNDRY BERKAH JAYA');
    expect(joined).toContain('TAG KERANJANG');
    expect(joined).toContain('Kode: BK-9LAUND');
    expect(joined).toContain('Pelanggan: Ibu Rina');
    expect(joined).toContain('Jumlah: 14 potong');
    expect(joined).toContain('Cuci Setrika Reguler');
    expect(joined).toContain('Bed Cover Besar');
    expect(joined).toContain('Selesai:');
    expect(joined).toContain('Catatan: Pisahkan baju putih');
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(32);
    }
  });

  it('omits piece count and note when not provided and fits 80mm (42-column) width', () => {
    const sample = order({
      code: 'BK-EXPRESS',
      buyerName: 'Pak Budi',
      itemPieceCount: null,
      pickupAt: null,
      note: null,
      items: [
        orderLine({ productName: 'Cuci Lipat Express 6 Jam', unit: 'kg', requestedQuantity: '2', finalQuantity: null, status: 'tersedia' }),
      ],
    });

    const lines = buildLaundryTagLines(sample, 'Laundry Kilat', 42);
    const joined = lines.join('\n');

    expect(joined).toContain('Kode: BK-EXPRESS');
    expect(joined).not.toContain('potong');
    expect(joined).not.toContain('Selesai:');
    expect(joined).not.toContain('Catatan:');
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(42);
    }
  });
});
