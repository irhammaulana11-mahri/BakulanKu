export const PAYMENT_METHODS = ['bayar_saat_ambil', 'qris'] as const;
/** How money was actually received. */
export const PAYMENT_CHANNELS = ['tunai', 'qris_di_lapak', 'qris_online', 'transfer'] as const;
export const PAYMENT_STATUSES = ['menunggu', 'lunas', 'gagal', 'kedaluwarsa'] as const;
export const ORDER_SOURCES = ['web', 'whatsapp', 'aplikasi', 'kasir'] as const;
export const ORDER_ITEM_STATUSES = ['tersedia', 'habis', 'diganti', 'dibatalkan'] as const;
/** The buyer's answer on a substitute line. */
export const SUBSTITUTE_ANSWERS = ['menunggu', 'disetujui', 'ditolak'] as const;
export const EXPENSE_CATEGORIES = ['kulakan', 'transport', 'retribusi', 'sewa_lapak', 'listrik_air', 'kemasan', 'perawatan', 'pulsa_internet', 'lainnya', 'gaji'] as const;
/** What an owner may pick when writing an expense by hand: `gaji` is written only by payslips and advances. */
export const MANUAL_EXPENSE_CATEGORIES = ['kulakan', 'transport', 'retribusi', 'sewa_lapak', 'listrik_air', 'kemasan', 'perawatan', 'pulsa_internet', 'lainnya'] as const;
export const PAY_KINDS = ['harian', 'mingguan', 'bulanan', 'bagi_hasil'] as const;
export const PAYSLIP_STATUSES = ['dibayar', 'dibatalkan'] as const;
export const PAYSLIP_LINE_KINDS = ['bonus', 'lembur', 'potongan'] as const;
/** Where the money for an expense came from: the drawer (`tunai`) or a transfer or QRIS (`non_tunai`). Only the first one empties the drawer. */
export const EXPENSE_CHANNELS = ['tunai', 'non_tunai'] as const;
export const SHIFT_STATUSES = ['buka', 'tutup'] as const;
export const CASH_DIRECTIONS = ['masuk', 'keluar'] as const;
export const CASH_SOURCES = ['pesanan', 'kasir', 'pengeluaran', 'bayar_bon', 'koreksi'] as const;
/** What a product photo may be: the app shrinks it on the phone, the server refuses anything else (bytes, not only the name). */
export const PRODUCT_PHOTO_TYPES = ['image/jpeg', 'image/webp'] as const;
export const PRODUCT_PHOTO_MAX_BYTES = 400 * 1024;
export const STORE_STATUSES = ['aktif', 'nonaktif'] as const;
/** Same values as the `kategori_audit` and `hasil_audit` enums in the database. */
export const AUDIT_CATEGORIES = ['akun', 'keuangan', 'akses_support', 'tagihan', 'pengaturan'] as const;
export const AUDIT_RESULTS = ['berhasil', 'ditolak'] as const;
export const REGISTRATION_STATUSES = ['menunggu_otp', 'menunggu_verifikasi', 'disetujui', 'ditolak'] as const;
/** The kind of goods a store sells, in the order the forms list them ("lainnya" last). Same values as the `jenis_dagangan` enum in the database. */
export const GOODS_CATEGORIES = [
  'sayur_buah', 'daging_ikan', 'sembako', 'bumbu_rempah', 'makanan_minuman', 'jajanan_kue', 'kelontong', 'pakaian_kain',
  'elektronik_aksesori', 'perabot_rumah', 'tanaman_bunga', 'jasa_laundry', 'lainnya',
] as const;
/** What a worker's day can be, and who wrote it down. */
export const ATTENDANCE_STATUSES = ['hadir', 'izin', 'sakit', 'alpa', 'libur'] as const;
export const ATTENDANCE_SOURCES = ['pemilik', 'mandiri'] as const;
export const WORKER_TASK_MAX = 40;
export const BILLING_CYCLES = ['bulanan', 'tahunan'] as const;
/** Banks a store can name for its bank account (W-07d, stage 3a). A fixed list, so the name is never free text. */
export const BANK_NAMES = [
  'BCA', 'BRI', 'BNI', 'Mandiri', 'BSI', 'CIMB Niaga', 'Permata', 'BTN', 'Danamon', 'Jago', 'SeaBank', 'Bank Lainnya',
] as const;
/** Where a store's own WhatsApp session stands. `belum_diuji` until the worker has sent a test message. */
export const WA_SESSION_STATUSES = ['belum_diuji', 'terhubung', 'gagal'] as const;
/**
 * The gateways the platform can send WhatsApp through (admin page "Pengaturan WhatsApp"). `available`: can be set up and used now.
 * `devOnly`: writes messages to a local file, so a production server refuses it. A new gateway is one more entry here, a new adapter
 * in `packages/wa`, and one more value in the database check `gateway_wa_penyedia`.
 */
