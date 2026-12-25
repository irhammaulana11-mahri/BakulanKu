'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { setSessionEndedHandler } from '@/lib/api/client';

/**
 * Shown when the server no longer knows the session while the person is working (idle limit, maximum age, signed out
 * elsewhere). Nothing is thrown away: closing the sheet leaves the screen and whatever was typed as it was; the failed
 * action is not repeated by itself. Signing in again goes through the normal login and comes back to this page.
 */
export function SessionEndedProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [replaced, setReplaced] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    setSessionEndedHandler((why) => { setReplaced(why.replaced); setOpen(true); });
    return () => setSessionEndedHandler(undefined);
  }, []);

  return (
    <>
      {children}
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={replaced ? 'Akun Anda masuk di perangkat lain' : 'Sesi Anda sudah berakhir'}
        description={replaced
          ? 'Akun ini hanya bisa dipakai di satu perangkat. Aksi tadi belum tersimpan.'
          : 'Demi keamanan, Anda keluar otomatis bila lama tidak dipakai. Aksi tadi belum tersimpan.'}
        footer={(
          <>
            <Button asChild size="lg"><Link href={`/masuk?next=${encodeURIComponent(pathname)}`}>Masuk lagi</Link></Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>Tutup dulu</Button>
          </>
        )}
      >
        <p>Isian di layar tidak dihapus selama Anda tidak meninggalkan halaman ini. Masuk lagi untuk melanjutkan.</p>
      </Sheet>
    </>
  );
}
