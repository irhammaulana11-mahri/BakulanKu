import { describe, expect, it } from 'vitest';
import { REQUEST_STATUS_LABELS, ProofError, adminProofUrl, isOpen, proofBody, proofUrl, yearlySaving } from '../src/lib/billing/plan-request';

describe('plan request words and addresses', () => {
  it('has a label for every state, and only the first two are open', () => {
    expect(Object.keys(REQUEST_STATUS_LABELS)).toHaveLength(5);
    expect(['menunggu_bukti', 'menunggu_review'].every((s) => isOpen(s as 'menunggu_bukti'))).toBe(true);
    expect(['disetujui', 'ditolak', 'dibatalkan'].some((s) => isOpen(s as 'disetujui'))).toBe(false);
  });
  it('builds the private addresses of a proof', () => {
    expect(proofUrl('s1', 'r1', 'p1')).toBe('/api/v1/merchant/stores/s1/billing/requests/r1/proof/p1');
    expect(adminProofUrl('r1', 'p1')).toBe('/api/v1/admin/plan-requests/r1/proof/p1');
  });
});

describe('making a proof ready', () => {
  it('sends a small photo and a PDF as they are, in base64', async () => {
    const pdf = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], 'bukti.pdf', { type: 'application/pdf' });
    expect(await proofBody(pdf)).toEqual({ contentType: 'application/pdf', data: btoa('%PDF-') });
    const png = new File([new Uint8Array([1, 2, 3])], 'a.png', { type: 'image/png' });
    expect((await proofBody(png)).contentType).toBe('image/png');
  });
  it('refuses what is not a photo or a PDF, and a PDF over 5 MB, with words', async () => {
    await expect(proofBody(new File(['x'], 'a.txt', { type: 'text/plain' }))).rejects.toBeInstanceOf(ProofError);
    await expect(proofBody(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'a.pdf', { type: 'application/pdf' }))).rejects.toThrow(/Maksimal 5 MB/);
  });
});

describe('what a yearly price saves against paying monthly', () => {
  const price = (plan: 'pedagang' | 'juragan', cycle: 'bulanan' | 'tahunan', amount: number) => ({ plan, cycle, amount });
  it('is twelve monthly payments minus the yearly price, and names whole months when it is exact', () => {
    const prices = [price('pedagang', 'bulanan', 50000), price('pedagang', 'tahunan', 500000)];
    expect(yearlySaving(prices, 'pedagang')).toEqual({ amount: 100000, freeMonths: 2 });
  });
  it('gives no month count when the saving is not a whole number of months', () => {
    const prices = [price('pedagang', 'bulanan', 29000), price('pedagang', 'tahunan', 290000)];
    expect(yearlySaving(prices, 'pedagang')).toEqual({ amount: 58000, freeMonths: 2 });
    expect(yearlySaving([price('pedagang', 'bulanan', 29000), price('pedagang', 'tahunan', 300000)], 'pedagang')).toEqual({ amount: 48000, freeMonths: null });
  });
  it('says nothing when there is no saving or one of the two prices is missing', () => {
    expect(yearlySaving([price('pedagang', 'bulanan', 50000), price('pedagang', 'tahunan', 600000)], 'pedagang')).toBeNull();
    expect(yearlySaving([price('pedagang', 'bulanan', 50000), price('pedagang', 'tahunan', 700000)], 'pedagang')).toBeNull();
    expect(yearlySaving([price('pedagang', 'tahunan', 500000)], 'pedagang')).toBeNull();
    expect(yearlySaving([price('pedagang', 'bulanan', 50000), price('juragan', 'tahunan', 400000)], 'pedagang')).toBeNull();
  });
});
