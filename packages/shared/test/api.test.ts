/** The request and response shapes carry rules of their own: what a client may send, what it may see. */
import { describe, expect, it } from 'vitest';
import * as api from '../src/api';
import { BANK_NAMES, BILLING_CYCLES, REAUTH_WINDOW_MINUTES, SUPPORT_ACCESS_MAX_HOURS } from '../src/constants';

const id = () => crypto.randomUUID();
const accepts = (schema: { safeParse(value: unknown): { success: boolean } }, value: unknown) =>
  schema.safeParse(value).success;

const product = { name: 'Mi goreng', kind: 'kemasan', unit: 'pcs', price: 3500 };
const box = { name: 'dus', content: '40', price: 120000 };

describe('buyer order', () => {
  const order = (item: object) => ({ buyerName: 'Bu Sri', buyerPhone: '081234562210', items: [item] });
  const line = { productId: id(), unitId: id(), quantity: '2' };

  it('names the unit, and substitutes are off unless asked for', () => {
    expect(api.createOrderBody.parse(order(line)).items[0]!.allowSubstitute).toBe(false);
    expect(accepts(api.createOrderBody, order({ productId: id(), quantity: '1' }))).toBe(false);
  });

  it.each(['price', 'unitPrice', 'unitContent'])('does not take %s from the client', (field) => {
    expect(accepts(api.createOrderBody, order({ ...line, [field]: 1 }))).toBe(false);
  });
});

describe('substitutes', () => {
  it('the merchant picks a product and unit, never a price', () => {
    const swap = { itemId: id(), status: 'diganti', productId: id(), unitId: id(), finalQuantity: '1' };
    expect(accepts(api.confirmPriceBody, { items: [swap] })).toBe(true);
    expect(accepts(api.confirmPriceBody, { items: [{ ...swap, price: 1 }] })).toBe(false);
    expect(accepts(api.confirmPriceBody, { items: [{ ...swap, unitId: undefined }] })).toBe(false);
  });

  it('lists each line once', () => {
    const itemId = id();
    expect(accepts(api.confirmPriceBody, { items: [{ itemId, status: 'habis' }, { itemId, status: 'habis' }] })).toBe(false);
    expect(accepts(api.substitutionBody, { answers: [{ itemId, approve: true }] })).toBe(true);
    expect(accepts(api.substitutionBody, { answers: [{ itemId, approve: true }, { itemId, approve: false }] })).toBe(false);
    expect(accepts(api.substitutionBody, { answers: [] })).toBe(false);
  });
});

describe('product form', () => {
  it('takes a packaged product with a bigger unit and wholesale price', () => {
    expect(accepts(api.productBody, {
      ...product, wholesale: { price: 3200, minQuantity: '10' }, units: [box], initialStock: '80', minStock: '10',
    })).toBe(true);
  });

  it('tidies unit names', () => {
    const parsed = api.productBody.parse({ ...product, unit: ' PCS ', units: [{ ...box, name: 'Dus' }] });
    expect([parsed.unit, parsed.units![0]!.name]).toEqual(['pcs', 'dus']);
  });

  it.each([
    ['two units with one name', { units: [box, { ...box, name: 'DUS' }] }],
    ['a unit named like the base unit', { units: [{ ...box, name: 'pcs' }] }],
    ['an empty unit size', { units: [{ ...box, content: '0' }] }],
    ['packaged goods without stock tracking', { tracksStock: false }],
    ['a tobacco flag chosen by hand', { isTobacco: true }],
  ])('refuses %s', (_label, change) => {
    expect(accepts(api.productBody, { ...product, ...change })).toBe(false);
  });

  it('needs a price when the kind changes, because it moves where the price lives', () => {
    expect(accepts(api.productPatchBody, { kind: 'kemasan' })).toBe(false);
    expect(accepts(api.productPatchBody, { kind: 'kemasan', price: 3500 })).toBe(true);
    expect(accepts(api.productPatchBody, { inStock: false })).toBe(true);
  });

  it('does not rename the base unit, which stock is counted in', () => {
    expect(accepts(api.productPatchBody, { unit: 'dus' })).toBe(false);
  });
});

describe('stock change', () => {
  const base = { productId: id(), reason: 'Hitung rak' };

  it.each([
    [{ kind: 'masuk', quantity: '40' }], [{ kind: 'rusak', quantity: '2' }], [{ kind: 'penyesuaian', countedQuantity: '0' }],
  ])('accepts %o', (change) => {
    expect(accepts(api.stockAdjustmentBody, { ...base, ...change })).toBe(true);
  });

  it.each([
    [{ kind: 'masuk', quantity: '0' }], [{ kind: 'rusak', quantity: '-2' }], [{ kind: 'keluar', quantity: '1' }],
    [{ kind: 'penyesuaian', quantity: '1' }],
  ])('refuses %o: sales alone take stock out', (change) => {
    expect(accepts(api.stockAdjustmentBody, { ...base, ...change })).toBe(false);
  });

  it('needs a reason', () => {
    expect(accepts(api.stockAdjustmentBody, { productId: id(), kind: 'masuk', quantity: '1' })).toBe(false);
  });
});

