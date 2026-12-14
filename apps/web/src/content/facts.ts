/**
 * The one file the product owner edits after reviewing the privacy policy, terms and help pages.
 *
 * - INFO_PAGES_DRAFT: while true, the three pages show «Draf — menunggu persetujuan» and ask search
 *   engines not to index them. Set to false once the text is approved.
 * - FACTS: things the docs have not decided yet. `value: null` shows a visible placeholder on the page;
 *   write the decided text into `value` to replace it. For `confirm` and `review` notes, an empty
 *   string removes the note once it is settled.
 */
export const INFO_PAGES_DRAFT = false;

export type FactKind = 'decide' | 'confirm' | 'review';

export interface Fact {
  /** What is missing, in Indonesian, as the reader will see it inside the placeholder. */
  label: string;
  value: string | null;
  /** decide (default): not decided; confirm: decided but not verified; review: needs a lawyer. */
  kind?: FactKind;
}

export const FACTS = {
  operator: { label: 'nama badan usaha pengelola BakulanKu', value: 'Irham M' },
  officeAddress: { label: 'alamat kantor', value: 'Probolinggo' },
  contactEmail: { label: 'email kontak', value: 'irhammaulana11@gmail.com' },
  // Filled by the admin in /admin/pengaturan, not here: the placeholder shows until then.
  supportWhatsApp: { label: 'nomor WhatsApp bantuan', value: '081913311558' },
  supportHours: { label: 'jam layanan bantuan', value: 'setiap hari, pukul 08.00 sampai 22.00 WIB' },
  dataProtectionOfficer: { label: 'pejabat pelindungan data pribadi dan kontaknya', value: 'Irham M, lewat email atau WhatsApp di atas' },
  hostingProvider: { label: 'nama penyedia server di Indonesia', value: 'server di Indonesia' },
  // Confirmed by the product owner 10 Dec 2026: the WAZAP host runs on the same server computer as BakulanKu, in Indonesia.
  wazapServerLocation: { label: 'lokasi server WAZAP', value: 'di komputer server yang sama dengan BakulanKu, di Indonesia' },
  controllerRole: { label: 'peran BakulanKu dan pedagang atas data pembeli (pengendali atau prosesor data)', value: 'pedagang menentukan dan mengelola data pesanan di tokonya. BakulanKu, yang dikelola Irham M, menyediakan sistem, menyimpan data itu atas nama pedagang, dan menjaga keamanannya. Data akun dan pendaftaran dikelola BakulanKu sendiri' },
  crossBorderTransfer: { label: 'apakah data terkirim ke luar negeri lewat WhatsApp atau Cloudflare, dan dasar hukumnya', value: '' },
  retentionOrders: { label: 'masa simpan pesanan dan buku kas', value: 'selama layanan BakulanKu berjalan' },
  retentionAccount: { label: 'masa simpan data akun dan toko setelah ditutup', value: 'selama layanan BakulanKu berjalan' },
  retentionRegistration: { label: 'masa simpan pendaftaran pedagang yang ditolak', value: 'selama layanan BakulanKu berjalan' },
  retentionBackup: { label: 'masa simpan cadangan harian', value: '30 hari terakhir; cadangan yang lebih lama dihapus otomatis' },
  minimumAge: { label: 'batas usia minimum pengguna', value: '18 tahun' },
  planPrices: { label: 'harga paket, di rencana project masih berupa usulan', value: 'sesuai harga yang diatur pengelola di halaman Paket' },
  priceTax: { label: 'harga paket sudah atau belum termasuk pajak', value: 'Tidak ada pajak selama paket gratis. Bila harga sudah ditetapkan, pajak yang timbul menjadi tanggungan pengguna layanan.' },
  subscriptionPayment: { label: 'cara membayar langganan', value: 'Gratis. Bila harga sudah ditetapkan, pembayaran lewat transfer.' },
  subscriptionRefund: { label: 'aturan berhenti langganan dan pengembalian biaya', value: 'Gratis. Bila harga sudah ditetapkan, berhenti langganan dan pengembalian biaya dikonfirmasi ke pengelola.' },
  // `qrisRefund` returns with online QRIS (W-08); until then no page promises it.
  liabilityCap: { label: 'batas nilai tanggung jawab BakulanKu', value: 'ditanggung oleh pengguna layanan, yaitu pembeli dan pedagang' },
  disputeVenue: { label: 'tempat penyelesaian sengketa (pengadilan atau lembaga lain)', value: 'diselesaikan oleh pembeli dan pedagang yang bersangkutan' },
} satisfies Record<string, Fact>;

export type FactName = keyof typeof FACTS;
