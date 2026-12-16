import { describe, expect, it } from 'vitest';
import { refusalFor } from '../src/db-errors';

describe('refusalFor', () => {
  it('answers a reused debt-note key like the sequential case (409 kunci_dipakai), not a server error', () => {
    const error = Object.assign(new Error('duplicate key value violates unique constraint "piutang_idempotensi"'), {
      code: '23505', constraint: 'piutang_idempotensi',
    });
    expect(refusalFor(error)).toMatchObject({ status: 409, code: 'kunci_dipakai' });
  });
});
