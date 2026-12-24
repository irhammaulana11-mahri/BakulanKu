/** Gaji (stage 2): the owner's pay tab in Tim dan absensi, and a worker's own slips in Absen. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test, type Request } from '@playwright/test';
import { checkA11y, id, me, merchantRoutes, mockApi, scrollWidth, smallTargets, staff, storePath, type Routes } from './support/merchant';

const DINA = id(701);
const EKO = id(702);
const worker = (workerId: string, name: string, extra: object = {}) => ({
  id: workerId, name, task: 'helper', workDays: [1, 2, 3, 4, 5, 6], userId: null, active: true, linkedName: null, ...extra,
});
const WORKERS = apiSchema.workerList.parse({ limit: 5, activeCount: 2, items: [worker(DINA, 'Dina', { task: 'kasir' }), worker(EKO, 'Eko')] });
const MONTH = apiSchema.attendanceMonth.parse({ month: '2026-12', today: '2026-12-07', timeZone: 'Asia/Jakarta', workers: [] });
const RULE = { kind: 'bulanan', amount: 3_000_000, percentBp: null, paidLeave: false, paidSick: true, effectiveFrom: '2026-01-01' };
const slip = (extra: object = {}) => apiSchema.payslip.parse({
  id: null, workerId: DINA, name: 'Dina', from: '2026-11-01', to: '2026-11-30', kind: 'bulanan',
  base: 3_000_000, absenceDeduction: 360_000, additions: 0, manualDeductions: 0, advanceDeduction: 0, total: 2_640_000,
  counts: { hadir: 21, izin: 1, sakit: 0, alpa: 2, unrecorded: 2, scheduled: 25 }, unpaidDays: 3, warnings: ['2 hari belum dicatat'],
  lines: [{ kind: 'gaji_pokok', label: 'Gaji pokok', amount: 3_000_000 }, { kind: 'potongan_absen', label: 'Potongan tidak masuk', amount: 360_000 }],
  advanceBalance: 100_000, status: null, paidAt: null, ...extra,
});
const PAID = slip({ id: id(901), status: 'dibayar', paidAt: '2026-12-07T05:00:00.000Z', warnings: [] });
const routes = (overrides: Routes = {}) => merchantRoutes({
  [`GET ${storePath('/workers')}`]: () => WORKERS,
  [`GET ${storePath('/attendance')}`]: () => MONTH,
  [`GET ${storePath(`/workers/${DINA}/pay-rule`)}`]: () => ({ current: RULE, history: [RULE] }),
  [`GET ${storePath(`/workers/${EKO}/pay-rule`)}`]: () => ({ current: null, history: [] }),
  [`GET ${storePath(`/workers/${DINA}/advances`)}`]: () => ({ items: [{ id: id(950), amount: 100_000, balance: 100_000, date: '2026-12-02', note: null }], totalBalance: 100_000 }),
  [`GET ${storePath('/payslips')}`]: () => ({ items: [] }),
  [`POST ${storePath('/payslips/preview')}`]: () => ({ body: slip() }),
  ...overrides,
});
const openPay = async (page: import('@playwright/test').Page) => {
  await page.goto('/pedagang/tim');
  await page.getByRole('tab', { name: 'Gaji' }).click();
};

test('the owner sees the rule, the last finished month, and the slip line by line', async ({ page }) => {
  const bodies: unknown[] = [];
  await mockApi(page, routes({ [`POST ${storePath('/payslips/preview')}`]: (request: Request) => { bodies.push(request.postDataJSON()); return { body: slip() }; } }));
  await openPay(page);
  await expect(page.getByText('Bulanan Rp3.000.000')).toBeVisible();
  await expect(page.getByText('November 2026')).toBeVisible();
  const card = page.getByRole('region', { name: 'Slip gaji' });
  await expect(card).toContainText('Gaji pokok');
  await expect(card).toContainText('Rp3.000.000');
  await expect(card).toContainText('Potongan tidak masuk');
  await expect(card).toContainText('Rp360.000');
  await expect(card).toContainText('Total dibayar');
  await expect(card).toContainText('Rp2.640.000');
  await expect(card).toContainText('2 hari belum dicatat');
  expect(bodies[0]).toEqual({ workerId: DINA, from: '2026-11-01', to: '2026-11-30', lines: [], advanceDeduction: 0 });
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
});

test('stepping to the month before asks for that month', async ({ page }) => {
  const bodies: Array<{ from: string; to: string }> = [];
  await mockApi(page, routes({ [`POST ${storePath('/payslips/preview')}`]: (request: Request) => { bodies.push(request.postDataJSON() as { from: string; to: string }); return { body: slip() }; } }));
  await openPay(page);
  await page.getByRole('button', { name: 'Periode sebelumnya' }).click();
  await expect(page.getByText('Oktober 2026')).toBeVisible();
  await expect.poll(() => bodies.at(-1)).toMatchObject({ from: '2026-10-01', to: '2026-10-31' });
});

test('a bonus and an instalment of the advance go into the preview', async ({ page }) => {
  const bodies: Array<{ lines: unknown[]; advanceDeduction: number }> = [];
  await mockApi(page, routes({ [`POST ${storePath('/payslips/preview')}`]: (request: Request) => { bodies.push(request.postDataJSON() as never); return { body: slip() }; } }));
  await openPay(page);
  await page.getByRole('button', { name: 'Tambah baris' }).click();
  await page.getByLabel('Keterangan').fill('Ramai');
  await page.getByLabel('Jumlah baris').fill('50000');
  await page.getByRole('button', { name: 'Masukkan baris' }).click();
  await expect.poll(() => bodies.at(-1)?.lines).toEqual([{ kind: 'bonus', label: 'Ramai', amount: 50_000 }]);
  await page.getByLabel('Cicilan kasbon').fill('40000');
  await expect.poll(() => bodies.at(-1)?.advanceDeduction).toBe(40_000);
  await page.getByRole('button', { name: 'Hapus baris Ramai' }).click();
  await expect.poll(() => bodies.at(-1)?.lines).toEqual([]);
});

test('paying asks first, sends one request with a key, and shows the slip as paid', async ({ page }) => {
  let sent: unknown;
  let key: string | undefined;
  let paid = false;
  await mockApi(page, routes({
    [`POST ${storePath('/payslips')}`]: (request: Request) => { sent = request.postDataJSON(); key = request.headers()['idempotency-key']; paid = true; return { status: 201, body: PAID }; },
    [`GET ${storePath('/payslips')}`]: () => ({ items: paid ? [PAID] : [] }),
  }));
  await openPay(page);
  await page.getByRole('button', { name: 'Bayar gaji' }).click();
  await expect(page.getByText('Bayar Rp2.640.000 kepada Dina?')).toBeVisible();
  expect(sent).toBeUndefined();
  await page.getByRole('button', { name: 'Ya, bayar gaji' }).click();
  await expect.poll(() => sent).toEqual({ workerId: DINA, from: '2026-11-01', to: '2026-11-30', lines: [], advanceDeduction: 0 });
  expect(key).toBeTruthy();
  await expect(page.getByText('Sudah dibayar').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Bayar gaji' })).toHaveCount(0);
});

test('a slip that was already paid says so and keeps the screen', async ({ page }) => {
  await mockApi(page, routes({
    [`POST ${storePath('/payslips')}`]: () => ({ status: 409, body: { error: { code: 'sudah_dibayar', message: 'Slip gaji untuk periode ini sudah dibayar.' } } }),
  }));
  await openPay(page);
  await page.getByRole('button', { name: 'Bayar gaji' }).click();
  await page.getByRole('button', { name: 'Ya, bayar gaji' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Slip gaji untuk periode ini sudah dibayar.' })).toBeVisible();
});

test('the owner sets a rule: kind, amount, and whether leave and sick days are paid', async ({ page }) => {
  let sent: unknown;
  await mockApi(page, routes({
    [`PUT ${storePath(`/workers/${EKO}/pay-rule`)}`]: (request: Request) => { sent = request.postDataJSON(); return { body: { current: { ...RULE, kind: 'harian', amount: 90_000 }, history: [] } }; },
  }));
  await openPay(page);
  await page.getByLabel('Pekerja', { exact: true }).selectOption({ label: 'Eko' });
  await expect(page.getByText('Belum diatur')).toBeVisible();
  await page.getByRole('button', { name: 'Atur gaji' }).click();
  const sheet = page.getByRole('dialog', { name: 'Atur gaji' });
  await sheet.getByRole('button', { name: 'Harian', exact: true }).click();
  await sheet.getByLabel('Gaji per hari').fill('90000');
  await sheet.getByRole('switch', { name: /Izin tetap dibayar/ }).click();
  await sheet.getByRole('button', { name: 'Simpan aturan' }).click();
  await expect.poll(() => sent).toEqual({ kind: 'harian', amount: 90_000, paidLeave: true, paidSick: true });
});

test('profit share asks for a percent, not an amount', async ({ page }) => {
  let sent: unknown;
  await mockApi(page, routes({ [`PUT ${storePath(`/workers/${EKO}/pay-rule`)}`]: (request: Request) => { sent = request.postDataJSON(); return { body: { current: null, history: [] } }; } }));
  await openPay(page);
  await page.getByLabel('Pekerja', { exact: true }).selectOption({ label: 'Eko' });
  await page.getByRole('button', { name: 'Atur gaji' }).click();
  const sheet = page.getByRole('dialog', { name: 'Atur gaji' });
  await sheet.getByRole('button', { name: 'Bagi hasil' }).click();
  await expect(sheet.getByLabel('Gaji per hari')).toHaveCount(0);
  await sheet.getByLabel('Persen dari omzet').fill('2,5');
  await sheet.getByRole('button', { name: 'Simpan aturan' }).click();
  await expect.poll(() => sent).toEqual({ kind: 'bagi_hasil', percentBp: 250, paidLeave: false, paidSick: true });
});

test('giving an advance sends the amount and shows the balance', async ({ page }) => {
  let sent: unknown;
  await mockApi(page, routes({
    [`POST ${storePath(`/workers/${DINA}/advances`)}`]: (request: Request) => { sent = request.postDataJSON(); return { status: 201, body: { id: id(951), amount: 200_000, balance: 200_000, date: '2026-12-07', note: null } }; },
  }));
  await openPay(page);
  await expect(page.getByText('Sisa kasbon Rp100.000')).toBeVisible();
  await page.getByRole('button', { name: 'Beri kasbon' }).click();
  const sheet = page.getByRole('dialog', { name: 'Beri kasbon' });
  await sheet.getByLabel('Jumlah kasbon').fill('200000');
  await sheet.getByRole('button', { name: 'Simpan kasbon' }).click();
  await expect.poll(() => sent).toEqual({ amount: 200_000 });
});

test('a paid slip can be cancelled with a reason', async ({ page }) => {
  let sent: unknown;
  await mockApi(page, routes({
    [`GET ${storePath('/payslips')}`]: () => ({ items: [PAID] }),
    [`POST ${storePath(`/payslips/${PAID.id}/cancel`)}`]: (request: Request) => { sent = request.postDataJSON(); return { body: { ...PAID, status: 'dibatalkan' } }; },
  }));
  await openPay(page);
  await page.getByRole('button', { name: 'Batalkan slip November 2026' }).click();
  await page.getByLabel('Alasan pembatalan').fill('Salah hitung');
  await page.getByRole('button', { name: 'Ya, batalkan slip' }).click();
  await expect.poll(() => sent).toEqual({ reason: 'Salah hitung' });
});

test('an owner on Pemula sees the plan hint and no way to pay', async ({ page }) => {
  await mockApi(page, routes({ 'GET /v1/me': () => me({ plan: 'pemula' }) }));
  await openPay(page);
  await expect(page.getByText('Naikkan paket di menu Lainnya')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Bayar gaji' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Atur gaji' })).toHaveCount(0);
});

const employee = () => staff(['pesanan.lihat', 'pesanan.proses', 'kasir.transaksi', 'produk.lihat', 'bon.lihat', 'stok.lihat', 'absensi.mandiri']);
test('a worker with an account sees their own paid slips in Absen', async ({ page }) => {
  await mockApi(page, merchantRoutes({
    'GET /v1/me': () => employee(),
    [`GET ${storePath('/attendance/me')}`]: () => apiSchema.myAttendance.parse({ workerId: DINA, name: 'Dina', task: 'kasir', today: '2026-12-07', timeZone: 'Asia/Jakarta', todayRecord: null, days: [] }),
    [`GET ${storePath('/payslips/me')}`]: () => ({ items: [PAID] }),
  }));
  await page.goto('/pedagang/absen');
  const region = page.getByRole('region', { name: 'Slip saya' });
  await expect(region).toContainText('November 2026');
  await expect(region).toContainText('Rp2.640.000');
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
});
