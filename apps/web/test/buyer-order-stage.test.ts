import { describe, expect, it } from 'vitest';
import { buyerOrderStage } from '@/lib/buyer/order-status';

describe('buyerOrderStage', () => {
  it('keeps waiting-payment and waiting-prep orders on stage 0 (Pesanan Masuk)', () => {
    expect(buyerOrderStage('baru')).toEqual({ index: 0, currentLabel: 'Menunggu pedagang' });
    expect(buyerOrderStage('konfirmasi_harga')).toEqual({ index: 0, currentLabel: 'Menunggu konfirmasi' });
    expect(buyerOrderStage('menunggu_bayar')).toEqual({ index: 0, currentLabel: 'Menunggu pembayaran' });
    expect(buyerOrderStage('bayar_saat_ambil')).toEqual({ index: 0, currentLabel: 'Menunggu disiapkan' });
  });

  it('advances only when preparation, pickup, or completion actually occurs', () => {
    expect(buyerOrderStage('disiapkan')).toEqual({ index: 1, currentLabel: 'Tahap saat ini' });
    expect(buyerOrderStage('siap_diambil')).toEqual({ index: 2, currentLabel: 'Tahap saat ini' });
    expect(buyerOrderStage('selesai')).toEqual({ index: 3, currentLabel: 'Selesai' });
    expect(buyerOrderStage('dibatalkan')).toBeNull();
  });
});
