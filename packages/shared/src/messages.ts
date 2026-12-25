/**
 * WhatsApp message templates: the one place for the wording buyers and sellers receive.
 * Pure functions; the caller enqueues the result.
 */
import { PICKUP_CODE_LENGTH } from './constants';
import { formatRupiah, type Rupiah } from './money';
import { formatQuantity } from './quantity';
import { TRIAL_DAYS } from './plans';
import { UNCONFIRMED_ORDER_MINUTES } from './constants';

const MAX_NAME_LENGTH = 80;

/**
 * User-typed values (store names, reasons) go on one line and are capped,
 * so they cannot fake extra lines such as a login code.
 */
function inline(value: string, max = MAX_NAME_LENGTH): string {
  const flat = value.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

export interface OrderMessageInput {
  storeName: string;
  orderNumber: string;
}

const codeWarning = (minutes: number) =>
  `Berlaku ${minutes} menit. Jangan berikan kode ini ke siapa pun, termasuk yang mengaku dari BakulanKu.`;

export const otpMessage = (code: string, minutes: number) => `Kode masuk BakulanKu: ${code}\n\n${codeWarning(minutes)}`;

/** Sent when a merchant signs up, to prove the WhatsApp number is theirs. */
export const registrationOtpMessage = (code: string, minutes: number) =>
  `Kode pendaftaran BakulanKu: ${code}\n\n${codeWarning(minutes)}`;

/** Sent to confirm a sensitive action (rule 4): not a sign-in code, and the text says so. */
export const reauthOtpMessage = (code: string, minutes: number) =>
  `Kode konfirmasi aksi di BakulanKu: ${code}\n\n${codeWarning(minutes)}`;

/** Sent to a buyer who asks to find their orders: not a sign-in code, and the text says so. */
export const findOrdersOtpMessage = (code: string, minutes: number) =>
  `Kode untuk mencari pesanan Anda di BakulanKu: ${code}\n\n${codeWarning(minutes)}`;

/** Sent when the owner adds an employee. No code: the employee asks for one at the sign-in page. */
/** To the owner when the account is opened on a device not seen before. The label comes from a fixed list; it is flattened anyway. */
export const newDeviceMessage = ({ label, timeText, profileUrl }: { label: string; timeText: string; profileUrl: string }) =>
  `Ada yang masuk ke akun BakulanKu Anda dari ${inline(label)} pada ${inline(timeText)}.\n\n` +
  `Jika itu bukan Anda, buka ${profileUrl} lalu akhiri perangkat itu di bagian Perangkat yang masuk.`;

export const staffInvitedMessage = ({ storeName, loginUrl }: { storeName: string; loginUrl: string }) =>
  `Anda ditambahkan sebagai karyawan di ${inline(storeName)} lewat BakulanKu.\n\n` +
  `Masuk dengan nomor WhatsApp ini di ${loginUrl}. Kode masuk akan dikirim ke nomor ini.`;

/** Sent to the owner when an admin approves the plan request: what changed and until when. */
export const planApprovedMessage = ({ storeName, planName, until }: { storeName: string; planName: string; until: string }) =>
  `Pembayaran paket untuk ${inline(storeName)} sudah kami terima. Paket Anda sekarang ${planName}, berlaku sampai ${until}.\n\nTerima kasih sudah memakai BakulanKu.`;

/** Sent to the owner when an admin refuses it: the reason, and that the plan did not change. */
export const planRefusedMessage = ({ storeName, reason, pageUrl }: { storeName: string; reason: string; pageUrl: string }) =>
  `Permohonan paket untuk ${inline(storeName)} belum bisa kami setujui, paket Anda tidak berubah.\n\nAlasan: ${inline(reason)}\n\nAnda bisa mengajukan lagi di ${pageUrl}.`;

/** Lines of the order shown in the message; the rest is counted, so a long order does not become a wall of text. */
const MAX_LISTED_ITEMS = 20;

export interface OrderedItem {
  name: string;
  quantity: string;
  unit: string;
}

/**
 * Sent to the buyer right after the order is placed: what was ordered, the total and the link to follow it.
 * `accepted` is true when the store took the order at once, so the price is already settled.
 */
export function orderReceivedMessage({
  storeName, orderNumber, items, total, accepted, prepay, orderUrl, trackPageUrl, needsConfirmation,
}: OrderMessageInput & { items?: readonly OrderedItem[]; total?: Rupiah; accepted?: boolean; prepay?: boolean; orderUrl?: string; trackPageUrl?: string; needsConfirmation?: boolean }) {
  const listed = (items ?? []).slice(0, MAX_LISTED_ITEMS)
    .map((item) => `• ${inline(item.name)} ${formatQuantity(item.quantity, inline(item.unit, 20))}`);
  const more = (items?.length ?? 0) - listed.length;
  const lines = [`Pesanan ${inline(orderNumber)} sudah diterima ${inline(storeName)}.`];
  if (needsConfirmation) {
    lines.push('', `Satu langkah lagi: buka link di bawah, lalu tekan "Ya, ini pesanan saya". Tanpa itu pesanan batal sendiri dalam ${UNCONFIRMED_ORDER_MINUTES} menit.`);
  }
  if (listed.length > 0) {
    lines.push('', `Isi pesanan:\n${listed.join('\n')}${more > 0 ? `\ndan ${more} barang lainnya` : ''}`);
  }
  if (total !== undefined) lines.push('', `${accepted ? 'Total' : 'Perkiraan total'}: ${formatRupiah(total)}`);
  lines.push('', accepted && prepay
    ? 'Pesanan Anda sudah diterima. Bayar lewat QRIS atau transfer ke pedagang, lalu kirim bukti bayarnya di link pesanan.'
    : accepted
    ? 'Pesanan Anda sedang disiapkan. Bayar saat ambil.'
    : 'Pedagang akan menyiapkan dan memeriksa pesanan Anda, lalu mengabari total harganya. Belum perlu bayar sekarang.');
  if (orderUrl) lines.push('', `Pantau pesanan Anda di sini:\n${orderUrl}`);
  if (trackPageUrl) lines.push('', `Lacak kapan saja di ${trackPageUrl} dengan kode ${inline(orderNumber)} dan nomor WhatsApp ini.`);
  return lines.join('\n');
}

export function totalConfirmedMessage({
  storeName, orderNumber, total, orderUrl, prepay, delivery,
}: OrderMessageInput & { total: Rupiah; orderUrl?: string; prepay?: boolean; delivery?: boolean }) {
  const next = prepay
    ? `Silakan bayar lewat QRIS atau transfer ke pedagang, lalu unggah bukti bayarnya di link di bawah agar pesanan Anda segera disiapkan.`
    : delivery
    ? 'Pembayaran dilakukan ke kurir saat barang sampai. Kami kabari lagi kalau pesanan sudah diantar.'
    : 'Pembayaran dilakukan saat pengambilan. Kami kabari lagi kalau pesanan sudah siap.';
  return `Total pesanan ${inline(orderNumber)} di ${inline(storeName)}: ${formatRupiah(total)}.\n\n${next}` +
    (orderUrl ? `\n\n${prepay ? 'Cara bayar dan kirim bukti' : 'Cek rinciannya (barang habis atau diganti)'} di sini:\n${orderUrl}` : '');
}

const PICKUP_CODE = new RegExp(`^\\d{${PICKUP_CODE_LENGTH}}$`);

/** `paid` is true when the money was already booked (paid up front); otherwise the buyer is asked to pay. */
type ReadyInput = OrderMessageInput & { pickupCode: string; total: Rupiah; paid: boolean };

export function readyForPickupMessage({ storeName, orderNumber, pickupCode, total, paid }: ReadyInput) {
  if (!PICKUP_CODE.test(pickupCode)) throw new RangeError('Pickup code has the wrong format');
  return `Pesanan ${inline(orderNumber)} sudah siap diambil di ${inline(storeName)}.\n\n` +
    `Kode ambil: *${pickupCode}*\nSebutkan kode ini ke pedagang saat mengambil pesanan.` +
    (paid ? '\n\nPembayaran sudah kami terima, Anda tinggal mengambil barang.'
      : `\n\nTotal: ${formatRupiah(total)}. Mohon lakukan pembayaran di lapak sebelum barang diambil.`);
}

/** Sent when a delivery order is ready: a courier brings it, and the same code proves the handoff. */
export function readyForDeliveryMessage({ storeName, orderNumber, pickupCode, total, paid }: ReadyInput) {
  if (!PICKUP_CODE.test(pickupCode)) throw new RangeError('Pickup code has the wrong format');
  return `Pesanan ${inline(orderNumber)} dari ${inline(storeName)} sedang diantar kurir ke lokasi Anda.\n\n` +
    `Kode antar: *${pickupCode}*\nSebutkan kode ini ke kurir saat barang sampai.` +
    (paid ? '\n\nPembayaran sudah kami terima.'
      : `\n\nTotal: ${formatRupiah(total)}. Mohon siapkan pembayaran dan bayar ke kurir sebelum barang diterima.`);
}

/** Sent once the goods are handed over and the order is finished. The wording is fixed (PO decision, 17 Des 2026). */
export const orderCompletedMessage = ({ storeName, orderNumber, total }: OrderMessageInput & { total: Rupiah }) =>
  `Terima kasih sudah berbelanja di ${inline(storeName)}!\n\n` +
  `Pesanan ${inline(orderNumber)} sudah selesai, total ${formatRupiah(total)}.\n\n` +
  'Semoga belanjaannya bermanfaat, dan Anda beserta keluarga selalu sehat serta dilancarkan rezekinya. ' +
  'Kami tunggu pesanan Anda berikutnya.';

export const orderCancelledMessage = ({ storeName, orderNumber, reason }: OrderMessageInput & { reason?: string }) =>
  `Maaf, pesanan ${inline(orderNumber)} di ${inline(storeName)} dibatalkan.` +
  (reason?.trim() ? `\nAlasan: ${inline(reason, 200)}` : '') +
  '\n\nKalau ada pertanyaan, hubungi pedagangnya langsung lewat WhatsApp.';

/** To the buyer, when the system cancelled the order because nobody confirmed or paid it. */
export const orderLapsedMessage = ({ storeName, orderNumber, cause }: OrderMessageInput & { cause: 'belum_konfirmasi' | 'belum_bayar' }) =>
  `Pesanan ${inline(orderNumber)} di ${inline(storeName)} dibatalkan otomatis karena ` +
  (cause === 'belum_konfirmasi' ? 'nomor Anda belum dikonfirmasi.' : 'pembayarannya belum kami terima.') +
  '\n\nKalau Anda masih ingin memesan, silakan pesan lagi atau hubungi pedagangnya langsung lewat WhatsApp.';

/** To the merchant, when the buyer has sent proof of a prepayment: look at it and say whether the money came in. */
export const paymentProofReceivedMessage = ({ orderNumber, buyerName, total, orderUrl }: {
  orderNumber: string; buyerName: string; total: Rupiah | null; orderUrl?: string;
}) =>
  `${inline(buyerName)} mengirim bukti bayar untuk pesanan ${inline(orderNumber)}${total === null ? '' : ` (${formatRupiah(total)})`}.\n\n` +
  `Cek apakah uangnya sudah masuk, lalu tekan "Pembayaran masuk" supaya pesanan disiapkan.` + (orderUrl ? `\n${orderUrl}` : '');

/** To the buyer, when the store has seen the money: the order is being prepared. */
export const paymentAcceptedMessage = ({ storeName, orderNumber }: OrderMessageInput) =>
  `Pembayaran pesanan ${inline(orderNumber)} di ${inline(storeName)} sudah diterima. Pesanan Anda sedang disiapkan.`;

/** To the buyer, when the store did not find the money: what to do next. */
export const paymentRefusedMessage = ({ storeName, orderNumber, reason, orderUrl }: OrderMessageInput & { reason: string; orderUrl?: string }) =>
  `Pembayaran pesanan ${inline(orderNumber)} di ${inline(storeName)} belum kami temukan.\nCatatan pedagang: ${inline(reason, 200)}\n\n` +
  `Kalau Anda sudah membayar, kirim ulang bukti yang jelas` + (orderUrl ? ` di sini:\n${orderUrl}` : '.') +
  '\nAtau hubungi pedagangnya langsung lewat WhatsApp.';

/** Sent to a merchant when the admin approves the registration: where to start. */
export const merchantApprovedMessage = ({ storeName, link }: { storeName: string; link: string }) =>
  `Selamat, pendaftaran ${inline(storeName)} di BakulanKu sudah disetujui!\n\n` +
  `Buka link ini, lalu masuk dengan nomor WhatsApp ini untuk mulai mengisi barang dagangan:\n${link}\n\n` +
  `Anda dapat uji coba paket Pedagang gratis ${TRIAL_DAYS} hari.`;

export const registrationRejectedMessage = ({ storeName, reason, link }: { storeName: string; reason: string; link: string }) =>
  `Maaf, pendaftaran ${inline(storeName)} di BakulanKu belum bisa kami setujui.\nAlasan: ${inline(reason, 200)}\n\n` +
  `Kalau datanya sudah dibetulkan, Anda bisa daftar lagi di sini:\n${link}`;

/** Sent to the owner when a store is turned off: by an admin (for cause) or by the system (90 days with no completed transaction). */
export const storeDeactivatedMessage = ({ storeName, reason, byAdmin }: { storeName: string; reason: string; byAdmin: boolean }) =>
  byAdmin
    ? `Toko ${inline(storeName)} di BakulanKu dinonaktifkan oleh admin.\nAlasan: ${inline(reason, 200)}\n\n` +
      `Toko tidak tampil lagi di pencarian pembeli. Hubungi kami lewat WhatsApp bantuan kalau ada pertanyaan.`
    : `Toko ${inline(storeName)} di BakulanKu nonaktif otomatis.\nAlasan: ${inline(reason, 200)}\n\n` +
      `Toko tidak tampil lagi di pencarian pembeli sampai Anda aktifkan lagi dari halaman Profil Toko.`;

/** Sent to the owner when an admin turns a store back on. */
export const storeReactivatedMessage = ({ storeName }: { storeName: string }) =>
  `Toko ${inline(storeName)} di BakulanKu sudah diaktifkan kembali oleh admin dan tampil lagi di pencarian pembeli.`;

/** Sent to the merchant once the buyer has answered every substitute. `total` is null when nothing is left. */
export const substituteAnsweredMessage = ({ orderNumber, buyerName, total }: {
  orderNumber: string; buyerName: string; total: Rupiah | null;
}) =>
  `${inline(buyerName)} sudah menjawab barang pengganti pesanan ${inline(orderNumber)}.\n\n` +
  (total === null ? 'Tidak ada barang yang tersisa, jadi pesanannya batal.' : `Total jadi ${formatRupiah(total)}. Silakan disiapkan.`);

export const LOW_STOCK_DIGEST_MAX = 10;
export interface LowStockDigestItem { name: string; unit: string; level: 'habis' | 'menipis'; onHand: string; minimum: string | null }

/**
 * The once-a-day note to the owner who turned it on: what is empty or running low, the first few by name, and a link to the rest.
 * `emptyCount` and `lowCount` cover every such product; `items` only the listed ones.
 */
export const lowStockDigestMessage = ({ storeName, emptyCount, lowCount, items, link }: {
  storeName: string; emptyCount: number; lowCount: number; items: readonly LowStockDigestItem[]; link: string;
}) => {
  const amount = (value: string, unit: string) => `${value.replace('.', ',')} ${unit}`;
  const headline = [emptyCount > 0 && `${emptyCount} barang habis`, lowCount > 0 && `${lowCount} barang hampir habis`].filter(Boolean).join(', ');
  const lines = items.slice(0, LOW_STOCK_DIGEST_MAX).map((item) => item.level === 'habis'
    ? `• ${inline(item.name, 60)}: habis`
    : `• ${inline(item.name, 60)}: sisa ${amount(item.onHand, item.unit)}${item.minimum === null ? '' : ` (batas ${amount(item.minimum, item.unit)})`}`);
  const rest = emptyCount + lowCount - lines.length;
  return `Stok di ${inline(storeName)} perlu diisi: ${headline}.\n\n${lines.join('\n')}` +
    `${rest > 0 ? `\n…dan ${rest} barang lain.` : ''}\n\nLihat semuanya: ${link}\n\n` +
    'Ringkasan ini dikirim sekali sehari. Matikan kapan saja di Pengaturan Lapak.';
};