describe('what the public may see', () => {
  it('strips stock figures and cost from catalog and order responses', () => {
    const unit = { id: id(), name: 'pcs', content: '1', isBase: true, price: 3500, wholesale: null, available: true };
    const catalog = api.publicProductList.parse({
      categories: [], nextCursor: null,
      items: [{ id: id(), name: 'Mi', categoryId: null, kind: 'kemasan', photoId: null, serviceDurationHours: null, priceDate: null, units: [{ ...unit, stock: '9' }], stock: '9' }],
    });
    expect(JSON.stringify(catalog)).not.toContain('"stock"');

    const item = api.orderItem.parse({
      id: id(), productId: null, unitId: null, productName: 'Mi', unit: 'pcs', requestedQuantity: '1', finalQuantity: null,
      unitPrice: 3500, estimatedSubtotal: 3500, finalSubtotal: null, status: 'tersedia',
      allowSubstitute: false, replacesItemId: null, approval: null, cost: 1, availableStock: '9',
    });
    expect(item).not.toHaveProperty('cost');
    expect(item).not.toHaveProperty('availableStock');
  });
});

describe('admin audit list (W-07b)', () => {
  const query = (value: object) => api.adminAuditQuery.safeParse(value);

  it('accepts no filter and uses the default page size', () => {
    expect(query({}).data?.limit).toBe(30);
  });

  it('accepts a category, a result, a store and a date range', () => {
    expect(accepts(api.adminAuditQuery, {
      category: 'akses_support', result: 'ditolak', storeId: id(), from: '2026-12-01', to: '2026-12-31', limit: '100',
    })).toBe(true);
  });

  it('refuses an unknown category or result, a store that is not an id, and a page that is too large', () => {
    expect(accepts(api.adminAuditQuery, { category: 'lainnya' })).toBe(false);
    expect(accepts(api.adminAuditQuery, { result: 'gagal' })).toBe(false);
    expect(accepts(api.adminAuditQuery, { storeId: 'toko-1' })).toBe(false);
    expect(accepts(api.adminAuditQuery, { limit: '101' })).toBe(false);
  });

  it('refuses a range that ends before it starts, and a date that is not a date', () => {
    expect(accepts(api.adminAuditQuery, { from: '2026-12-31', to: '2026-12-01' })).toBe(false);
    expect(accepts(api.adminAuditQuery, { from: '31-12-2026' })).toBe(false);
    expect(accepts(api.adminAuditQuery, { from: '2026-12-01', to: '2026-12-01' })).toBe(true);
  });

  it('refuses an entry of category keuangan that still carries a reason', () => {
    const entry = {
      id: 1, at: '2026-12-09T01:00:00.000Z', actor: null, action: 'kas.dibatalkan', category: 'keuangan', result: 'berhasil',
      store: null, objectType: 'kas', objectId: id(), reason: null, ticketNumber: null,
    };
    expect(accepts(api.adminAuditEntry, entry)).toBe(true);
    expect(accepts(api.adminAuditEntry, { ...entry, reason: 'salah catat Rp50.000' })).toBe(false);
    expect(accepts(api.adminAuditEntry, { ...entry, category: 'akun', reason: 'Data tidak lengkap' })).toBe(true);
  });

  it('has no field for the detail or a phone number: an entry that carries them is not an entry', () => {
    const shown = Object.keys(api.adminAuditEntry.shape);
    expect(shown).not.toContain('detail');
    expect(shown.filter((key) => /phone/i.test(key))).toEqual([]);
    expect(Object.keys(api.adminAuditEntry.shape.actor.unwrap().shape)).toEqual(['id', 'name', 'role']);
  });
});

