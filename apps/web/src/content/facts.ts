/**
 * The one file the product owner edits after reviewing the privacy policy, terms and help pages.
 *
 * - INFO_PAGES_DRAFT: while true, the three pages show «Draf — menunggu persetujuan» and ask search
 *   engines not to index them. Set to false once the text is approved.
 * - FACTS: things the docs have not decided yet. `value: null` shows a visible placeholder on the page;
 *   write the decided text into `value` to replace it. For `confirm` and `review` notes, an empty
 *   string removes the note once it is settled.
 */
export const INFO_PAGES_DRAFT = true;

export type FactKind = 'decide' | 'confirm' | 'review';

export interface Fact {
  /** What is missing, in Indonesian, as the reader will see it inside the placeholder. */
  label: string;
  value: string | null;
  /** decide (default): not decided; confirm: decided but not verified; review: needs a lawyer. */
  kind?: FactKind;
}

export const FACTS = {
  operator: { label: 'nama badan usaha pengelola BakulanKu', value: null },
  officeAddress: { label: 'alamat kantor', value: null },
  contactEmail: { label: 'email kontak', value: null },
  // Filled by the admin in /admin/pengaturan, not here: the placeholder shows until then.
  supportWhatsApp: { label: 'nomor WhatsApp bantuan', value: null },
  supportHours: { label: 'jam layanan bantuan', value: null },
  dataProtectionOfficer: { label: 'pejabat pelindungan data pribadi dan kontaknya', value: null },
  hostingProvider: { label: 'nama penyedia server di Indonesia', value: null },
  // Confirmed by the product owner 10 Dec 2026: the WAZAP host runs on the same server computer as BakulanKu, in Indonesia.
  wazapServerLocation: { label: 'lokasi server WAZAP', value: 'di komputer server yang sama dengan BakulanKu, di Indonesia' },
  xenditArrangement: { label: 'skema akun Xendit per pedagang, perlu dikonfirmasi ke Xendit dan penasihat hukum', value: null, kind: 'confirm' },
  controllerRole: { label: 'peran BakulanKu dan pedagang atas data pembeli (pengendali atau prosesor data)', value: null, kind: 'review' },
  crossBorderTransfer: { label: 'apakah data terkirim ke luar negeri lewat WhatsApp atau Cloudflare, dan dasar hukumnya', value: null, kind: 'review' },
  retentionOrders: { label: 'masa simpan pesanan dan buku kas', value: null },
  retentionAccount: { label: 'masa simpan data akun dan toko setelah ditutup', value: null },
  retentionRegistration: { label: 'masa simpan pendaftaran pedagang yang ditolak', value: null },
  retentionBackup: { label: 'masa simpan cadangan harian', value: null },
  minimumAge: { label: 'batas usia minimum pengguna', value: null },
  planPrices: { label: 'harga paket, di rencana project masih berupa usulan', value: null, kind: 'confirm' },
  priceTax: { label: 'harga paket sudah atau belum termasuk pajak', value: null },
  subscriptionPayment: { label: 'cara membayar langganan', value: null },
  subscriptionRefund: { label: 'aturan berhenti langganan dan pengembalian biaya', value: null },
  // `qrisRefund` returns with online QRIS (W-08); until then no page promises it.
  liabilityCap: { label: 'batas nilai tanggung jawab BakulanKu', value: null, kind: 'review' },
  disputeVenue: { label: 'tempat penyelesaian sengketa (pengadilan atau lembaga lain)', value: null },
} satisfies Record<string, Fact>;

export type FactName = keyof typeof FACTS;