export const WA_GATEWAYS = [
  { id: 'wazap', available: true, devOnly: false },
  { id: 'starsender', available: true, devOnly: false },
  { id: 'fonnte', available: true, devOnly: false },
  { id: 'watzap', available: true, devOnly: false },
  { id: 'cloud_api', available: false, devOnly: false },
  { id: 'outbox', available: true, devOnly: true },
] as const;
export const WA_GATEWAY_IDS = ['wazap', 'starsender', 'fonnte', 'watzap', 'cloud_api', 'outbox'] as const;
/** Plans that are paid for: an invoice or a price exists only for these (Pemula is free). */
export const PAID_PLANS = ['pedagang', 'juragan'] as const;
export const INVOICE_STATUSES = ['belum_dibayar', 'lunas', 'batal'] as const;
export const PLAN_REQUEST_STATUSES = ['menunggu_bukti', 'menunggu_review', 'disetujui', 'ditolak', 'dibatalkan'] as const;
/** What may be uploaded as proof of a transfer, and how big. The bytes are checked again on the server. */
export const PROOF_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
export const PROOF_MAX_BYTES = 5 * 1024 * 1024;
export const PROOF_MAX_FILES = 5;
/** Proof of an order paid up front: waiting for the merchant's look, then accepted or refused. */
export const ORDER_PROOF_STATUSES = ['menunggu', 'diterima', 'ditolak'] as const;
export const RECEIVABLE_KINDS = ['utang', 'bayar'] as const;
export const STOCK_MOVEMENT_KINDS = ['masuk', 'keluar', 'penyesuaian', 'rusak'] as const;

/** BullMQ queue the API fills and the worker drains. */
export const NOTIFICATION_QUEUE = 'notifications';

/**
 * Options for every notification job. Jobs carry phone numbers and message text, so they leave Redis
 * soon: on success at once, on failure after ten minutes (an OTP is useless by then anyway).
 */
export const NOTIFICATION_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: true,
  removeOnFail: { age: 600 },
} as const;

/**
 * How long a message is worth sending, by kind. A gateway that is down for a while must not lose a message that still matters,
 * and must not deliver one that no longer does (a code that expired, a link of an order that lapsed).
 *  - `kode`: a one-time code. Valid for 5 minutes, so two minutes of trying at most.
 *  - `pesanan`: the confirmation of an order. The buyer needs it within the hour an unconfirmed order lives.
 *  - `status`: everything else about an order or the shop. A few hours.
 *  - `keamanan`: a warning about the account, such as a sign-in from a new device. A quarter of an hour.
 * Between tries the wait grows from 5 seconds to a minute, so a gateway that comes back is found within a minute.
 */
/**
 * A sale at the till can be taken back for this long after it was made. Later, the day's books are closed: a mistake is corrected
 * in the cash book, not by undoing the sale. The API enforces it; the screens use it to hide the button.
 */
export const POS_VOID_WINDOW_HOURS = 24;
export const NOTIFICATION_KINDS = ['kode', 'pesanan', 'status', 'keamanan'] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
/** Asking again for the confirmation message of one order: a wait between asks, and a few asks in all. */
export const CONFIRMATION_RESEND_WAIT_SECONDS = 60;
export const CONFIRMATION_RESEND_MAX = 3;
/**
 * What the worker leaves in Redis about WhatsApp sending, for the admin's first page. Counts only: no number, no text.
 * `bk:wa:gateway` holds {"state":"ok"|"terputus","since":ms}; `bk:wa:hari:<yyyy-mm-dd WIB>` is a hash with `terkirim` and `gagal`.
 */
export const WA_HEALTH_GATEWAY_KEY = 'bk:wa:gateway';
/** The last messages that did not reach the gateway, newest first: when, what kind, which store, why. No number, no text. */
export const WA_HEALTH_FAILURES_KEY = 'bk:wa:gagal';
export const WA_HEALTH_FAILURES_KEPT = 50;
export const waHealthDayKey = (date: string) => `bk:wa:hari:${date}`;
export const NOTIFICATION_RETRY_CAP_MS = 60_000;
export const NOTIFICATION_POLICY: Record<NotificationKind, { attempts: number; ttlSeconds: number }> = {
  kode: { attempts: 4, ttlSeconds: 120 },
  pesanan: { attempts: 70, ttlSeconds: 60 * 60 },
  status: { attempts: 200, ttlSeconds: 3 * 60 * 60 },
  // A warning about a sign-in from a new device: useless after a quarter of an hour. 20 tries last that long (5+10+20+40 s, then a minute each).
  keamanan: { attempts: 20, ttlSeconds: 15 * 60 },
};
/** The wait before try number `attemptsMade + 1`: 5 s, 10 s, 20 s, 40 s, then a minute. */
export const notificationBackoffMs = (attemptsMade: number) => Math.min(5_000 * 2 ** Math.max(attemptsMade - 1, 0), NOTIFICATION_RETRY_CAP_MS);
/** Options for one job of a kind; `expiresAt` goes into the job data. */
export const notificationJobOptions = (kind: NotificationKind) => ({
  attempts: NOTIFICATION_POLICY[kind].attempts,
  backoff: { type: 'custom' as const },
  removeOnComplete: true as const,
  removeOnFail: { age: 600 },
});