describe('admin summary (W-07c)', () => {
  const summary = {
    generatedAt: '2026-12-09T03:00:00.000Z', timezone: 'Asia/Jakarta',
    stores: { total: 3, active: 2, inactive: 1, byPlan: { pemula: 1, pedagang: 1, juragan: 1 }, trialsEndingIn7Days: 1 },
    registrations: { waiting: 2, waitingForCode: 1, oldestWaitingAt: null, decidedToday: { approved: 1, rejected: 0 }, receivedToday: 3 },
    users: { total: 9 }, audit: { refusedToday: 0 }, whatsapp: null,
    dailyActivity: [{ date: '2026-12-09', transactions: 5, activeStores: 2 }],
  };

  it('accepts a summary of plain counts', () => {
    expect(accepts(api.adminSummary, summary)).toBe(true);
  });

  it('may carry the state of the WhatsApp gateway, as a state and counts only', () => {
    const whatsapp = { state: 'terputus', since: '2026-12-09T03:00:00.000Z', sentToday: 12, failedToday: 3 };
    expect(accepts(api.adminSummary, { ...summary, whatsapp })).toBe(true);
    expect(accepts(api.adminSummary, { ...summary, whatsapp: { ...whatsapp, state: 'mati' } })).toBe(false);
    expect(accepts(api.adminSummary, { ...summary, whatsapp: { ...whatsapp, failedToday: -1 } })).toBe(false);
  });

  it('only speaks WIB, and refuses a count that is not a whole number', () => {
    expect(accepts(api.adminSummary, { ...summary, timezone: 'UTC' })).toBe(false);
    expect(accepts(api.adminSummary, { ...summary, users: { total: 1.5 } })).toBe(false);
  });

  it('has no money and no order count: no key at any depth can carry them', () => {
    const keys = (shape: Record<string, unknown>, prefix = ''): string[] => Object.entries(shape).flatMap(([key, value]) => {
      const inner = (value as { shape?: Record<string, unknown> }).shape;
      return [`${prefix}${key}`, ...(inner ? keys(inner, `${prefix}${key}.`) : [])];
    });
    const all = keys(api.adminSummary.shape);
    expect(all).toContain('stores.byPlan.pemula');
    expect(all).toContain('registrations.decidedToday.approved');
    expect(all.join(' ')).not.toMatch(/order|pesanan|revenue|omzet|kas|amount|rupiah|price/i);
  });

  it('refuses a negative count', () => {
    expect(accepts(api.adminSummary, { ...summary, users: { total: -1 } })).toBe(false);
  });
});

describe('support access and order counts (rule 5)', () => {
  const body = { ticketNumber: 'TKT-1042', reason: 'Pedagang tidak bisa masuk', hours: 2 };

  it('wants a ticket, a reason of at least five characters, and one to eight hours', () => {
    expect(accepts(api.supportAccessBody, body)).toBe(true);
    expect(accepts(api.supportAccessBody, { ...body, ticketNumber: '  ' })).toBe(false);
    expect(accepts(api.supportAccessBody, { ...body, reason: 'oke' })).toBe(false);
    expect(accepts(api.supportAccessBody, { ...body, hours: 0 })).toBe(false);
    expect(accepts(api.supportAccessBody, { ...body, hours: 9 })).toBe(false);
    expect(accepts(api.supportAccessBody, { ...body, hours: 1.5 })).toBe(false);
    expect(accepts(api.supportAccessBody, { ...body, extra: 1 })).toBe(false);
  });

  it('the longest access in the contract is the longest the database allows', () => {
    expect(SUPPORT_ACCESS_MAX_HOURS).toBe(8);
  });

  const counts = { baru: 1, bill_terbuka: 0, konfirmasi_harga: 0, menunggu_bayar: 0, bayar_saat_ambil: 2, disiapkan: 0, siap_diambil: 0, selesai: 3, dibatalkan: 0 };
  const orders = { storeId: '00000000-0000-4000-8000-000000000001', generatedAt: '2026-12-09T05:00:00.000Z', timezone: 'Asia/Jakarta', total: 6, byStatus: counts };

  it('carries a count for every order status, and nothing else', () => {
    expect(accepts(api.adminStoreOrdersToday, orders)).toBe(true);
    const missing: Record<string, number> = { ...counts };
    delete missing.selesai;
    expect(accepts(api.adminStoreOrdersToday, { ...orders, byStatus: missing })).toBe(false);
    expect(accepts(api.adminStoreOrdersToday, { ...orders, byStatus: { ...counts, selesai: -1 } })).toBe(false);
  });

  it('has no buyer, item or amount: no key at any depth can carry them', () => {
    const keys = (shape: Record<string, unknown>, prefix = ''): string[] => Object.entries(shape).flatMap(([key, value]) => {
      const inner = (value as { shape?: Record<string, unknown> }).shape;
      return [`${prefix}${key}`, ...(inner ? keys(inner, `${prefix}${key}.`) : [])];
    });
    expect(keys(api.adminStoreOrdersToday.shape).join(' ')).not.toMatch(/buyer|pembeli|item|amount|total_?rp|price|rupiah|phone|name/i);
  });
});

