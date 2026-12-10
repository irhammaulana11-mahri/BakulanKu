import { describe, expect, it } from 'vitest';
import { checkStaticQris, crc16 } from '../src';

const tlv = (tag: string, value: string) => `${tag}${String(value.length).padStart(2, '0')}${value}`;
function build(opts: { initiation?: string; amount?: string; name?: string; country?: string } = {}) {
  const body = tlv('00', '01') + tlv('01', opts.initiation ?? '11')
    + tlv('26', tlv('00', 'ID.CO.QRIS.WWW') + tlv('01', 'ID1234567890') + tlv('02', '93600000000000000000'))
    + tlv('52', '5411') + tlv('53', '360') + (opts.amount ? tlv('54', opts.amount) : '')
    + tlv('58', opts.country ?? 'ID') + tlv('59', opts.name ?? 'WARUNG BU SRI') + tlv('60', 'BANDUNG') + '6304';
  return body + crc16(body);
}

describe('checkStaticQris', () => {
  it('accepts a static QRIS and reads the merchant name', () => {
    expect(checkStaticQris(build())).toEqual({ ok: true, merchantName: 'WARUNG BU SRI' });
    expect(checkStaticQris(`  ${build()}\n`).ok).toBe(true);
  });
  it('refuses a broken checksum, a dynamic QRIS, one with an amount, a foreign one and plain text', () => {
    const good = build();
    expect(checkStaticQris(`${good.slice(0, -1)}${good.endsWith('0') ? '1' : '0'}`)).toEqual({ ok: false, reason: 'checksum' });
    expect(checkStaticQris(build({ initiation: '12' }))).toEqual({ ok: false, reason: 'dinamis' });
    expect(checkStaticQris(build({ amount: '15000' }))).toEqual({ ok: false, reason: 'dinamis' });
    expect(checkStaticQris(build({ country: 'SG' }))).toEqual({ ok: false, reason: 'bukan_qris' });
    expect(checkStaticQris('https://contoh.id/bayar')).toEqual({ ok: false, reason: 'bentuk' });
    expect(checkStaticQris('')).toEqual({ ok: false, reason: 'bentuk' });
  });
  it('refuses a payload that only mentions QRIS outside a merchant account template, or has no rupiah currency', () => {
    const body = tlv('00', '01') + tlv('01', '11') + tlv('53', '360') + tlv('58', 'ID') + tlv('59', 'QRIS CO.ID WARUNG') + tlv('60', 'BANDUNG') + '6304';
    expect(checkStaticQris(body + crc16(body))).toEqual({ ok: false, reason: 'bukan_qris' });
    const noCurrency = tlv('00', '01') + tlv('01', '11') + tlv('26', tlv('00', 'ID.CO.QRIS.WWW') + tlv('01', 'ID1234567890')) + tlv('58', 'ID') + tlv('59', 'WARUNG') + '6304';
    expect(checkStaticQris(noCurrency + crc16(noCurrency))).toEqual({ ok: false, reason: 'bukan_qris' });
  });
  it('refuses a payload that is too long', () => {
    expect(checkStaticQris(`${build()}${'0'.repeat(700)}`)).toEqual({ ok: false, reason: 'bentuk' });
  });
});
