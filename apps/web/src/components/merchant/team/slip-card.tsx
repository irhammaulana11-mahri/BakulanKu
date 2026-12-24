import { formatRupiah } from '@bakulanku/shared';
import { Badge } from '@/components/ui/badge';
import { LINE_KIND_LABEL } from '@/lib/payroll';
import type { apiSchema } from '@bakulanku/shared';
import type { z } from 'zod';

type Slip = z.infer<typeof apiSchema.payslip>;
const TAKES_AWAY = new Set(['potongan_absen', 'potongan', 'kasbon']);

/** A payslip, line by line, ending in what is paid. The same card shows a preview, a paid slip and a cancelled one. */
export function SlipCard({ slip, label = 'Slip gaji' }: { slip: Slip; label?: string }) {
  const { counts } = slip;
  return (
    <section aria-label={label} className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-base font-extrabold">{slip.name}</p>
        {slip.status === 'dibayar' ? <Badge tone="success">Sudah dibayar</Badge> : null}
        {slip.status === 'dibatalkan' ? <Badge tone="warning">Dibatalkan</Badge> : null}
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">
        Hadir {counts.hadir} · Izin {counts.izin} · Sakit {counts.sakit} · Alpa {counts.alpa} · dari {counts.scheduled} hari kerja
      </p>
      <ul className="divide-y text-sm">
        {slip.lines.map((line, index) => (
          <li key={`${line.kind}-${line.label}-${index}`} className="flex items-baseline justify-between gap-3 py-2">
            <span className="min-w-0">{line.kind === 'bonus' || line.kind === 'lembur' || line.kind === 'potongan' ? `${LINE_KIND_LABEL[line.kind]}: ${line.label}` : line.label}</span>
            <span className="shrink-0 font-semibold tabular-nums">{TAKES_AWAY.has(line.kind) ? '-' : ''}{formatRupiah(line.amount)}</span>
          </li>
        ))}
      </ul>
      {slip.warnings.map((warning) => (
        <p key={warning} className="rounded-lg bg-primary-soft px-3 py-2 text-sm font-semibold text-primary-strong">{warning}. Hari itu tidak dipotong. Isi absensinya dulu bila perlu.</p>
      ))}
      <p className="flex items-baseline justify-between gap-3 border-t pt-3 text-base font-extrabold">
        <span>Total dibayar</span>
        <span className="tabular-nums">{formatRupiah(slip.total)}</span>
      </p>
    </section>
  );
}