describe('re-authentication (W-17d)', () => {
  it('takes only a six digit code: the phone is the one of the signed-in user, never sent', () => {
    expect(accepts(api.reauthBody, { code: '123456' })).toBe(true);
    expect(accepts(api.reauthBody, { code: '12345' })).toBe(false);
    expect(accepts(api.reauthBody, { code: 'abcdef' })).toBe(false);
    expect(accepts(api.reauthBody, { code: '123456', phone: '+6281234567890' })).toBe(false);
    expect(accepts(api.reauthBody, {})).toBe(false);
  });

  it('answers with the time the window ends, nothing else', () => {
    expect(accepts(api.reauthDone, { reauthUntil: '2026-12-09T05:05:00.000Z' })).toBe(true);
    expect(accepts(api.reauthDone, { reauthUntil: 'soon' })).toBe(false);
  });

  it('keeps the window at five minutes, as the session policy says', () => {
    expect(REAUTH_WINDOW_MINUTES).toBe(5);
  });
});

describe('plan and billing settings of one store (W-07d, stage 1)', () => {
  const ok = { plan: 'pedagang', reason: 'Perpanjangan uji coba atas permintaan pedagang', ticketNumber: 'BK-1042' };

  it('needs a plan, a reason and a ticket number', () => {
    expect(accepts(api.subscriptionChangeBody, ok)).toBe(true);
    expect(accepts(api.subscriptionChangeBody, { ...ok, reason: 'ok' })).toBe(false);
    expect(accepts(api.subscriptionChangeBody, { ...ok, ticketNumber: '' })).toBe(false);
    expect(accepts(api.subscriptionChangeBody, { reason: ok.reason, ticketNumber: ok.ticketNumber })).toBe(false);
    expect(accepts(api.subscriptionChangeBody, { ...ok, plan: 'gratis' })).toBe(false);
  });

  it('takes the cycle and the two dates only when they change; null clears a date', () => {
    expect(accepts(api.subscriptionChangeBody, { ...ok, cycle: 'tahunan', trialEndsAt: null, periodEndsAt: '2027-01-31T00:00:00.000Z' })).toBe(true);
    expect(accepts(api.subscriptionChangeBody, { ...ok, cycle: 'mingguan' })).toBe(false);
    expect(accepts(api.subscriptionChangeBody, { ...ok, periodEndsAt: 'besok' })).toBe(false);
  });

  it('refuses fields it does not know, so nothing else about a store can ride along', () => {
    expect(accepts(api.subscriptionChangeBody, { ...ok, status: 'aktif' })).toBe(false);
    expect(accepts(api.subscriptionChangeBody, { ...ok, amount: 1 })).toBe(false);
  });

  it('shows the plan being paid for next to the plan that really applies, and the invoices as whole rupiah', () => {
    const view = {
      storeId: '0b9f3f1e-8f4c-4c38-9a53-1f6f0c1c2a10', plan: 'pemula', cycle: 'bulanan',
      trialEndsAt: '2026-12-31T00:00:00.000Z', periodEndsAt: null, effectivePlan: 'pedagang',
      invoices: [{ id: '6d1f0a2e-4b7c-4f6e-8a1d-2c3b4a5d6e7f', plan: 'pedagang', amount: 29000, status: 'lunas',
        periodStart: '2026-12-01', periodEnd: '2026-12-31', dueDate: '2026-12-01', paidAt: '2026-12-02T03:00:00.000Z' }],
    };
    expect(accepts(api.adminSubscription, view)).toBe(true);
    expect(accepts(api.adminSubscription, { ...view, effectivePlan: 'platinum' })).toBe(false);
    expect(accepts(api.adminSubscription, { ...view, invoices: [{ ...view.invoices[0], amount: 29000.5 }] })).toBe(false);
  });

  it('keeps a trial for Pemula and a paid period for the paid plans, and lets a past date end either at once', () => {
    expect(accepts(api.subscriptionChangeBody, { ...ok, plan: 'pemula', trialEndsAt: '2026-12-31T00:00:00.000Z' })).toBe(true);
    expect(accepts(api.subscriptionChangeBody, { ...ok, trialEndsAt: '2026-12-31T00:00:00.000Z' })).toBe(false);
    expect(accepts(api.subscriptionChangeBody, { ...ok, plan: 'pemula', periodEndsAt: '2027-01-31T00:00:00.000Z' })).toBe(false);
    expect(accepts(api.subscriptionChangeBody, { ...ok, plan: 'pemula', periodEndsAt: null })).toBe(true);
    expect(accepts(api.subscriptionChangeBody, { ...ok, periodEndsAt: '2020-01-01T00:00:00.000Z' })).toBe(true);
    expect(accepts(api.subscriptionChangeBody, { ...ok, plan: 'pemula', trialEndsAt: '2020-01-01T00:00:00.000Z' })).toBe(true);
  });

  it('holds the limits of the reason, the ticket and the list', () => {
    expect(accepts(api.subscriptionChangeBody, { ...ok, reason: '        ' })).toBe(false);
    expect(accepts(api.subscriptionChangeBody, { ...ok, reason: 'a'.repeat(301) })).toBe(false);
    expect(accepts(api.subscriptionChangeBody, { ...ok, ticketNumber: 'a'.repeat(61) })).toBe(false);
    const invoice = { id: '6d1f0a2e-4b7c-4f6e-8a1d-2c3b4a5d6e7f', plan: 'pedagang', amount: 29000, status: 'belum_dibayar',
      periodStart: '2026-12-01', periodEnd: '2026-12-31', dueDate: '2026-12-01', paidAt: null };
    const base = { storeId: '0b9f3f1e-8f4c-4c38-9a53-1f6f0c1c2a10', plan: 'pedagang', cycle: 'bulanan', trialEndsAt: null, periodEndsAt: null, effectivePlan: 'pedagang' };
    expect(accepts(api.adminSubscription, { ...base, invoices: Array(24).fill(invoice) })).toBe(true);
    expect(accepts(api.adminSubscription, { ...base, invoices: Array(25).fill(invoice) })).toBe(false);
    expect(accepts(api.adminSubscription, { ...base, invoices: [{ ...invoice, amount: 0 }] })).toBe(false);
    expect(accepts(api.adminSubscription, { ...base, invoices: [{ ...invoice, amount: -1 }] })).toBe(false);
  });

  it('knows the two billing cycles the database has', () => {
    expect([...BILLING_CYCLES]).toEqual(['bulanan', 'tahunan']);
  });
});

