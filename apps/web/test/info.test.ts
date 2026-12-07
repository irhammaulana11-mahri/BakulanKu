import { describe, expect, it } from 'vitest';
import { FACTS, type Fact } from '@/content/facts';
import { factText, formatUpdatedDate, infoMetadata, pendingFacts, placeholderText, whatsAppUrl } from '@/lib/info';

describe('placeholderText', () => {
  it('marks an undecided fact so nobody mistakes it for the real text', () => {
    expect(placeholderText({ label: 'alamat kantor', value: null })).toBe('«[belum ditentukan: alamat kantor]»');
  });
  it('says what kind of decision is missing', () => {
    expect(placeholderText({ label: 'lokasi server', value: null, kind: 'confirm' })).toBe('«[belum dipastikan: lokasi server]»');
    expect(placeholderText({ label: 'batas ganti rugi', value: null, kind: 'review' }))
      .toBe('«[perlu ditinjau ahli hukum: batas ganti rugi]»');
  });
});

describe('factText', () => {
  const pending: Fact = { label: 'email kontak', value: null };
  it('shows the placeholder until the product owner fills the fact in', () => {
    expect(factText(pending)).toBe('«[belum ditentukan: email kontak]»');
  });
  it('shows the decided value as plain text', () => {
    expect(factText({ ...pending, value: 'halo@contoh.id' })).toBe('halo@contoh.id');
  });
  it('lets a resolved note disappear', () => {
    expect(factText({ label: 'skema', value: '', kind: 'confirm' })).toBe('');
  });
});

describe('pendingFacts', () => {
  it('lists exactly the facts without a value', () => {
    const names = pendingFacts().map(({ name }) => name);
    const expected = Object.entries(FACTS).filter(([, fact]) => fact.value === null).map(([name]) => name);
    expect(names).toEqual(expected);
    for (const item of pendingFacts()) expect(item.placeholder).toBe(placeholderText(FACTS[item.name]));
  });
});

describe('whatsAppUrl', () => {
  it('has no link while the number is not decided', () => {
    expect(whatsAppUrl(null)).toBeNull();
    expect(whatsAppUrl('')).toBeNull();
  });
  it('turns a local number into a wa.me link', () => {
    expect(whatsAppUrl('0812-3456-7890')).toBe('https://wa.me/6281234567890');
    expect(whatsAppUrl('+62 812 3456 7890')).toBe('https://wa.me/6281234567890');
  });
  it('can start the chat with a message', () => {
    expect(whatsAppUrl('081234567890', 'Halo, saya')).toBe('https://wa.me/6281234567890?text=Halo%2C%20saya');
  });
  it('refuses something that is not an Indonesian mobile number', () => {
    expect(whatsAppUrl('021 555 1234')).toBeNull();
    expect(whatsAppUrl('halo')).toBeNull();
  });
});

describe('formatUpdatedDate', () => {
  it('writes the date the Indonesian way', () => {
    expect(formatUpdatedDate('2026-12-07')).toBe('7 Desember 2026');
    expect(formatUpdatedDate('2027-01-31')).toBe('31 Januari 2027');
  });
  it('refuses a date that does not exist or is not YYYY-MM-DD', () => {
    expect(() => formatUpdatedDate('2026-02-30')).toThrow(RangeError);
    expect(() => formatUpdatedDate('7 Desember 2026')).toThrow(RangeError);
  });
});

describe('infoMetadata', () => {
  const page = { title: 'Bantuan', description: 'Jawaban singkat.' };
  it('keeps a draft out of search engines', () => {
    expect(infoMetadata(page, true)).toEqual({ ...page, robots: { index: false, follow: true } });
  });
  it('lets an approved page be indexed', () => {
    expect(infoMetadata(page, false)).toEqual(page);
  });
});
