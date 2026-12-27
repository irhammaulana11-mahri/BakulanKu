/** Receipt text: the plain-text receipt, line wrapping, and the WhatsApp copy. */
import { formatQuantity, formatRupiah } from '@bakulanku/shared';
import type { Order } from '@/lib/orders/board';
import { type PrinterSettings } from './printer-settings';

export interface ReceiptStoreMeta {
  slug?: string;
  marketName?: string | null;
  stall?: string | null;
}

export const receiptDate = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });

export function storeLocationLine(storeMeta?: ReceiptStoreMeta): string | null {
  if (!storeMeta) return null;
  const parts = [storeMeta.marketName, storeMeta.stall ? storeMeta.stall : null].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : null;
}

export function receiptMetaLines(order: Order): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [
    { label: 'No. Struk', value: order.code ? `#${order.number} (${order.code})` : `#${order.number}` },
  ];
  const paidAt = order.history?.find((h) => h.status === 'selesai')?.at ?? order.createdAt;
  if (paidAt) {
    rows.push({ label: 'Tanggal', value: `${receiptDate.format(new Date(paidAt))} WIB` });
  }
  rows.push({ label: 'Pelanggan', value: order.buyerName });
  if (order.buyerPhone && order.buyerPhone !== '-') {
    rows.push({ label: 'No. WA', value: order.buyerPhone });
  }
  if (order.paymentMethod) {
    rows.push({ label: 'Pembayaran', value: order.paymentMethod === 'qris' ? 'Bayar di muka' : 'Bayar saat ambil' });
  }
  if (order.itemPieceCount != null) {
    rows.push({ label: 'Jumlah potong', value: `${order.itemPieceCount} potong` });
  }
  if (order.pickupAt) {
    rows.push({ label: 'Estimasi selesai', value: `${receiptDate.format(new Date(order.pickupAt))} WIB` });
  }
  return rows;
}

/** Breaks text to the paper width at spaces, keeping the line breaks that were typed. */
export function wrapLines(text: string, width: number): string[] {
  return text.split('\n').flatMap((paragraph) => {
    const lines: string[] = [];
    let current = '';
    for (let word of paragraph.trim().split(/\s+/)) {
      if (current && current.length + 1 + word.length > width) {
        lines.push(current);
        current = '';
      }
      while (word.length > width) {
        lines.push(word.slice(0, width));
        word = word.slice(width);
      }
      current = current ? `${current} ${word}` : word;
    }
    lines.push(current);
    return lines;
  });
}

export function buildPlainTextReceipt(order: Order, storeName: string, settings: PrinterSettings, storeMeta?: ReceiptStoreMeta): string {
  const width = settings.paperWidth === '80mm' ? 42 : 32;
  const line = '-'.repeat(width);
  const location = storeLocationLine(storeMeta);
  const rows: string[] = [storeName.toUpperCase()];
  if (location) rows.push(location);
  if (storeMeta?.slug) rows.push(`/${storeMeta.slug}`);
  rows.push(line);
  for (const meta of receiptMetaLines(order)) {
    rows.push(`${meta.label}: ${meta.value}`);
  }
  rows.push(line);

  for (const item of order.items) {
    if (item.status !== 'tersedia') continue;
    const qty = formatQuantity(item.finalQuantity || item.requestedQuantity, item.unit);
    const subtotal = formatRupiah(item.finalSubtotal ?? item.estimatedSubtotal);
    rows.push(item.productName);
    rows.push(`  ${qty} x ${formatRupiah(item.unitPrice)} = ${subtotal}`);
  }

  rows.push(line);
  const total = formatRupiah(order.finalTotal ?? order.estimatedTotal);
  rows.push(`TOTAL: ${total}`);
  if (order.note) {
    rows.push(`Catatan: ${order.note}`);
  }
  if (settings.footerNote.trim()) {
    rows.push(line);
    // ESC a 1 centres, ESC a 0 goes back to the left.
    rows.push(`\x1Ba\x01${wrapLines(settings.footerNote.trim(), width).join('\n')}\n\x1Ba\x00`);
  }
  return `${rows.join('\n')}\n\n\n\n`;
}

export function buildReceiptWhatsAppText(order: Order, storeName: string, footerNote: string, storeMeta?: ReceiptStoreMeta): string {
  const location = storeLocationLine(storeMeta);
  const lines: string[] = [`*${storeName}*`];
  if (location) lines.push(location);
  lines.push('');
  for (const meta of receiptMetaLines(order)) {
    lines.push(`${meta.label}: ${meta.value}`);
  }
  lines.push('');
  lines.push('*Rincian Barang:*');

  for (const item of order.items) {
    if (item.status !== 'tersedia') continue;
    const qty = formatQuantity(item.finalQuantity || item.requestedQuantity, item.unit);
    const subtotal = formatRupiah(item.finalSubtotal ?? item.estimatedSubtotal);
    lines.push(`• ${item.productName} (${qty}) — ${subtotal}`);
  }

  lines.push('');
  lines.push(`*Total: ${formatRupiah(order.finalTotal ?? order.estimatedTotal)}*`);
  if (order.note) {
    lines.push(`Catatan: ${order.note}`);
  }
  if (footerNote.trim()) {
    lines.push('');
    lines.push(footerNote.trim());
  }
  return lines.join('\n');
}

export function buildWhatsAppReceiptUrl(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, '');
  const normalized = digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}