describe('/me tells the end of the paid period (W-07d, stage 2)', () => {
  const store = {
    storeId: '0b9f3f1e-8f4c-4c38-9a53-1f6f0c1c2a10', slug: 'toko', name: 'Toko', role: 'pemilik', permissions: [],
    plan: 'pedagang', trialEndsAt: null,
  };
  const user = { id: '6d1f0a2e-4b7c-4f6e-8a1d-2c3b4a5d6e7f', name: 'Bu Sri', phone: '+6281234567890', isPlatformAdmin: false };

  it('carries periodEndsAt, which the app needs to apply the same rule as the API', () => {
    expect(accepts(api.meResponse, { user, stores: [{ ...store, periodEndsAt: '2027-01-31T00:00:00.000Z' }] })).toBe(true);
    expect(accepts(api.meResponse, { user, stores: [{ ...store, periodEndsAt: null }] })).toBe(true);
    expect(accepts(api.meResponse, { user, stores: [{ ...store, periodEndsAt: 'nanti' }] })).toBe(false);
  });

  it('still accepts an answer without it, so an older client and older fixtures keep working', () => {
    expect(accepts(api.meResponse, { user, stores: [store] })).toBe(true);
  });
});

describe('the store bank account (W-07d, stage 3a)', () => {
  const body = { bankName: 'BCA', accountNumber: '1234567890', accountHolder: 'Sri Wahyuni' };

  it('accepts a bank from the fixed list, digits only, and a holder name', () => {
    expect(accepts(api.bankAccountBody, body)).toBe(true);
    expect(accepts(api.bankAccountBody, { ...body, accountNumber: '123456' })).toBe(true);
    expect(accepts(api.bankAccountBody, { ...body, accountNumber: '12345678901234567890' })).toBe(true);
  });

  it.each<[string, Record<string, unknown>]>([
    ['a bank that is not on the list', { ...body, bankName: 'Bank Rahasia' }],
    ['a number that is too short', { ...body, accountNumber: '12345' }],
    ['a number that is too long', { ...body, accountNumber: '123456789012345678901' }],
    ['a number with letters, spaces or dashes', { ...body, accountNumber: '1234 5678' }],
    ['an empty holder name', { ...body, accountHolder: ' ' }],
    ['a one-letter holder name', { ...body, accountHolder: 'S' }],
    ['a holder name over 100 characters', { ...body, accountHolder: 'S'.repeat(101) }],
    ['a field it does not know (the gateway account is not ours to set)', { ...body, gatewayAccountId: 'x' }],
    ['a number with a line break after it', { ...body, accountNumber: '123456\n' }],
    ['a holder name that is one letter once trimmed', { ...body, accountHolder: ' S ' }],
    ['a missing field', { bankName: 'BCA', accountNumber: '1234567890' }],
  ])('refuses %s', (_name, value) => {
    expect(accepts(api.bankAccountBody, value)).toBe(false);
  });

  it('answers with the number masked, never whole', () => {
    expect(accepts(api.bankAccount, { configured: false, bankName: null, accountNumberMasked: null, accountHolder: null, updatedAt: null })).toBe(true);
    expect(accepts(api.bankAccount, { configured: true, bankName: 'BCA', accountNumberMasked: '••••7890', accountHolder: 'Sri Wahyuni', updatedAt: '2026-12-09T05:00:00.000Z' })).toBe(true);
    expect(Object.keys(api.bankAccount.shape)).not.toContain('accountNumber');
    // The schema itself refuses a whole number in the masked field, so a handler bug cannot leak it quietly.
    for (const leaked of ['1234567890', '7890', '••••78901', '••••78'])
      expect(accepts(api.bankAccount, { configured: true, bankName: 'BCA', accountNumberMasked: leaked, accountHolder: 'Sri', updatedAt: null })).toBe(false);
  });

  it('keeps the list of banks in one place', () => {
    expect(BANK_NAMES).toContain('BCA');
    expect(new Set(BANK_NAMES).size).toBe(BANK_NAMES.length);
  });
});

