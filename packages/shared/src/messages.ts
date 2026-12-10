/**
 * WhatsApp message templates: the one place for the wording buyers and sellers receive.
 * Pure functions; the caller enqueues the result.
 */
import { PICKUP_CODE_LENGTH } from './constants';
import { formatRupiah, type Rupiah } from './money';
import { TRIAL_DAYS } from './plans';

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

/** Sent when the owner adds an employee. No code: the employee asks for one at the sign-in page. */
export const staffInvitedMessage = ({ storeName, loginUrl }: { storeName: string; loginUrl: string }) =>
  `Anda ditambahkan sebagai karyawan di ${inline(storeName)} lewat BakulanKu.\n\n` +
  `Masuk dengan nomor WhatsApp ini di ${loginUrl}. Kode masuk akan dikirim ke nomor ini.`;

export const orderReceivedMessage = ({ storeName, orderNumber }: OrderMessageInput) =>
  `Pesanan ${inline(orderNumber)} sudah diterima ${inline(storeName)}.\n\n` +
  'Pedagang akan menimbang dulu, lalu mengabari total harganya. Belum perlu bayar sekarang.';

export const totalConfirmedMessage = ({
  storeName, orderNumber, total, orderUrl,
}: OrderMessageInput & { total: Rupiah; orderUrl?: string }) =>
  `Total pesanan ${inline(orderNumber)} di ${inline(storeName)}: ${formatRupiah(total)}.` +
  (orderUrl ? `\n\nCek rinciannya (barang habis atau diganti) di sini:\n${orderUrl}` : '');

const PICKUP_CODE = new RegExp(`^\\d{${PICKUP_CODE_LENGTH}}$`);

export function readyForPickupMessage({ storeName, orderNumber, pickupCode }: OrderMessageInput & { pickupCode: string }) {
  if (!PICKUP_CODE.test(pickupCode)) throw new RangeError('Pickup code has the wrong format');
  return `Pesanan ${inline(orderNumber)} sudah siap diambil di ${inline(storeName)}.\n\n` +
    `Kode ambil: *${pickupCode}*\nSebutkan kode ini ke pedagang saat mengambil pesanan.`;
}

export const orderCancelledMessage = ({ storeName, orderNumber, reason }: OrderMessageInput & { reason?: string }) =>
  `Maaf, pesanan ${inline(orderNumber)} di ${inline(storeName)} dibatalkan.` +
  (reason?.trim() ? `\nAlasan: ${inline(reason, 200)}` : '') +
  '\n\nKalau ada pertanyaan, hubungi pedagangnya langsung lewat WhatsApp.';

/** Sent to a merchant when the admin approves the registration: where to start. */
export const merchantApprovedMessage = ({ storeName, link }: { storeName: string; link: string }) =>
  `Selamat, pendaftaran ${inline(storeName)} di BakulanKu sudah disetujui!\n\n` +
  `Buka link ini, lalu masuk dengan nomor WhatsApp ini untuk mulai mengisi barang dagangan:\n${link}\n\n` +
  `Anda dapat uji coba paket Pedagang gratis ${TRIAL_DAYS} hari.`;

export const registrationRejectedMessage = ({ storeName, reason, link }: { storeName: string; reason: string; link: string }) =>
  `Maaf, pendaftaran ${inline(storeName)} di BakulanKu belum bisa kami setujui.\nAlasan: ${inline(reason, 200)}\n\n` +
  `Kalau datanya sudah dibetulkan, Anda bisa daftar lagi di sini:\n${link}`;

/** Sent to the merchant once the buyer has answered every substitute. `total` is null when nothing is left. */
export const substituteAnsweredMessage = ({ orderNumber, buyerName, total }: {
  orderNumber: string; buyerName: string; total: Rupiah | null;
}) =>
  `${inline(buyerName)} sudah menjawab barang pengganti pesanan ${inline(orderNumber)}.\n\n` +
  (total === null ? 'Tidak ada barang yang tersisa, jadi pesanannya batal.' : `Total jadi ${formatRupiah(total)}. Silakan disiapkan.`);
