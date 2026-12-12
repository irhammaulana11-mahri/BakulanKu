import { describe, expect, it } from 'vitest';
import { normalizeOrderCode, trackBody, trackedHref, trackErrors } from '../src/lib/buyer/track-order';

describe('track order', () => {
  it('reads the code the way people write it', () => {
    for (const typed of ['BK-7K3M9Q', 'bk-7k3m9q', ' bk 7k3m9q ', 'BK7K3M9Q', '7k3m9q', 'bk–7k3m9q']) expect(normalizeOrderCode(typed), typed).toBe('BK-7K3M9Q');
  });

  it('asks for a code of the right shape and a phone number, and names what is wrong', () => {
    expect(trackErrors({ code: 'BK-7K3M9Q', phone: '0812 3456 7890' })).toEqual({});
    expect(trackErrors({ code: '', phone: '' })).toEqual({ code: expect.stringContaining('6 huruf dan angka'), phone: expect.stringContaining('nomor WhatsApp') });
    // 0, 1, I, L and O never appear in a code, so a code with one is a typo.
    for (const typo of ['BK-0K3M9Q', 'BK-1K3M9Q', 'BK-IK3M9Q', 'BK-LK3M9Q', 'BK-OK3M9Q', 'BK-7K3M9']) expect(trackErrors({ code: typo, phone: '081234567890' }).code, typo).toBeDefined();
  });

  it('sends the clean code and the number as typed (the server normalises it)', () => {
    expect(trackBody({ code: ' bk 7k3m9q', phone: '0812 3456 7890' })).toEqual({ code: 'BK-7K3M9Q', phone: '0812 3456 7890' });
  });

  it('goes to the order link, with the token only in the fragment', () => {
    expect(trackedHref({ orderId: 'o1', trackingToken: 'a/b+c' })).toBe('/pesanan/o1#t=a%2Fb%2Bc');
  });
});