describe('prices, platform bank account and manual invoices (W-07d, stage 3b)', () => {
  const why = { ticketNumber: 'TKT-1', reason: 'Harga sesuai PRD' };
  const uuid = '6d1f0a2e-4b7c-4f6e-8a1d-2c3b4a5d6e7f';

  it('prices: a whole number of rupiah or null, 0 means free, and a plan and cycle appear once', () => {
    const item = { plan: 'pedagang', cycle: 'bulanan', amount: 29000 };
    expect(accepts(api.planPriceChangeBody, { items: [item], ...why })).toBe(true);
    expect(accepts(api.planPriceChangeBody, { items: [{ ...item, amount: 0 }], ...why })).toBe(true);
    expect(accepts(api.planPriceChangeBody, { items: [{ ...item, amount: null }], ...why })).toBe(true);
    expect(accepts(api.planPriceChangeBody, { items: [{ ...item, amount: -1 }], ...why })).toBe(false);
    expect(accepts(api.planPriceChangeBody, { items: [{ ...item, amount: 29000.5 }], ...why })).toBe(false);
    expect(accepts(api.planPriceChangeBody, { items: [{ ...item, plan: 'pemula' }], ...why })).toBe(false);
    expect(accepts(api.planPriceChangeBody, { items: [item, { ...item, amount: 1 }], ...why })).toBe(false);
    expect(accepts(api.planPriceChangeBody, { items: [item] })).toBe(false);
    expect(accepts(api.planPriceChangeBody, { items: [], ...why })).toBe(false);
  });

  it('the price list always has one line per paid plan and cycle', () => {
    const line = (plan: string, cycle: string) => ({ plan, cycle, amount: null, updatedAt: null });
    const four = [line('pedagang', 'bulanan'), line('pedagang', 'tahunan'), line('juragan', 'bulanan'), line('juragan', 'tahunan')];
    expect(accepts(api.planPriceList, { items: four })).toBe(true);
    expect(accepts(api.planPriceList, { items: four.slice(1) })).toBe(false);
  });

  it('the platform account takes the same account rules as a store, and a ticket and a reason', () => {
    const body = { bankName: 'BCA', accountNumber: '1234567890', accountHolder: 'PT Contoh', totpCode: '482913', ...why };
    expect(accepts(api.platformBankAccountBody, body)).toBe(true);
    // A fresh authenticator code is part of the change (decision PO 10 Dec 2026).
    expect(accepts(api.platformBankAccountBody, { ...body, totpCode: undefined })).toBe(false);
    expect(accepts(api.platformBankAccountBody, { ...body, totpCode: '48291' })).toBe(false);
    expect(accepts(api.platformBankAccountBody, { ...body, totpCode: '48291a' })).toBe(false);
    expect(accepts(api.platformBankAccountBody, { ...body, accountNumber: '12 34' })).toBe(false);
    expect(accepts(api.platformBankAccountBody, { ...body, reason: 'x' })).toBe(false);
    expect(accepts(api.platformBankAccountBody, { ...body, ticketNumber: '' })).toBe(false);
  });

  it('the admin sees the platform account masked, never whole', () => {
    const view = { configured: true, bankName: 'BCA', accountNumberMasked: '••••7890', accountHolder: 'PT Contoh', updatedAt: '2026-12-09T05:00:00.000Z' };
    expect(accepts(api.platformBankAccount, view)).toBe(true);
    expect(accepts(api.platformBankAccount, { ...view, accountNumberMasked: '1234567890' })).toBe(false);
  });

  it('an invoice is asked for by plan, cycle and period, never by amount', () => {
    const body = { plan: 'pedagang', cycle: 'bulanan', periodStart: '2026-12-10', ...why };
    expect(accepts(api.invoiceCreateBody, body)).toBe(true);
    expect(accepts(api.invoiceCreateBody, { ...body, dueDate: '2026-12-17' })).toBe(true);
    expect(accepts(api.invoiceCreateBody, { ...body, amount: 29000 })).toBe(false);
    expect(accepts(api.invoiceCreateBody, { ...body, plan: 'pemula' })).toBe(false);
    expect(accepts(api.invoiceCreateBody, { ...body, periodStart: '10-12-2026' })).toBe(false);
    expect(accepts(api.invoiceCreateBody, { ...body, periodStart: '0001-01-01' })).toBe(false);
    expect(accepts(api.invoiceCreateBody, { ...body, periodStart: '9999-12-31' })).toBe(false);
    expect(accepts(api.invoiceCreateBody, { ...body, dueDate: '2026-12-09' })).toBe(false);
    expect(accepts(api.invoiceCreateBody, { ...body, dueDate: '2026-12-10' })).toBe(true);
  });

  it('marking paid needs a reference of how the money came in, cancelling needs only a ticket and a reason', () => {
    expect(accepts(api.invoiceMarkPaidBody, { reference: 'TRF-0912', ...why })).toBe(true);
    expect(accepts(api.invoiceMarkPaidBody, why)).toBe(false);
    expect(accepts(api.invoiceCancelBody, why)).toBe(true);
    expect(accepts(api.invoiceCancelBody, { ...why, reference: 'x' })).toBe(false);
  });

  it('the owner gets the whole account to transfer to only inside payTo, and nothing there when null', () => {
    const base = { plan: 'pedagang', cycle: 'bulanan', periodEndsAt: null, invoices: [], payTo: null };
    expect(accepts(api.merchantBilling, base)).toBe(true);
    expect(accepts(api.merchantBilling, { ...base, payTo: { bankName: 'BCA', accountNumber: '1234567890', accountHolder: 'PT Contoh' } })).toBe(true);
    const invoice = { id: uuid, plan: 'pedagang', cycle: 'bulanan', amount: 29000, status: 'belum_dibayar', periodStart: '2026-12-10', periodEnd: '2027-01-10', dueDate: '2026-12-17', paidAt: null };
    expect(accepts(api.merchantBilling, { ...base, invoices: [invoice] })).toBe(true);
    expect(accepts(api.merchantBilling, { ...base, invoices: [{ ...invoice, plan: 'pemula' }] })).toBe(false);
    expect(accepts(api.merchantBilling, { ...base, invoices: [{ ...invoice, amount: 0 }] })).toBe(false);
    expect(accepts(api.merchantBilling, { ...base, payTo: { bankName: 'BCA', accountNumber: '••••7890', accountHolder: 'PT Contoh' } })).toBe(false);
  });

  it('an admin invoice from before stage 3b (no cycle, no reference) is still accepted, and one with them too', () => {
    const old = { id: uuid, plan: 'pedagang', amount: 29000, status: 'lunas', periodStart: '2026-11-10', periodEnd: '2026-12-10', dueDate: '2026-11-17', paidAt: '2026-11-12T03:00:00.000Z' };
    expect(accepts(api.adminInvoice, old)).toBe(true);
    expect(accepts(api.adminInvoice, { ...old, cycle: 'bulanan', reference: 'TRF-1' })).toBe(true);
    expect(accepts(api.adminInvoice, { ...old, cycle: 'mingguan' })).toBe(false);
  });
});