/** BullMQ queue for the test message of a store's own WhatsApp session (W-07d 3c). The worker drains it. */
export const WA_TEST_QUEUE = 'wa-uji';
export const WA_GATEWAY_TEST_COOLDOWN_SECONDS = 60;
/** One try only: the owner sees the result in the status and starts another test if wanted. */
export const WA_TEST_JOB_OPTIONS = { attempts: 1, removeOnComplete: true, removeOnFail: { age: 600 } } as const;

export const OTP_LENGTH = 6;
export const OTP_TTL_SECONDS = 5 * 60;
export const OTP_RESEND_SECONDS = 45;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_REQUESTS_PER_HOUR = 5;
export const PICKUP_CODE_LENGTH = 4;
export const PICKUP_MAX_ATTEMPTS = 5;
export const DEFAULT_TIMEZONE = 'Asia/Jakarta';

/** Longest `akses_support` window; the database check `akses_maks_8_jam` says the same (a test keeps them equal). */
export const SUPPORT_ACCESS_MAX_HOURS = 8;

/** Session policies, strictest first (W-17): the policy of a session is the strictest one its user has when signing in. */
export const SESSION_POLICIES = ['admin', 'karyawan', 'pemilik', 'pembeli'] as const;
export type SessionPolicy = (typeof SESSION_POLICIES)[number];
/** Why a session ended (`sesi.dicabut_alasan`). The database holds the same list in a CHECK. */
export const SESSION_END_REASONS = ['keluar', 'semua_perangkat', 'perangkat_baru', 'diakhiri_pengguna', 'perubahan_sensitif'] as const;
export type SessionEndReason = (typeof SESSION_END_REASONS)[number];

/**
 * What each session policy allows (PO decision, 8 Dec 2026; `docs/audit/SESSION-POLICY.md`): minutes without activity
 * before a session ends (null = no idle limit), and hours from sign-in until it ends whatever the activity.
 */
export const SESSION_RULES = {
  admin: { idleMinutes: 15, maxHours: 8 },
  karyawan: { idleMinutes: 15, maxHours: 12 },
  pemilik: { idleMinutes: 30, maxHours: 7 * 24 },
  pembeli: { idleMinutes: null, maxHours: 30 * 24 },
} as const satisfies Record<SessionPolicy, { idleMinutes: number | null; maxHours: number }>;
/** Activity is written at most this often, so a busy session does not write on every request. */
export const SESSION_TOUCH_SECONDS = 60;
/** A recorded activity time further ahead than this is not believed (clock skew is smaller): the session is refused. */
export const SESSION_CLOCK_SKEW_SECONDS = 120;

/** Position in `SESSION_POLICIES`: lower is stricter. */
export const policyRank = (policy: SessionPolicy) => SESSION_POLICIES.indexOf(policy);

/** After a fresh WhatsApp code, a sensitive action (rule 4) is allowed for this many minutes (`sesi.reauth_pada`). */
export const REAUTH_WINDOW_MINUTES = 5;

/** Protecting a store from made-up orders (PO decision, 12 Des 2026). */
export const MAX_OPEN_ORDERS_PER_PHONE = 3;
/** Open bills (Kasir) a store can hold at once. */
export const MAX_OPEN_BILLS = 5;
/** A number with this many orders not picked up, within `NO_SHOW_WINDOW_DAYS`, must pay up front at that store. */
export const NO_SHOW_LIMIT = 2;
export const NO_SHOW_WINDOW_DAYS = 90;
/** An order whose number the buyer did not confirm is cancelled after this long. */
export const UNCONFIRMED_ORDER_MINUTES = 60;
/** An order waiting for a prepayment, with no money and no proof to look at, is cancelled after this long. */
export const UNPAID_ORDER_HOURS = 24;
/** A store with no completed order this long is turned off automatically (PO decision, 16 Des 2026). */
export const STORE_INACTIVE_DAYS = 90;
