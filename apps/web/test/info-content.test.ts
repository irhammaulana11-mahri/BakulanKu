import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PICKUP_CODE_LENGTH, PICKUP_MAX_ATTEMPTS, PLAN_LABELS, SESSION_RULES, TRIAL_DAYS } from '@bakulanku/shared';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { appPage } from '@/content/app';
import { helpPage } from '@/content/help';
import { IN_DEVELOPMENT, PLAN_COMPARISON, PLAN_OFFERS } from '@/content/plans';
import { privacyPage } from '@/content/privacy';
import { termsPage } from '@/content/terms';
import { pendingFacts } from '@/lib/info';
import type { InfoPageContent } from '@/lib/info';

const pages: Record<string, InfoPageContent> = { privacy: privacyPage, terms: termsPage, help: helpPage, app: appPage };

/** Everything a reader sees on the page, as plain text. */
function text(page: InfoPageContent): string {
  const html = [page.intro, ...page.sections.flatMap((s) => [s.title, s.body])]
    .map((node) => renderToStaticMarkup(node))
    .join(' ');
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ');
}

describe.each(Object.entries(pages))('%s page', (_, page) => {
  it('has unique, link-friendly section anchors', () => {
    const ids = page.sections.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('is dated and titled', () => {
    expect(page.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(page.title.length).toBeGreaterThan(3);
    expect(page.description.length).toBeGreaterThan(20);
  });

  it('addresses the reader as "Anda", never "kamu"', () => {
    const body = text(page);
    expect(body).toMatch(/\bAnda\b/);
    expect(body).not.toMatch(/\b(kamu|kau|engkau|dirimu|tokomu|pesananmu|datamu|akunmu)\b/i);
  });

  it('only shows placeholders that come from the facts file', () => {
    const known = new Set(pendingFacts().map((f) => f.placeholder));
    const shown = text(page).match(/«\[[^\]]*\]»/g) ?? [];
    expect(shown.filter((p) => !known.has(p))).toEqual([]);
  });
});

describe('placeholders', () => {
  it('every undecided fact appears on at least one page, so the list for the product owner is complete', () => {
    const all = Object.values(pages).map(text).join(' ');
    expect(pendingFacts().filter((f) => !all.includes(f.placeholder)).map((f) => f.name)).toEqual([]);
  });
});

describe('privacy policy', () => {
  const body = text(privacyPage);

  it('names the outside services from the decisions and says where data lives', () => {
    expect(body).toContain('WAZAP');
    expect(body).toContain('wazap.bolinggo.org');
    expect(body).not.toContain('Xendit');
    expect(body).toContain('di Indonesia');
    expect(body).toContain('UU No. 27 Tahun 2022');
  });

  it('says where WAZAP runs, and that a store may send from its own WhatsApp session, with its key kept encrypted', () => {
    expect(body).toContain('di komputer server yang sama dengan BakulanKu, di Indonesia');
    expect(body).toContain('sesi WhatsApp tokonya sendiri');
    expect(body).toContain('disimpan terenkripsi');
    expect(pendingFacts().map((f) => f.name)).not.toContain('wazapServerLocation');
  });

  it('describes the device cookie: what it is for, how long it lasts, and that only a scrambled form and a label are kept', () => {
    expect(body).not.toContain('satu cookie sesi');
    expect(body).toMatch(/Cookie perangkat dipasang saat Anda masuk/);
    expect(body).toContain('1 tahun');
    expect(body).toMatch(/bentuk acak/);
    expect(body).toMatch(/tidak menyimpan alamat IP/);
    expect(body).toMatch(/perangkat baru/);
  });

  it('explains every data subject right the brief asks for', () => {
    for (const right of ['melihat', 'memperbaiki', 'menghapus', 'menarik persetujuan']) expect(body.toLowerCase()).toContain(right);
  });

  it('states, for every role, the session length and idle limit the API enforces', () => {
    const duration = (hours: number) => (hours % 24 === 0 ? `${hours / 24} hari` : `${hours} jam`);
    for (const { idleMinutes, maxHours } of Object.values(SESSION_RULES)) {
      expect(body).toContain(duration(maxHours));
      if (idleMinutes !== null) expect(body).toContain(`${idleMinutes} menit tidak ada aktivitas`);
    }
    // The old single "30 hari for everyone" claim is gone: only the buyer keeps 30 days.
    expect(body).not.toContain('Cookie ini berlaku 30 hari');
  });

  it('says how long a finished session row, with its device hash and label, is kept, as the nightly cleanup really does', () => {
    expect(body).toContain('Catatan sesi yang sudah berakhir');
    expect(body).toMatch(/30 hari setelah sesi berakhir atau Anda keluar/);
    expect(body).toMatch(/tanda perangkat/);
    const cleanup = readFileSync(path.resolve(import.meta.dirname, '../../../packages/db/migrations/0009_pembersihan_data.sql'), 'utf8');
    expect(cleanup).toMatch(/DELETE FROM sesi WHERE[^;]*interval '30 days'/);
  });

  it('states the order limit per phone number the API really uses', () => {
    const gate = readFileSync(path.resolve(import.meta.dirname, '../../api/src/order-gate.ts'), 'utf8');
    const perHour = /ORDERS_PER_PHONE_PER_HOUR = (\d+)/.exec(gate)![1];
    expect(text(termsPage)).toContain(`${perHour} pesanan per jam`);
  });
});

describe('terms of service', () => {
  const body = text(termsPage);

  it('keeps tobacco face-to-face only', () => {
    expect(body).toContain('tatap muka');
    expect(body).toMatch(/tidak boleh dijual per batang/i);
    expect(body).toContain('21 tahun');
  });

  it('describes the plans, trial and pickup code as the product works', () => {
    for (const offer of PLAN_OFFERS) expect(body).toContain(PLAN_LABELS[offer.plan]);
    expect(body).toContain('Gratis');
    expect(body).toContain('selamanya');
    expect(body).toContain(`${TRIAL_DAYS} hari`);
    expect(body).toContain(`${PICKUP_CODE_LENGTH} angka`);
    expect(body).toContain(`${PICKUP_MAX_ATTEMPTS} kali`);
  });

  it('says BakulanKu is a tool, not the seller, and never holds the money', () => {
    expect(body).toContain('bukan penjual');
    expect(body).toContain('tidak menampung uang');
  });
});

describe('help page', () => {
  it('answers how to order, confirm prices, pick up, register and get help', () => {
    const body = text(helpPage);
    for (const phrase of ['Bagaimana cara memesan?', 'konfirmasi harga', 'kode ambil', 'Bagaimana cara mendaftar', 'WhatsApp']) {
      expect(body).toContain(phrase);
    }
  });
});

/** Product Owner decision, 8 December 2026: what does not exist yet must not be presented as active. */
describe('feature claims', () => {
  /** The "Dalam Pengembangan" block lists unbuilt features on purpose; every other sentence is checked. */
  const outsideInDevelopment = (body: string) =>
    body.replace(/Dalam Pengembangan Belum tersedia, dan belum ada tanggal rilisnya\..*?(?=Bayar langganan)/s, ' ');
  /** FAQ questions only name a topic; the claim is in the answer. */
  const claims = (body: string) => outsideInDevelopment(body).split(/(?<=[.!?])\s+/).filter((sentence) => !sentence.endsWith('?'));

  const forbiddenWhenActive = [/qris tercatat/i];

  it('lists only working features in the active plan lists', () => {
    for (const offer of PLAN_OFFERS) {
      for (const point of offer.points) {
        for (const pattern of forbiddenWhenActive) expect(point, `${offer.plan}: ${point}`).not.toMatch(pattern);
      }
    }
  });

  it('lists any unavailable feature in "Dalam Pengembangan" without dates (the list may be empty)', () => {
    const items = IN_DEVELOPMENT.join(' | ');
    expect(items).not.toMatch(/karyawan/i);
    expect(items).not.toMatch(/\b(20\d\d|januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember|segera|bulan depan)\b/i);
  });

  it('does not describe unbuilt features as working in the terms, privacy policy or help', () => {
    // These words may appear only in a sentence that says the feature is not available yet.
    const notYet = /belum (tersedia|dibuka)|dalam pengembangan|bila fitur|direncanakan|masih gratis|bila harga sudah ditetapkan/i;
    for (const page of [termsPage, privacyPage, helpPage]) {
      const sentences = claims(text(page));
      for (const sentence of sentences) {
        if (/tagihan|hari ke-10/i.test(sentence)) {
          expect(sentence, sentence).toMatch(notYet);
        }
      }
    }
  });

  it('describes paying up front as paying the merchant directly, with no payment provider and no admin fee', () => {
    for (const page of [termsPage, privacyPage, helpPage]) {
      const body = text(page);
      expect(body).not.toMatch(/xendit/i);
    }
    const terms = text(termsPage);
    expect(terms).toMatch(/bayar di muka/i);
    expect(terms).toContain('tidak menampung uang');
    expect(terms).toContain('tidak memungut biaya admin');
  });

  it('addresses readers as "Anda", never "kamu"', () => {
    for (const page of [termsPage, privacyPage, helpPage]) expect(text(page)).not.toMatch(/\bkamu\b/i);
  });
});

describe('plan comparison', () => {
  const cell = (label: RegExp, plan: 'pemula' | 'pedagang' | 'juragan') => PLAN_COMPARISON.flatMap((g) => g.rows).find((r) => label.test(r.label))!.cells[plan];

  it('takes its numbers from the plan limits the API enforces', () => {
    expect([cell(/Transaksi per bulan/, 'pemula'), cell(/Transaksi per bulan/, 'pedagang')]).toEqual(['100', 'Tanpa batas']);
    expect([cell(/Produk aktif/, 'pemula'), cell(/Produk aktif/, 'juragan')]).toEqual(['100', 'Tanpa batas']);
    expect([cell(/Jumlah lapak/, 'pemula'), cell(/Jumlah lapak/, 'juragan')]).toEqual(['1 lapak', 'Sampai 3 lapak']);
    expect([cell(/Akun karyawan/, 'pemula'), cell(/Akun karyawan/, 'pedagang'), cell(/Akun karyawan/, 'juragan')]).toEqual(['1 akun', '1 akun', '5 akun per lapak']);
  });

  it('gives every plan the Pedagang features, Excel and priority help on Juragan only, and the merchant QRIS on every plan', () => {
    for (const label of [/Multi-satuan/, /Kulakan/, /untung rugi/, /Stok opname/, /Bon pelanggan/]) {
      expect([cell(label, 'pemula'), cell(label, 'pedagang'), cell(label, 'juragan')]).toEqual([true, true, true]);
    }
    for (const label of [/Excel/, /Bantuan prioritas/]) {
      expect([cell(label, 'pemula'), cell(label, 'pedagang'), cell(label, 'juragan')]).toEqual([false, false, true]);
    }
    expect([cell(/QRIS milik Anda/, 'pemula'), cell(/QRIS milik Anda/, 'juragan')]).toEqual([true, true]);
  });

  it('claims nothing that is still in development', () => {
    const text = PLAN_COMPARISON.flatMap((g) => g.rows).map((r) => `${r.label} ${r.hint ?? ''}`).join(' ');
    expect(text).not.toMatch(/konfirmasi otomatis|offline/i);
    expect(text).not.toMatch(/\bkamu\b/i);
  });
});