describe('merchant sign-up with a market that is not listed', () => {
  const base = { name: 'Bu Yati', phone: '081234562210', storeName: 'Sembako Bu Yati', goodsCategory: 'sembako', stall: 'B-12' };
  const listed = { ...base, marketId: id() };
  const custom = { ...base, customMarketName: 'Pasar Legi', customMarketCity: 'Solo' };

  it('takes a listed market, or a name and a city, and nothing else', () => {
    expect(accepts(api.registrationBody, listed)).toBe(true);
    expect(accepts(api.registrationBody, custom)).toBe(true);
  });

  it('refuses both at once, or neither', () => {
    expect(accepts(api.registrationBody, { ...custom, marketId: id() })).toBe(false);
    expect(accepts(api.registrationBody, base)).toBe(false);
  });

  it('refuses a name without a city, and a city without a name', () => {
    expect(accepts(api.registrationBody, { ...base, customMarketName: 'Pasar Legi' })).toBe(false);
    expect(accepts(api.registrationBody, { ...base, customMarketCity: 'Solo' })).toBe(false);
  });

  it('keeps the name and city between 2 and 80 characters once trimmed', () => {
    expect(accepts(api.registrationBody, { ...custom, customMarketName: 'P' })).toBe(false);
    expect(accepts(api.registrationBody, { ...custom, customMarketName: '  P  ' })).toBe(false);
    expect(accepts(api.registrationBody, { ...custom, customMarketCity: 'S' })).toBe(false);
    expect(accepts(api.registrationBody, { ...custom, customMarketName: 'P'.repeat(81) })).toBe(false);
    expect(accepts(api.registrationBody, { ...custom, customMarketName: 'P'.repeat(80) })).toBe(true);
  });

  it('trims what it keeps, and refuses a field of its own', () => {
    expect(api.registrationBody.parse({ ...custom, customMarketName: '  Pasar Legi ', customMarketCity: ' Solo  ' }))
      .toMatchObject({ customMarketName: 'Pasar Legi', customMarketCity: 'Solo' });
    expect(accepts(api.registrationBody, { ...custom, status: 'disetujui' })).toBe(false);
  });

  it('shows the admin which market is new, and the city it was typed with', () => {
    const item = {
      id: id(), name: 'Bu Yati', phone: '081234562210', storeName: 'Sembako Bu Yati', marketName: 'Pasar Legi',
      goodsCategory: 'sembako', referralCode: null, status: 'menunggu_verifikasi', otpVerifiedAt: null,
      createdAt: new Date().toISOString(), warnings: [], stall: 'B-12', location: null, hasPhoto: true,
    };
    const parse = (extra: object) => api.adminRegistrationList.safeParse({ items: [{ ...item, ...extra }], nextCursor: null });
    expect(parse({ isNewMarket: true, customMarketCity: 'Solo' }).success).toBe(true);
    expect(parse({ isNewMarket: false, customMarketCity: null }).success).toBe(true);
    expect(parse({}).success).toBe(false);
  });
});

