'use client';

import { Button } from '@/components/ui/button';
import type { Registration } from './registration-queue';

type Status = Registration['status'];

export function RegistrationSheetFooter({ status, rejecting, busy, formId, onClose, onSwitch }: {
  status: Status;
  rejecting: boolean;
  busy: boolean;
  formId: string;
  onClose: () => void;
  onSwitch: (rejecting: boolean) => void;
}) {
  return (
    status === 'menunggu_verifikasi' ? (
      rejecting ? (
        <div className="grid w-full grid-cols-2 gap-2.5">
          <Button type="button" variant="outline" disabled={busy} onClick={() => onSwitch(false)}>
            Batal
          </Button>
          <Button type="submit" form={formId} variant="destructive" loading={busy}>
            Kirim penolakan
          </Button>
        </div>
      ) : (
        <div className="grid w-full grid-cols-2 gap-2.5">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onSwitch(true)}
            className="border-border text-destructive hover:bg-primary-soft/40"
          >
            Tolak
          </Button>
          <Button type="submit" form={formId} variant="success" loading={busy}>
            Setujui lapak
          </Button>
        </div>
      )
    ) : status === 'menunggu_otp' ? (
      rejecting ? (
        <div className="grid w-full grid-cols-2 gap-2.5">
          <Button type="button" variant="outline" disabled={busy} onClick={() => onSwitch(false)}>
            Kembali
          </Button>
          <Button type="submit" form={formId} variant="destructive" loading={busy}>
            Batalkan pendaftaran
          </Button>
        </div>
      ) : (
        <div className="grid w-full grid-cols-2 gap-2.5">
          <Button type="button" variant="outline" onClick={onClose}>
            Tutup
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => onSwitch(true)}
            className="border-border text-destructive hover:bg-primary-soft/40"
          >
            Batalkan
          </Button>
        </div>
      )
    ) : (
      <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={onClose}>
        Tutup
      </Button>
    )
  );
}
