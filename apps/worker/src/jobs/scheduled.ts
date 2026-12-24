import { loggableError, type Database } from '@bakulanku/db';
import {
  formatRupiah, lowStockDigestMessage, orderLapsedMessage, storeDeactivatedMessage, STORE_INACTIVE_DAYS, UNCONFIRMED_ORDER_MINUTES, UNPAID_ORDER_HOURS,
} from '@bakulanku/shared';
import type { WhatsAppSender } from '@bakulanku/wa';
import { sql } from 'drizzle-orm';
import { failureReason, handleNotification, isGatewayFault, type NotificationResult } from './notification';
import type { StoreSenders } from '../store-sender';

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

interface DueReminder { tagihan_id: string; jenis: 'h1' | 'h5'; no_wa: string; nama_toko: string; jumlah: string | number; jatuh_tempo: string }

/** The reminder text. It carries a link to the Langganan page and no account number (PO decision, 9 Dec 2026). */
export function reminderText(row: DueReminder, webUrl: string): string {
  const dueIso = row.jatuh_tempo;
  const link = `${webUrl.replace(/\/+$/, '')}/pedagang/lainnya`;
  const opening = row.jenis === 'h1'
    ? `Halo, tagihan langganan BakulanKu untuk toko ${row.nama_toko} sebesar ${formatRupiah(Number(row.jumlah))} sudah lewat jatuh tempo (${longDate(dueIso)}).`
    : `Halo, tagihan langganan BakulanKu untuk toko ${row.nama_toko} sebesar ${formatRupiah(Number(row.jumlah))} masih belum kami terima, padahal jatuh tempo sudah lewat sejak ${longDate(dueIso)}.`;
  return `${opening} Rincian dan tujuan transfernya ada di halaman Langganan: ${link}\n\nAbaikan pesan ini kalau Anda sudah transfer, kami akan mengonfirmasinya.`;
}

interface DueBon { toko_id: string; pelanggan_id: string; siklus_mulai: string; urutan: number; nama_pelanggan: string; no_wa: string; nama_toko: string; saldo: string | number }

/** The reminder a customer gets for an open bon. Plain and polite; it never names a link or an account. */
export function bonReminderText(row: Pick<DueBon, 'urutan' | 'nama_pelanggan' | 'nama_toko' | 'saldo'>): string {
  const owed = formatRupiah(Number(row.saldo));
  const opening = row.urutan === 1
    ? `Halo ${row.nama_pelanggan}, ini pengingat dari ${row.nama_toko}: bon Anda masih ${owed}.`
    : `Halo ${row.nama_pelanggan}, bon Anda di ${row.nama_toko} masih ${owed}.`;
  const closing = row.urutan === 3 ? 'Ini pengingat terakhir dari kami. Mohon dilunasi saat ke lapak ya.' : 'Mohon dilunasi saat ke lapak ya.';
  return `${opening} ${closing}\n\nAbaikan pesan ini kalau Anda sudah membayar. Terima kasih.`;
}

interface DueStockNote {
  toko_id: string; nama_toko: string; no_wa_pemilik: string; hari: string; jumlah_habis: number; jumlah_menipis: number;
  barang: { nama: string; satuan: string; level: 'habis' | 'menipis'; stok: string; minimum: string | null }[];
}

export interface ScheduledDeps {
  sender: WhatsAppSender;
  /** The stores' own sessions: a bon reminder leaves from the store's number when it has a working one. */
  stores?: StoreSenders;
  webUrl: string;
  now?: () => Date;
  /** Told how each message sent from here ended, so the admin sees the gateway even when the queue is quiet. */
  report?: (result: NotificationResult) => Promise<void>;
}

