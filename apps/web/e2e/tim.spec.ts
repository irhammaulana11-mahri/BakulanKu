/** Tim dan absensi (stage 1): the owner's screen and the worker's own Absen screen. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test, type Request } from '@playwright/test';
import { checkA11y, id, me, merchantRoutes, mockApi, scrollWidth, smallTargets, staff, storePath, type Routes } from './support/merchant';

const DINA = id(701);
const EKO = id(702);
const worker = (workerId: string, name: string, extra: object = {}) => ({
  id: workerId, name, task: 'helper', workDays: [1, 2, 3, 4, 5, 6], userId: null, active: true, linkedName: null, ...extra,
});
const WORKERS = apiSchema.workerList.parse({ limit: 5, activeCount: 2, items: [worker(DINA, 'Dina', { task: 'kasir' }), worker(EKO, 'Eko')] });
const day = (date: string, status: string, extra: object = {}) => ({ date, status, clockIn: null, clockOut: null, note: null, source: 'pemilik', ...extra });
const MONTH = apiSchema.attendanceMonth.parse({
  month: '2026-12', today: '2026-12-07', timeZone: 'Asia/Jakarta',
  workers: [
    { workerId: DINA, name: 'Dina', task: 'kasir', active: true, counts: { hadir: 2, izin: 1, sakit: 0, alpa: 0, libur: 0 }, days: [day('2026-12-05', 'hadir'), day('2026-12-06', 'hadir'), day('2026-12-07', 'izin')] },
    { workerId: EKO, name: 'Eko', task: 'helper', active: true, counts: { hadir: 0, izin: 0, sakit: 0, alpa: 0, libur: 0 }, days: [] },
  ],
});
const RECAP = apiSchema.teamRecap.parse({
  month: '2026-12',
  workers: [
    { workerId: DINA, name: 'Dina', task: 'kasir', active: true, counts: { hadir: 2, izin: 1, sakit: 0, alpa: 0, libur: 0 }, paid: 2_640_000, advancesGiven: 150_000, advanceBalance: 100_000 },
    { workerId: EKO, name: 'Eko', task: 'helper', active: true, counts: { hadir: 0, izin: 0, sakit: 0, alpa: 0, libur: 0 }, paid: 0, advancesGiven: 0, advanceBalance: 0 },
  ],
  totals: { paid: 2_640_000, advancesGiven: 150_000, advanceBalance: 100_000 },
});
const routes = (overrides: Routes = {}) => merchantRoutes({
  [`GET ${storePath('/team/recap')}`]: () => RECAP,
  [`GET ${storePath('/workers')}`]: () => WORKERS,
  [`GET ${storePath('/attendance')}`]: () => MONTH,
  [`GET ${storePath('/staff')}`]: () => ({ limit: 1, items: [{ userId: id(801), name: 'Sri Karyawan', phone: '0812****7890', grants: { 'pesanan.konfirmasi_harga': false, 'produk.ubah': false, 'pengeluaran.catat': false, 'kulakan.catat': false }, createdAt: '2026-12-01T00:00:00Z' }] }),
  ...overrides,
});

test('the owner sees who is in today, marks a day, and the screen fits a phone', async ({ page }) => {
  let sent: unknown;
  let path = '';
  await mockApi(page, routes({
    [`PUT ${storePath(`/workers/${EKO}/attendance/2026-12-07`)}`]: (request: Request) => {
      sent = request.postDataJSON(); path = new URL(request.url()).pathname;
      return { body: day('2026-12-07', 'hadir') };
    },
  }));
  await page.goto('/pedagang/tim');
  await expect(page.getByRole('heading', { name: 'Tim dan absensi' })).toBeVisible();
  const dina = page.getByRole('group', { name: 'Absensi Dina' });
  await expect(dina.getByRole('button', { name: 'Izin' })).toHaveAttribute('aria-pressed', 'true');
  await expect(dina.getByRole('button', { name: 'Hadir' })).toHaveAttribute('aria-pressed', 'false');
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
  await page.getByRole('group', { name: 'Absensi Eko' }).getByRole('button', { name: 'Hadir' }).click();
  await expect.poll(() => sent).toEqual({ status: 'hadir' });
  expect(path).toBe(`/api/v1/merchant/stores/${me().stores[0]!.storeId}/workers/${EKO}/attendance/2026-12-07`);
  await expect(page.getByRole('group', { name: 'Absensi Eko' }).getByRole('button', { name: 'Hadir' })).toHaveAttribute('aria-pressed', 'true');
});

test('a failed save says so, keeps the old status, and can be tried again', async ({ page }) => {
  let failing = true;
  await mockApi(page, routes({
    [`PUT ${storePath(`/workers/${EKO}/attendance/2026-12-07`)}`]: () => (failing
      ? { status: 500, body: { error: { code: 'galat', message: 'Gagal' } } } : { body: day('2026-12-07', 'sakit') }),
  }));
  await page.goto('/pedagang/tim');
  const eko = page.getByRole('group', { name: 'Absensi Eko' });
  await eko.getByRole('button', { name: 'Sakit' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Eko' }).getByRole('alert')).toBeVisible();
  await expect(eko.getByRole('button', { name: 'Sakit' })).toHaveAttribute('aria-pressed', 'false');
  failing = false;
  await eko.getByRole('button', { name: 'Sakit' }).click();
  await expect(eko.getByRole('button', { name: 'Sakit' })).toHaveAttribute('aria-pressed', 'true');
});

test('the month shows the count of every status per worker and moves between months', async ({ page }) => {
  const months: string[] = [];
  await mockApi(page, routes({ [`GET ${storePath('/team/recap')}`]: (request: Request) => { months.push(new URL(request.url()).searchParams.get('month') ?? ''); return RECAP; } }));
  await page.goto('/pedagang/tim');
  await page.getByRole('tab', { name: 'Rekap bulan' }).click();
  await expect(page.getByText('Desember 2026')).toBeVisible();
  const dina = page.getByRole('region', { name: 'Rekap Dina' });
  await expect(dina).toContainText('Hadir 2');
  await expect(dina).toContainText('Izin 1');
  await expect(dina).toContainText('Alpa 0');
  await expect(dina).toContainText('Gaji dibayar Rp2.640.000');
  await expect(dina).toContainText('Kasbon diberikan Rp150.000');
  await expect(dina).toContainText('Sisa kasbon Rp100.000');
  await expect(page.getByRole('region', { name: 'Jumlah tim' })).toContainText('Rp2.640.000');
  expect(await smallTargets(page)).toEqual([]);
  await page.getByRole('button', { name: 'Bulan sebelumnya' }).click();
  await expect.poll(() => months).toContain('2026-11');
});

test('the owner adds a worker: checks the name, picks days and an account, then sends it', async ({ page }) => {
  let sent: unknown;
  await mockApi(page, routes({
    [`POST ${storePath('/workers')}`]: (request: Request) => { sent = request.postDataJSON(); return { status: 201, body: worker(id(703), 'Sri Berakun', { task: 'kasir', userId: id(801) }) }; },
  }));
  await page.goto('/pedagang/tim');
  await page.getByRole('tab', { name: 'Pekerja' }).click();
  await expect(page.getByText('Sen sampai Sab').first()).toBeVisible();
  await page.getByRole('button', { name: 'Tambah pekerja' }).click();
  const sheet = page.getByRole('dialog', { name: 'Tambah pekerja' });
  await expect(sheet).toContainText("hanya bisa memakai Kasir bila tugasnya 'kasir'");
  await sheet.getByRole('button', { name: 'Simpan pekerja' }).click();
  await expect(sheet.getByText('Isi nama pekerja, paling sedikit 2 huruf.')).toBeVisible();
  await sheet.getByLabel('Nama pekerja').fill('Sri Berakun');
  await sheet.getByRole('button', { name: 'Kasir', exact: true }).click();
  await sheet.getByRole('button', { name: 'Sab', exact: true }).click();
  await sheet.getByLabel('Akun karyawan').selectOption({ label: 'Sri Karyawan' });
  await sheet.getByRole('button', { name: 'Simpan pekerja' }).click();
  await expect.poll(() => sent).toEqual({ name: 'Sri Berakun', task: 'kasir', workDays: [1, 2, 3, 4, 5], userId: id(801) });
});

test('a full team says so and sends nothing', async ({ page }) => {
  await mockApi(page, routes({
    [`GET ${storePath('/workers')}`]: () => ({ ...WORKERS, limit: 2 }),
  }));
  await page.goto('/pedagang/tim');
  await page.getByRole('tab', { name: 'Pekerja' }).click();
  await expect(page.getByRole('button', { name: 'Tambah pekerja' })).toBeDisabled();
  await expect(page.getByText('Pekerja aktif sudah sampai batas paket Anda (2).')).toBeVisible();
});

test('an owner on Pemula sees the plan hint and no way to write', async ({ page }) => {
  await mockApi(page, routes({ 'GET /v1/me': () => me({ plan: 'pemula' }), [`GET ${storePath('/workers')}`]: () => ({ limit: 0, activeCount: 0, items: [] }),
    [`GET ${storePath('/attendance')}`]: () => ({ ...MONTH, workers: [] }) }));
  await page.goto('/pedagang/tim');
  await expect(page.getByText('Naikkan paket di menu Lainnya')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tambah pekerja' })).toHaveCount(0);
});

const MINE = (record: object | null, days: object[] = []) => apiSchema.myAttendance.parse({
  workerId: DINA, name: 'Sri Berakun', task: 'kasir', today: '2026-12-07', timeZone: 'Asia/Jakarta', todayRecord: record, days,
});
const employee = () => staff(['pesanan.lihat', 'pesanan.proses', 'kasir.transaksi', 'produk.lihat', 'bon.lihat', 'stok.lihat', 'absensi.mandiri']);

test('a worker with an account taps Masuk and then Pulang, and sees the day', async ({ page }) => {
  const posts: string[] = [];
  let record: object | null = null;
  await mockApi(page, merchantRoutes({
    'GET /v1/me': () => employee(),
    [`GET ${storePath('/attendance/me')}`]: () => MINE(record, record ? [record] : []),
    [`POST ${storePath('/attendance/me/clock-in')}`]: () => { posts.push('in'); record = day('2026-12-07', 'hadir', { clockIn: '2026-12-07T00:30:00.000Z', source: 'mandiri' }); return { status: 201, body: record }; },
    [`POST ${storePath('/attendance/me/clock-out')}`]: () => { posts.push('out'); record = { ...(record as object), clockOut: '2026-12-07T09:00:00.000Z' }; return { body: record }; },
  }));
  await page.goto('/pedagang/absen');
  await expect(page.getByRole('heading', { name: 'Absen' })).toBeVisible();
  await expect(page.getByText('Sri Berakun')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pulang' })).toHaveCount(0);
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
  await page.getByRole('button', { name: 'Masuk' }).click();
  await expect(page.getByText('Masuk 07.30')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Masuk' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Pulang' }).click();
  await expect(page.getByText('Pulang 16.00')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pulang' })).toHaveCount(0);
  expect(posts).toEqual(['in', 'out']);
});

test('an employee who is not a worker yet is told to ask the owner', async ({ page }) => {
  await mockApi(page, merchantRoutes({
    'GET /v1/me': () => employee(),
    [`GET ${storePath('/attendance/me')}`]: () => ({ status: 404, body: { error: { code: 'bukan_pekerja', message: 'Anda belum terdaftar sebagai pekerja. Minta pemilik menghubungkan akun Anda.' } } }),
  }));
  await page.goto('/pedagang/absen');
  await expect(page.getByText('Anda belum terdaftar sebagai pekerja. Minta pemilik menghubungkan akun Anda.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Masuk' })).toHaveCount(0);
});

test('Lainnya points the owner to Tim dan absensi, not to Absen', async ({ page }) => {
  await mockApi(page, merchantRoutes());
  await page.goto('/pedagang/lainnya?tab=fitur');
  await expect(page.getByRole('link', { name: /Tim dan absensi/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Absen/ })).toHaveCount(0);
});

test('Lainnya points an employee to Absen, not to Tim dan absensi', async ({ page }) => {
  await mockApi(page, merchantRoutes({ 'GET /v1/me': () => employee() }));
  await page.goto('/pedagang/lainnya?tab=fitur');
  await expect(page.getByRole('link', { name: /^Absen/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Tim dan absensi/ })).toHaveCount(0);
});
