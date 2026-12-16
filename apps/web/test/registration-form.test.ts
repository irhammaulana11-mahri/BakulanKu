import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api';
import { EMPTY_FORM, OTHER_MARKET, checkRegistration, storeNameErrorMessage } from '@/lib/registration-form';

const filled = {
  name: ' Sri Wahyuni ', phone: '0812 3456 7890', storeName: 'Sayur Bu Sri',
  marketId: '00000000-0000-4000-8000-000000000001', customMarketName: '', customMarketCity: '',
  stall: ' B-12 ', goodsCategory: 'sayur_buah', referralCode: '', location: null,
};

describe('checkRegistration', () => {
  it('builds the request, normalised, without an empty referral code or location', () => {
    expect(checkRegistration(filled)).toEqual({
      body: {
        name: 'Sri Wahyuni', phone: '+6281234567890', storeName: 'Sayur Bu Sri',
        marketId: filled.marketId, stall: 'B-12', goodsCategory: 'sayur_buah',
      },
    });
  });

  it('keeps a referral code and location that were filled in', () => {
    const result = checkRegistration({
      ...filled,
      referralCode: ' PASAR01 ',
      location: { latitude: -7.5666, longitude: 110.8166 },
    });
    expect(result.body?.referralCode).toBe('PASAR01');
    expect(result.body?.location).toEqual({ latitude: -7.5666, longitude: 110.8166 });
  });

  it('says in Indonesian what is missing, per field', () => {
    expect(checkRegistration(EMPTY_FORM).errors).toEqual({
      name: 'Isi nama Anda, minimal 2 huruf.',
      phone: 'Isi nomor WhatsApp yang benar, contoh 0812 3456 7890.',
      storeName: 'Isi nama toko, minimal 2 huruf.',
      marketId: 'Pilih lokasi tempat Anda berjualan.',
      stall: 'Isi patokan atau nomor lapak Anda, maksimal 40 huruf.',
      goodsCategory: 'Pilih jenis dagangan.',
    });
    expect(checkRegistration({ ...filled, referralCode: 'x'.repeat(21) }).errors).toEqual({
      referralCode: 'Kode referral paling panjang 20 huruf.',
    });
    expect(checkRegistration({ ...filled, stall: 'x'.repeat(41) }).errors).toEqual({
      stall: 'Isi patokan atau nomor lapak Anda, maksimal 40 huruf.',
    });
  });

  it('supports manual market name and city when the market is not listed', () => {
    expect(checkRegistration({ ...filled, marketId: OTHER_MARKET }).errors).toEqual({
      customMarketName: 'Isi nama lokasi, minimal 2 huruf.',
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
        stall: 'B-12',
        goodsCategory: 'sayur_buah',
      },
    });
  });
});

describe('storeNameErrorMessage', () => {
  it('returns the API message only for nama_toko_dipakai', () => {
    expect(storeNameErrorMessage(new ApiError(409, 'nama_toko_dipakai', 'Nama toko sudah dipakai.'))).toBe('Nama toko sudah dipakai.');
    expect(storeNameErrorMessage(new ApiError(409, 'slug_dipakai', 'Link sudah dipakai.'))).toBeUndefined();
    expect(storeNameErrorMessage(new Error('Nama toko sudah dipakai.'))).toBeUndefined();
  });
});