/** Tasks are registered here as features arrive (billing reminders, trial expiry). */
export const scheduledTasks = (db: Database, deps: ScheduledDeps, log: (line: string) => void = console.log): Record<string, ScheduledTask> => {
  /** A failure of the report is not worth a lost reminder. */
  const note = (error?: unknown, storeId?: string, kind = 'status') => {
    void deps.report?.({
      ok: error === undefined, gatewayFault: error === undefined || isGatewayFault(error), final: true,
      ...(error === undefined ? {} : { kind, storeId, reason: failureReason(error) }),
    }).catch(() => {});
  };
  return {
  bersihkan_data: {
    pattern: '30 2 * * *',
    // The database function holds the retention periods; only counts come back, never the data.
    run: async () => {
      const [row] = (await db.execute(sql`select bersihkan_data_kedaluwarsa() as hasil`)).rows;
      const { sesi, pendaftaran } = row!.hasil as { sesi: number; pendaftaran: number };
      log(`Data lama dibersihkan: ${sesi} sesi, ${pendaftaran} pendaftaran`);
    },
  },
  batalkan_pesanan_kedaluwarsa: {
    pattern: '*/10 * * * *',
    // The database cancels what nobody confirmed or paid for and returns who to tell. A number never reaches the log, only counts.
    run: async () => {
      const now = (deps.now ?? (() => new Date()))();
      const rows = (await db.execute(sql`select * from batalkan_pesanan_kedaluwarsa(${now.toISOString()}::timestamptz,
        make_interval(mins => ${UNCONFIRMED_ORDER_MINUTES}), make_interval(hours => ${UNPAID_ORDER_HOURS}))`)).rows as unknown as
        { toko_id: string; no_wa: string; kode: string; nama_toko: string; sebab: 'belum_konfirmasi' | 'belum_bayar' }[];
      let told = 0;
      let failed = 0;
      for (const row of rows) {
        try {
          const text = orderLapsedMessage({ storeName: row.nama_toko, orderNumber: row.kode, cause: row.sebab });
          await handleNotification({ to: row.no_wa, text, storeId: row.toko_id }, deps.sender, `lapsed-${row.kode}`, deps.stores);
          told += 1;
          note();
        } catch (error) {
          failed += 1;
          note(error, row.toko_id, 'pesanan');
        }
      }
      if (rows.length) log(`Pesanan kedaluwarsa dibatalkan: ${rows.length}, pembeli dikabari ${told}, gagal ${failed}`);
    },
  },
  ingatkan_bon: {
    pattern: '0 10 * * *',
    // The database decides who is due (open bon, reminders on, a number, under 3 sent this cycle, 3 days since the last).
    // The result of each try is recorded, a failure included, so a broken number is not tried every day. Only counts are
    // logged: rows hold names and numbers.
    run: async () => {
      const now = (deps.now ?? (() => new Date()))();
      // The cycle start travels as text: a JavaScript date would drop the microseconds the database keys on.
      const due = (await db.execute(sql`select toko_id, pelanggan_id, siklus_mulai::text as siklus_mulai, urutan, nama_pelanggan, no_wa, nama_toko, saldo
        from bon_perlu_diingatkan(${now.toISOString()}::timestamptz)`)).rows as unknown as DueBon[];
      let sent = 0;
      let failed = 0;
      let unrecorded = 0;
      const causes = new Set<string>();
      for (const row of due) {
        let outcome: 'terkirim' | 'gagal' = 'terkirim';
        try {
          const key = `bon-${row.pelanggan_id}-${row.siklus_mulai}-${row.urutan}`;
          await handleNotification({ to: row.no_wa, text: bonReminderText(row), storeId: row.toko_id }, deps.sender, key, deps.stores);
          sent += 1;
          note();
        } catch (error) {
          note(error, row.toko_id);
          outcome = 'gagal';
          failed += 1;
          causes.add(error instanceof Error ? error.name : 'Error');
        }
        try {
          await db.execute(sql`select tandai_pengingat_bon(${row.toko_id}::uuid, ${row.pelanggan_id}::uuid, ${row.siklus_mulai}::timestamptz, ${row.urutan}::int, ${outcome}, ${now.toISOString()}::timestamptz)`);
        } catch (error) {
          // A sent message that was not recorded goes again tomorrow; the fixed key lets the provider drop the repeat.
          unrecorded += 1;
          causes.add(error instanceof Error ? error.name : 'Error');
        }
      }
      const extra = (unrecorded ? `, ${unrecorded} belum tercatat` : '') + (causes.size ? ` (${[...causes].join(', ')})` : '');
      log(`Pengingat bon: ${sent} terkirim, ${failed} gagal${extra}`);
    },
  },
  ringkasan_stok_menipis: {
    pattern: '0 * * * *',
    // Every hour, so each stall gets its note in its own morning: the database decides who is due (the owner turned it on, the stall's
    // local time is 08:00 or later, not yet tried that day, something is empty or low). A failure uses up the day, like a bon reminder,
    // so a broken number is not tried every hour. Only counts are logged: the rows hold a number and the goods.
    run: async () => {
      const now = (deps.now ?? (() => new Date()))();
      const due = (await db.execute(sql`select toko_id, nama_toko, no_wa_pemilik, hari::text as hari, jumlah_habis, jumlah_menipis, barang
        from stok_menipis_perlu_dikabari(${now.toISOString()}::timestamptz)`)).rows as unknown as DueStockNote[];
      const link = `${deps.webUrl.replace(/\/+$/, '')}/pedagang/produk?stok=perhatian`;
      let sent = 0;
      let failed = 0;
      let unrecorded = 0;
      const causes = new Set<string>();
      for (const row of due) {
        try {
          const text = lowStockDigestMessage({
            storeName: row.nama_toko, emptyCount: row.jumlah_habis, lowCount: row.jumlah_menipis, link,
            items: row.barang.map((b) => ({ name: b.nama, unit: b.satuan, level: b.level, onHand: b.stok, minimum: b.minimum })),
          });
          await handleNotification({ to: row.no_wa_pemilik, text, storeId: row.toko_id }, deps.sender, `stok-${row.toko_id}-${row.hari}`, deps.stores);
          sent += 1;
          note();
        } catch (error) {
          failed += 1;
          note(error, row.toko_id, 'stok');
          causes.add(error instanceof Error ? error.name : 'Error');
        }
        try {
          await db.execute(sql`select tandai_ringkasan_stok(${row.toko_id}::uuid, ${row.hari}::date)`);
        } catch (error) {
          // A sent note that was not recorded goes again next hour; the fixed key lets the provider drop the repeat.
          unrecorded += 1;
          causes.add(error instanceof Error ? error.name : 'Error');
        }
      }
      if (due.length) log(`Ringkasan stok menipis: ${sent} terkirim, ${failed} gagal${unrecorded ? `, ${unrecorded} belum tercatat` : ''}${causes.size ? ` (${[...causes].join(', ')})` : ''}`);
    },
  },
  nonaktifkan_toko_pasif: {
    pattern: '0 4 * * *',
    // The database decides who is pasif (status aktif, no completed order in STORE_INACTIVE_DAYS, or none ever since
    // it was created), turns them off and writes the audit row itself. Only the owner's number and the store name
    // come back, to tell them; only counts are logged.
    run: async () => {
      const now = (deps.now ?? (() => new Date()))();
      const rows = (await db.execute(sql`select * from nonaktifkan_toko_pasif(make_interval(days => ${STORE_INACTIVE_DAYS}), ${now.toISOString()}::timestamptz)`))
        .rows as unknown as { toko_id: string; nama_toko: string; no_wa_pemilik: string }[];
      let told = 0;
      let failed = 0;
      for (const row of rows) {
        try {
          const text = storeDeactivatedMessage({
            storeName: row.nama_toko, reason: `Tidak ada transaksi selesai dalam ${STORE_INACTIVE_DAYS} hari terakhir`, byAdmin: false,
          });
          await handleNotification({ to: row.no_wa_pemilik, text, storeId: row.toko_id }, deps.sender, `toko-nonaktif-${row.toko_id}`, deps.stores);
          told += 1;
          note();
        } catch (error) {
          failed += 1;
          note(error, row.toko_id, 'toko');
        }
      }
      if (rows.length) log(`Toko nonaktif otomatis: ${rows.length}, pemilik dikabari ${told}, gagal ${failed}`);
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
      let unrecorded = 0;
      const causes = new Set<string>();
      for (const row of due) {
        try {
          await deps.sender.sendText({ to: row.no_wa, text: reminderText(row, deps.webUrl), idempotencyKey: `tagihan-${row.tagihan_id}-${row.jenis}` });
        } catch (error) {
          note(error);
          // Not recorded, so tomorrow's run tries again while the window lasts. Only the error's class is logged: its
          // message may carry the number.
          failed += 1;
          causes.add(error instanceof Error ? error.name : 'Error');
          continue;
        }
        sent += 1;
        note();
        try {
          await db.execute(sql`select tandai_pengingat(${row.tagihan_id}::uuid, ${row.jenis})`);
        } catch (error) {
          // The message went out; the fixed key keeps a repeat from reaching the owner twice.
          unrecorded += 1;
          causes.add(error instanceof Error ? error.name : 'Error');
        }
      }
      const extra = (unrecorded ? `, ${unrecorded} belum tercatat` : '') + (causes.size ? ` (${[...causes].join(', ')})` : '');
      log(`Pengingat tagihan: ${sent} terkirim, ${failed} gagal${extra}`);
    },
  },
};
};
