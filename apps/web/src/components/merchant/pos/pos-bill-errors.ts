import { ApiError } from '@/lib/api';

/** The server says the bill moved on (closed, a line cancelled elsewhere, key taken): the list must be reloaded. */
export function needsReload(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    (err.code === 'kunci_dipakai' ||
      err.code === 'bill_sudah_ditutup' ||
      err.code === 'baris_sudah_dibatalkan' ||
      err.code === 'baris_tidak_ada')
  );
}
