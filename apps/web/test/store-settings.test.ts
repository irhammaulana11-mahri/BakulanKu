import { describe, expect, it } from 'vitest';
import { settingsBody, settingsForm } from '@/lib/store/settings';
import { shareHref, storeUrl } from '@/lib/store/share';

const SETTINGS = { acceptsOnlineOrders: true, autoAccept: false, searchable: true, lowStockDigest: false, openingHours: null };

describe('settings form', () => {
  it('offers Monday to Saturday mornings when no hours are set, switched off', () => {
    expect(settingsForm(SETTINGS)).toEqual({
      acceptsOnlineOrders: true, autoAccept: false, searchable: true, lowStockDigest: false, showHours: false, open: '06:00', close: '13:00', days: [1, 2, 3, 4, 5, 6],
    });
  });

  it('sends no hours while they are switched off', () => {
    expect(settingsBody(settingsForm(SETTINGS))).toEqual({ body: SETTINGS });
  });

  it('sends the low-stock note switch with the rest', () => {
    expect(settingsBody({ ...settingsForm(SETTINGS), lowStockDigest: true })).toEqual({ body: { ...SETTINGS, lowStockDigest: true } });
  });

  it('sends the hours with the days in week order', () => {
    const form = { ...settingsForm(SETTINGS), showHours: true, days: [7, 1] };
    expect(settingsBody(form)).toEqual({ body: { ...SETTINGS, openingHours: { open: '06:00', close: '13:00', days: [1, 7] } } });
  });

  it('says what is wrong instead of sending hours the server would refuse', () => {
    const form = { ...settingsForm(SETTINGS), showHours: true };
    expect(settingsBody({ ...form, days: [] })).toEqual({ error: 'Pilih minimal satu hari' });
    expect(settingsBody({ ...form, open: '14:00' })).toEqual({ error: 'Jam tutup harus setelah jam buka' });
    expect(settingsBody({ ...form, close: '' })).toEqual({ error: 'Isi jam buka dan jam tutup' });
  });
});

describe('sharing the stall', () => {
  it('builds the public link and a WhatsApp message that carries it', () => {
    const url = storeUrl('https://bakulanku.test', 'sayur-bu-sri');
    expect(url).toBe('https://bakulanku.test/sayur-bu-sri');
    const href = new URL(shareHref('Lapak Bu Sri', url));
    expect(href.origin + href.pathname).toBe('https://wa.me/');
    expect(href.searchParams.get('text')).toContain('Lapak Bu Sri');
    expect(href.searchParams.get('text')).toContain(url);
  });
});