describe('delivery', () => {
  const order = (item: object) => ({ buyerName: 'Bu Sri', buyerPhone: '081234562210', items: [item] });
  const line = { productId: id(), unitId: id(), quantity: '2' };

  it('order creation defaults to pickup, no address needed', () => {
    expect(api.createOrderBody.parse(order(line)).delivery).toEqual({ method: 'ambil_sendiri' });
  });

  it('a delivery order needs an address and a point', () => {
    expect(accepts(api.createOrderBody, { ...order(line), delivery: { method: 'kirim' } })).toBe(false);
    expect(accepts(api.createOrderBody, { ...order(line), delivery: { method: 'kirim', address: 'Jl. Mawar 1', latitude: -7.1, longitude: 112.7 } })).toBe(true);
  });

  it('a delivery order\'s address cannot be empty or too short for a courier to find', () => {
    for (const address of ['', '   ', 'ab', ' a ']) {
      expect(accepts(api.createOrderBody, { ...order(line), delivery: { method: 'kirim', address, latitude: -7.1, longitude: 112.7 } })).toBe(false);
    }
    expect(accepts(api.createOrderBody, { ...order(line), delivery: { method: 'kirim', address: 'Jl.', latitude: -7.1, longitude: 112.7 } })).toBe(true);
    // A pickup order carries no address, so none is checked.
    expect(accepts(api.createOrderBody, { ...order(line), delivery: { method: 'ambil_sendiri', address: '' } })).toBe(true);
  });

  it('turning delivery on needs a radius', () => {
    expect(accepts(api.storeProfileBody, { delivery: { enabled: true, radiusKm: null, fee: 0 } })).toBe(false);
    expect(accepts(api.storeProfileBody, { delivery: { enabled: true, radiusKm: 3, fee: 0 } })).toBe(true);
    expect(accepts(api.storeProfileBody, { delivery: { enabled: false, radiusKm: null, fee: 0 } })).toBe(true);
  });
});

describe('Kasir open bill', () => {
  const lines = [{ productId: id(), unitId: id(), quantity: '1' }];

  it('opens with a real name and at least one line', () => {
    expect(accepts(api.posBillOpenBody, { buyerName: 'Bu Sri', items: lines })).toBe(true);
    expect(accepts(api.posBillOpenBody, { buyerName: 'B', items: lines })).toBe(false);
    expect(accepts(api.posBillOpenBody, { buyerName: 'Bu Sri', items: [] })).toBe(false);
    expect(accepts(api.posBillItemsBody, { items: [] })).toBe(false);
  });

  it('pays on bon only with a customer, and never accepts prices', () => {
    expect(accepts(api.posBillPayBody, { paymentChannel: 'bon' })).toBe(false);
    expect(accepts(api.posBillPayBody, { paymentChannel: 'tunai', customerId: id() })).toBe(false);
    expect(accepts(api.posBillPayBody, { paymentChannel: 'bon', customerId: id() })).toBe(true);
    expect(accepts(api.posBillPayBody, { paymentChannel: 'qris_online' })).toBe(false);
    expect(accepts(api.posBillPayBody, { paymentChannel: 'tunai', total: 1 })).toBe(false);
  });

  it('lists an empty set with the limit', () => {
    expect(accepts(api.posBillList, { items: [], max: 5 })).toBe(true);
  });
});
