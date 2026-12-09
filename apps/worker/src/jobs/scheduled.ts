import { loggableError, type Database } from '@bakulanku/db';
import { formatRupiah } from '@bakulanku/shared';
import type { WhatsAppSender } from '@bakulanku/wa';
import { sql } from 'drizzle-orm';

export const SCHEDULED_QUEUE = 'scheduled';

/** The log line for a failed task. Database errors carry query values, so they are stripped first (CLAUDE.md rule 10). */
export const describeFailure = (jobId: string | undefined, error: unknown): string =>
  `[${SCHEDULED_QUEUE}] job ${jobId} failed: ${JSON.stringify(loggableError(error), ['type', 'name', 'message', 'code', 'table', 'constraint', 'query', 'stack'])}`;

export interface ScheduledTask {
  /** Cron pattern, evaluated in Asia/Jakarta. */
  pattern: string;
  run: () => Promise<void>;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
/** "2027-03-10" as "10 Mar 2027". */
const longDate = (iso: string): string => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

interface DueReminder { tagihan_id: string; jenis: 'h1' | 'h5'; no_wa: string; nama_toko: string; jumlah: string | number; jatuh_tempo: Date | string }

/** The reminder text. It carries a link to the Langganan page and no account number (PO decision, 9 Dec 2026). */
export function reminderText(row: DueReminder, webUrl: string): string {
  const dueIso = row.jatuh_tempo instanceof Date ? row.jatuh_tempo.toISOString().slice(0, 10) : row.jatuh_tempo.slice(0, 10);
  const link = `${webUrl.replace(/\/+$/, '')}/pedagang/lainnya`;
  const opening = row.jenis === 'h1'
    ? `Halo, tagihan langganan BakulanKu untuk toko ${row.nama_toko} sebesar ${formatRupiah(Number(row.jumlah))} sudah lewat jatuh tempo (${longDate(dueIso)}).`
    : `Halo, tagihan langganan BakulanKu untuk toko ${row.nama_toko} sebesar ${formatRupiah(Number(row.jumlah))} masih belum kami terima, padahal jatuh tempo sudah lewat sejak ${longDate(dueIso)}.`;
  return `${opening} Rincian dan tujuan transfernya ada di halaman Langganan: ${link}\n\nAbaikan pesan ini kalau Anda sudah transfer, kami akan mengonfirmasinya.`;
}

export interface ScheduledDeps {
  sender: WhatsAppSender;
  webUrl: string;
  now?: () => Date;
}

/** Tasks are registered here as features arrive (billing reminders, trial expiry). */
export const scheduledTasks = (db: Database, deps: ScheduledDeps, log: (line: string) => void = console.log): Record<string, ScheduledTask> => ({
  bersihkan_data: {
    pattern: '30 2 * * *',
    // The database function holds the retention periods; only counts come back, never the data.
    run: async () => {
      const [row] = (await db.execute(sql`select bersihkan_data_kedaluwarsa() as hasil`)).rows;
      const { sesi, pendaftaran } = row!.hasil as { sesi: number; pendaftaran: number };
      log(`Data lama dibersihkan: ${sesi} sesi, ${pendaftaran} pendaftaran`);
    },
  },
  ingatkan_tagihan: {
    pattern: '0 9 * * *',
    // The database decides who is due (unpaid invoices, day 1 to 4 and 5 to 9 after the due date, not yet reminded). Each
    // message goes through the platform session with a fixed key, so a repeat after a crash between sending and
    // recording is dropped by the provider. Only counts are logged: rows hold phone numbers.
    run: async () => {
      const now = (deps.now ?? (() => new Date()))();
      const due = (await db.execute(sql`select * from tagihan_perlu_diingatkan(${now.toISOString()}::timestamptz)`)).rows as unknown as DueReminder[];
      let sent = 0;
      let failed = 0;
      for (const row of due) {
        try {
          await deps.sender.sendText({ to: row.no_wa, text: reminderText(row, deps.webUrl), idempotencyKey: `tagihan-${row.tagihan_id}-${row.jenis}` });
          await db.execute(sql`select tandai_pengingat(${row.tagihan_id}::uuid, ${row.jenis})`);
          sent += 1;
        } catch {
          // Not recorded, so tomorrow's run tries again while the window lasts. The error is not logged: it may carry the number.
          failed += 1;
        }
      }
      log(`Pengingat tagihan: ${sent} terkirim, ${failed} gagal`);
    },
  },
});
