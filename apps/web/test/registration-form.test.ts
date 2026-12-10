import { describe, expect, it } from 'vitest';
import { EMPTY_FORM, OTHER_MARKET, checkRegistration } from '@/lib/registration-form';

const filled = {
  name: ' Sri Wahyuni ', phone: '0812 3456 7890', storeName: 'Sayur Bu Sri',
  marketId: '00000000-0000-4000-8000-000000000001', customMarketName: '', customMarketCity: '',
  goodsCategory: 'sayur_buah', referralCode: '',
};

describe('checkRegistration', () => {
  it('builds the request, normalised, without an empty referral code', () => {
    expect(checkRegistration(filled)).toEqual({
      body: {
        name: 'Sri Wahyuni', phone: '+6281234567890', storeName: 'Sayur Bu Sri',
        marketId: filled.marketId, goodsCategory: 'sayur_buah',
      },
    });
  });

  it('keeps a referral code that was filled in', () => {
    expect(checkRegistration({ ...filled, referralCode: ' PASAR01 ' }).body?.referralCode).toBe('PASAR01');
  });

  it('says in Indonesian what is missing, per field', () => {
    expect(checkRegistration(EMPTY_FORM).errors).toEqual({
      name: 'Isi nama Anda, minimal 2 huruf.',
      phone: 'Isi nomor WhatsApp yang benar, contoh 0812 3456 7890.',
      storeName: 'Isi nama toko, minimal 2 huruf.',
      marketId: 'Pilih pasar tempat Anda berjualan.',
      goodsCategory: 'Pilih jenis dagangan.',
    });
    expect(checkRegistration({ ...filled, referralCode: 'x'.repeat(21) }).errors).toEqual({
      referralCode: 'Kode referral paling panjang 20 huruf.',
    });
  });

  it('supports manual market name and city when the market is not listed', () => {
    expect(checkRegistration({ ...filled, marketId: OTHER_MARKET }).errors).toEqual({
      customMarketName: 'Isi nama pasar, minimal 2 huruf.',
      customMarketCity: 'Isi nama kota atau kabupaten, minimal 2 huruf.',
    });
    expect(checkRegistration({
      ...filled,
      marketId: OTHER_MARKET,
      customMarketName: ' Pasar Wage ',
      customMarketCity: ' Banyumas ',
    })).toEqual({
      body: {
        name: 'Sri Wahyuni',
        phone: '+6281234567890',
        storeName: 'Sayur Bu Sri',
        customMarketName: 'Pasar Wage',
        customMarketCity: 'Banyumas',
        goodsCategory: 'sayur_buah',
      },
    });
  });
});
