/** The contract of the team routes (workers and attendance): who may call them, on which plan, and what the bodies accept. */
import { apiSchema as s } from '@bakulanku/shared';
import { describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';

const M = '/v1/merchant/stores/:storeId';
const route = (method: string, url: string) => contract.find((r) => r.method === method && r.url === `${M}${url}`);

describe('the team routes', () => {
  it.each([
    ['GET', '/workers', 'tim.kelola', undefined],
    ['POST', '/workers', 'tim.kelola', 'workforce'],
    ['PATCH', '/workers/:workerId', 'tim.kelola', 'workforce'],
    ['GET', '/attendance', 'tim.kelola', undefined],
    ['PUT', '/workers/:workerId/attendance/:date', 'tim.kelola', 'workforce'],
    ['GET', '/attendance/me', 'absensi.mandiri', undefined],
    ['POST', '/attendance/me/clock-in', 'absensi.mandiri', 'workforce'],
    ['POST', '/attendance/me/clock-out', 'absensi.mandiri', 'workforce'],
  ] as const)('%s %s needs %s and the feature %s', (method, url, permission, feature) => {
    const found = route(method, url);
    expect(found, `${method} ${url} is declared`).toBeDefined();
    expect(found!.auth).toBe('session');
    expect(found!.permission).toBe(permission);
    expect(found!.feature).toBe(feature);
  });

  it('keeps reading open after the plan falls back, and puts every write behind the feature', () => {
    for (const r of contract.filter((x) => x.url.startsWith(`${M}/workers`) || x.url.startsWith(`${M}/attendance`))) {
      if (r.method === 'GET') expect(r.feature, `${r.method} ${r.url}`).toBeUndefined();
      else expect(r.feature, `${r.method} ${r.url}`).toBe('workforce');
    }
  });
});

describe('what a worker body accepts', () => {
  const ok = { name: 'Sri Wahyuni', task: 'kasir', workDays: [1, 2, 3, 4, 5, 6] };
  it('takes a name, a task and working days, and fills in a helper working Monday to Saturday', () => {
    expect(s.workerBody.parse(ok)).toEqual(ok);
    expect(s.workerBody.parse({ name: 'Tono' })).toEqual({ name: 'Tono', task: 'helper', workDays: [1, 2, 3, 4, 5, 6] });
  });
  it.each([
    ['a name of one letter', { ...ok, name: 'S' }],
    ['no working day', { ...ok, workDays: [] }],
    ['a day that is not 1 to 7', { ...ok, workDays: [0, 1] }],
    ['the same day twice', { ...ok, workDays: [1, 1] }],
    ['a task of 41 letters', { ...ok, task: 'x'.repeat(41) }],
    ['a field it does not know', { ...ok, salary: 1 }],
  ])('refuses %s', (_label, body) => {
    expect(s.workerBody.safeParse(body).success).toBe(false);
  });
  it('takes a change of one field, can release the account with null, and refuses an empty change', () => {
    expect(s.workerPatchBody.safeParse({ active: false }).success).toBe(true);
    expect(s.workerPatchBody.safeParse({ userId: null }).success).toBe(true);
    expect(s.workerPatchBody.safeParse({}).success).toBe(false);
  });
});

describe('what an attendance body and query accept', () => {
  it('takes a known status with optional times and note', () => {
    expect(s.attendanceBody.safeParse({ status: 'hadir', clockIn: '2026-12-24T00:30:00Z', note: 'Datang pagi' }).success).toBe(true);
    expect(s.attendanceBody.safeParse({ status: 'izin' }).success).toBe(true);
  });
  it.each([['an unknown status', { status: 'cuti' }], ['a note over 200 letters', { status: 'izin', note: 'x'.repeat(201) }], ['a time that is not a time', { status: 'hadir', clockIn: 'pagi' }]])('refuses %s', (_l, body) => {
    expect(s.attendanceBody.safeParse(body).success).toBe(false);
  });
  it('takes a month as YYYY-MM only', () => {
    expect(s.attendanceQuery.safeParse({ month: '2026-12' }).success).toBe(true);
    for (const month of ['2026-13', '2026-1', '2026-12-01', 'Desember']) expect(s.attendanceQuery.safeParse({ month }).success, month).toBe(false);
  });
});
