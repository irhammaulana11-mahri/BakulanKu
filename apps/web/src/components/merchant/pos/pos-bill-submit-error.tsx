'use client';

import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';
import { billErrorMessage } from '@/lib/pos/bill';

/** The error of a failed save, with a way to reload the bills when the list on screen is out of date. */
export function PosBillSubmitError({ error, onReload }: { error: unknown; onReload: () => void }) {
  return (
    <div className="space-y-2">
      <FormError message={billErrorMessage(error)} />
      {error instanceof ApiError &&
        (error.code === 'kunci_dipakai' || error.code === 'bill_sudah_ditutup') && (
          <Button type="button" variant="outline" onClick={onReload}>
            Muat ulang daftar bill
          </Button>
        )}
    </div>
  );
}
