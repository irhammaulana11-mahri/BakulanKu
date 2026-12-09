import type { ResponseOf } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { GOODS_LABELS } from '@/lib/goods';

type Registration = ResponseOf<'listRegistrations'>['items'][number];
type Tone = 'warning' | 'neutral' | 'success' | 'outline';

interface Props {
  items: Registration[];
  statusLabels: Record<Registration['status'], string>;
  formatTime: (iso: string) => string;
  onSelect: (item: Registration) => void;
}

const TONES: Record<Registration['status'], Tone> = {
  menunggu_verifikasi: 'warning', menunggu_otp: 'neutral', disetujui: 'success', ditolak: 'outline',
};

/** The wide-screen form of the registration queue. The phone number stays in the detail, not in the table. */
export function RegistrationTable({ items, statusLabels, formatTime, onSelect }: Props) {
  const head = 'px-4 py-3 text-sm font-semibold text-muted-foreground';
  return (
    <div className="mt-4 overflow-x-auto rounded-lg border bg-card">
      <table className="w-full text-left">
        <caption className="sr-only">Pendaftaran pedagang</caption>
        <thead className="border-b">
          <tr>
            <th scope="col" className={head}>Toko</th>
            <th scope="col" className={head}>Pendaftar</th>
            <th scope="col" className={head}>Pasar</th>
            <th scope="col" className={head}>Dagangan</th>
            <th scope="col" className={head}>Status</th>
            <th scope="col" className={head}>Daftar</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {items.map((item) => (
            <tr key={item.id} className="hover:bg-accent">
              <td className="px-2 py-1">
                <button
                  type="button"
                  onClick={() => onSelect(item)}
                  className="min-h-12 w-full rounded-md px-2 text-left font-bold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {item.storeName}
                </button>
              </td>
              <td className="px-4 py-2">{item.name}</td>
              <td className="px-4 py-2">{item.marketName}</td>
              <td className="px-4 py-2">{GOODS_LABELS[item.goodsCategory]}</td>
              <td className="px-4 py-2 whitespace-nowrap"><Badge tone={TONES[item.status]}>{statusLabels[item.status]}</Badge></td>
              <td className="px-4 py-2 text-sm text-muted-foreground">{formatTime(item.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
