import { CheckCircle2, KeyRound, UserCheck, XCircle } from 'lucide-react';
import { AdminStatCard } from '@/components/admin/stat-card';
import { formatTime } from './labels';
import { type SummaryData } from './registration-queue-shared';

/** Four counters of the queue: to check, waiting for the code, approved today, rejected today. */
export function RegistrationStatCards({ stats }: { stats: NonNullable<SummaryData['registrations']> }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <AdminStatCard
        icon={UserCheck}
        label="Perlu diperiksa"
        value={stats.waiting}
        hint={stats.oldestWaitingAt ? `Tertua ${formatTime(stats.oldestWaitingAt)}` : 'Antrean kosong'}
        tone={stats.waiting > 0 ? 'warning' : 'success'}
      />
      <AdminStatCard
        icon={KeyRound}
        label="Belum isi kode"
        value={stats.waitingForCode}
        hint="Menunggu verifikasi WhatsApp"
        tone="neutral"
      />
      <AdminStatCard
        icon={CheckCircle2}
        label="Disetujui hari ini"
        value={stats.decidedToday.approved}
        hint="Lapak siap berjualan"
        tone="success"
      />
      <AdminStatCard
        icon={XCircle}
        label="Ditolak hari ini"
        value={stats.decidedToday.rejected}
        hint="Tidak memenuhi syarat"
        tone="primary"
      />
    </div>
  );
}
