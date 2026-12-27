import { CircleCheck, Clock, Info } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { Status } from './sign-up-session';

export type Heading = 'h2' | 'h3';

function Result({ as: Title, icon, title, children }: { as: Heading; icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col items-center gap-3 py-8 text-center">
      {icon}
      <Title className="text-xl font-extrabold">{title}</Title>
      {children}
    </Card>
  );
}

/** Shown when the number already has a registration under review. */
export function TakenResult({ heading, message, onRestart }: { heading: Heading; message: string; onRestart: () => void }) {
  return (
    <Result as={heading} icon={<Info aria-hidden className="size-10 text-primary-strong" />} title="Pendaftaran Anda sedang diperiksa">
      <p>{message}</p>
      <Button variant="outline" onClick={onRestart}>Daftar dengan nomor lain</Button>
    </Result>
  );
}

/** Final step: approved, rejected or waiting for the admin. */
export function StatusResult({ heading, registration, checking, checkError, onCheck, onRestart }: {
  heading: Heading;
  registration: Status;
  checking: boolean;
  checkError: string | undefined;
  onCheck: () => void;
  onRestart: () => void;
}) {
  const { status, storeName, rejectionReason } = registration;
  if (status === 'disetujui') {
    return (
      <Result as={heading} icon={<CircleCheck aria-hidden className="size-10 text-success" />} title="Lapak Anda sudah disetujui">
        <p><strong>{storeName}</strong> siap dipakai. Masuk dengan nomor WhatsApp yang Anda daftarkan.</p>
        <Button asChild size="lg"><Link href="/masuk">Masuk</Link></Button>
      </Result>
    );
  }
  if (status === 'ditolak') {
    return (
      <Result as={heading} icon={<Info aria-hidden className="size-10 text-destructive" />} title="Pendaftaran belum disetujui">
        <p><strong>{storeName}</strong> belum bisa kami setujui.</p>
        {rejectionReason && <p className="break-words">Alasan: {rejectionReason}</p>}
        <Button size="lg" onClick={onRestart}>Daftar lagi</Button>
      </Result>
    );
  }
  return (
    <Result as={heading} icon={<Clock aria-hidden className="size-10 text-primary-strong" />} title="Menunggu verifikasi">
      <p>
        Terima kasih. Admin memeriksa pendaftaran <strong>{storeName}</strong> paling lama 1&nbsp;×&nbsp;24&nbsp;jam. Kabarnya kami kirim
        lewat WhatsApp.
      </p>
      <p role="alert" className="font-semibold text-destructive empty:hidden">{checkError}</p>
      <Button variant="outline" loading={checking} onClick={onCheck}>Cek status</Button>
      <Button variant="ghost" onClick={onRestart}>Daftarkan lapak lain</Button>
    </Result>
  );
}
