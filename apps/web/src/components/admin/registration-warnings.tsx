import { CircleAlert } from 'lucide-react';
import type { ResponseOf } from '@/lib/api';
import { cn } from '@/lib/utils';

type Warning = ResponseOf<'listRegistrations'>['items'][number]['warnings'][number];

function warningText(warning: Warning): string {
  switch (warning.code) {
    case 'nama_toko_mirip':
      return warning.detail
        ? `Nama toko mirip dengan "${warning.detail}". Cek apakah ini lapak yang sama.`
        : 'Nama toko mirip dengan toko lain. Cek apakah ini lapak yang sama.';
    case 'nomor_pernah_ditolak':
      return 'Nomor ini pernah ditolak sebelumnya.';
    case 'nomor_mirip':
      return 'Nomor ini mirip dengan nomor lain yang sudah terdaftar.';
    case 'perangkat_sama':
      return 'Beberapa pendaftaran datang dari tempat yang sama dalam 24 jam.';
    case 'tanpa_titik_lokasi':
      return 'Pendaftar tidak mengirim titik di peta.';
  }
}

/**
 * Hint-only warning block for a merchant registration.
 * Uses `span` elements so it stays valid inside `<button>` cards as well as table cells.
 */
export function RegistrationWarnings({ warnings, className }: { warnings: Warning[]; className?: string }) {
  if (warnings.length === 0) return null;

  return (
    <span
      className={cn(
        'block w-full space-y-1.5 rounded-xl bg-primary-soft px-3 py-2 text-left text-xs font-medium text-primary-strong',
        className,
      )}
    >
      {warnings.map((warning, index) => (
        <span key={`${warning.code}-${index}`} className="flex items-start gap-2">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 flex-1 break-words">{warningText(warning)}</span>
        </span>
      ))}
    </span>
  );
}
