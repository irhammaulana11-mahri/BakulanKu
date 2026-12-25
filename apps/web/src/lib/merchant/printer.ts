import { formatQuantity, formatRupiah } from '@bakulanku/shared';
import type { Order } from '@/lib/orders/board';

export type PaperWidth = '58mm' | '80mm';

export interface PrinterSettings {
  deviceId: string | null;
  deviceName: string | null;
  paperWidth: PaperWidth;
  footerNote: string;
}

const DEFAULT_SETTINGS: PrinterSettings = {
  deviceId: null,
  deviceName: null,
  paperWidth: '58mm',
  footerNote: 'Terima kasih sudah berbelanja!\nSemoga berkah dan sehat selalu.\nKami tunggu kedatangan Anda kembali.',
};

export const FOOTER_NOTE_MAX = 400;

const storageKey = (storeId: string) => `bakulanku:printer:${storeId}`;

export function loadPrinterSettings(storeId: string): PrinterSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(storageKey(storeId));
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PrinterSettings>;
    return {
      deviceId: typeof parsed.deviceId === 'string' ? parsed.deviceId : null,
      deviceName: typeof parsed.deviceName === 'string' ? parsed.deviceName : null,
      paperWidth: parsed.paperWidth === '80mm' ? '80mm' : '58mm',
      footerNote: typeof parsed.footerNote === 'string' ? parsed.footerNote : DEFAULT_SETTINGS.footerNote,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function savePrinterSettings(storeId: string, settings: PrinterSettings): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(storageKey(storeId), JSON.stringify(settings));
}

interface BluetoothNavigator extends Navigator {
  bluetooth?: {
    requestDevice: (options: {
      acceptAllDevices?: boolean;
      optionalServices?: string[];
    }) => Promise<BluetoothDeviceLike>;
    getDevices?: () => Promise<BluetoothDeviceLike[]>;
  };
}

interface BluetoothDeviceLike {
  id: string;
  name?: string;
  gatt?: {
    connected: boolean;
    connect: () => Promise<BluetoothGattServerLike>;
    disconnect: () => void;
  };
}

interface BluetoothGattServerLike {
  getPrimaryServices: () => Promise<BluetoothGattServiceLike[]>;
}

interface BluetoothGattServiceLike {
  getCharacteristics: () => Promise<BluetoothGattCharacteristicLike[]>;
}

interface BluetoothGattCharacteristicLike {
  properties: { write?: boolean; writeWithoutResponse?: boolean };
  writeValue: (value: BufferSource) => Promise<void>;
}

const THERMAL_SERVICE_UUIDS = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '0000ff00-0000-1000-8000-00805f9b34fb',
];

export function isBluetoothSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  return Boolean((navigator as BluetoothNavigator).bluetooth);
}

/**
 * Chrome does not give a web page its paired printers back (getDevices is behind a flag on most phones), so the chosen one is
 * kept here for as long as the app stays open. A reload or closing the app means choosing it once more.
 */
let remembered: BluetoothDeviceLike | null = null;

export function forgetBluetoothPrinter(): void {
  remembered = null;
}

export async function pairBluetoothPrinter(): Promise<{ id: string; name: string }> {
  const nav = navigator as BluetoothNavigator;
  if (!nav.bluetooth) {
    throw new Error('Browser ini belum mendukung koneksi printer Bluetooth langsung. Gunakan cetak lewat browser.');
  }
  const device = await nav.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: THERMAL_SERVICE_UUIDS,
  });
  remembered = device;
  return {
    id: device.id,
    name: device.name?.trim() || 'Printer Thermal',
  };
}

export interface ReceiptStoreMeta {
  slug?: string;
  marketName?: string | null;
  stall?: string | null;
}

const receiptDate = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });

function storeLocationLine(storeMeta?: ReceiptStoreMeta): string | null {
  if (!storeMeta) return null;
  const parts = [storeMeta.marketName, storeMeta.stall ? storeMeta.stall : null].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : null;
}

function receiptMetaLines(order: Order): { label: string; value: string }[] {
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

function buildPlainTextReceipt(order: Order, storeName: string, settings: PrinterSettings, storeMeta?: ReceiptStoreMeta): string {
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

export async function printReceiptBluetooth(
  order: Order,
  storeName: string,
  settings: PrinterSettings,
  storeMeta?: ReceiptStoreMeta,
): Promise<void> {
  const nav = navigator as BluetoothNavigator;
  if (!nav.bluetooth) {
    throw new Error('Browser ini belum mendukung printer Bluetooth langsung.');
  }

  let target: BluetoothDeviceLike | undefined = remembered ?? undefined;
  if (!target && settings.deviceId && nav.bluetooth.getDevices) {
    const known = await nav.bluetooth.getDevices();
    target = known.find((d) => d.id === settings.deviceId);
  }
  if (!target) {
    target = await nav.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: THERMAL_SERVICE_UUIDS,
    });
  }
  if (!target.gatt) {
    throw new Error('Perangkat tidak mendukung koneksi cetak GATT.');
  }

  const server = await target.gatt.connect().catch((error: unknown) => {
    // Off, out of range or swapped: the next tap shows the list again.
    forgetBluetoothPrinter();
    throw error;
  });
  remembered = target;
  const services = await server.getPrimaryServices();
  let writable: BluetoothGattCharacteristicLike | null = null;
  for (const service of services) {
    const chars = await service.getCharacteristics();
    writable = chars.find((c) => c.properties.write || c.properties.writeWithoutResponse) ?? null;
    if (writable) break;
  }
  if (!writable) {
    throw new Error('Printer terhubung tetapi saluran cetak ESC/POS tidak ditemukan. Gunakan Cetak via Browser.');
  }

  const text = buildPlainTextReceipt(order, storeName, settings, storeMeta);
  const encoded = new TextEncoder().encode(`\x1B\x40${text}`);
  const chunkSize = 100;
  for (let offset = 0; offset < encoded.length; offset += chunkSize) {
    await writable.writeValue(encoded.slice(offset, offset + chunkSize));
  }
}

export async function printTestBluetooth(storeName: string, settings: PrinterSettings): Promise<void> {
  const sampleOrder = {
    number: 'TEST',
    buyerName: 'Uji Cetak Printer',
    finalTotal: 15000,
    estimatedTotal: 15000,
    note: null,
    items: [
      {
        id: '1',
        productName: 'Contoh Barang',
        status: 'tersedia',
        requestedQuantity: '1',
        finalQuantity: '1',
        unit: 'pcs',
        unitPrice: 15000,
        estimatedSubtotal: 15000,
        finalSubtotal: 15000,
      },
    ],
  } as unknown as Order;
  await printReceiptBluetooth(sampleOrder, storeName, settings);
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

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** Prints a clean 58mm/80mm thermal receipt using an isolated hidden iframe. */
export function printReceiptBrowser(order: Order, storeName: string, settings: PrinterSettings, storeMeta?: ReceiptStoreMeta): void {
  if (typeof document === 'undefined') return;
  const widthCss = settings.paperWidth === '80mm' ? '80mm' : '58mm';
  const location = storeLocationLine(storeMeta);
  const metaHtml = receiptMetaLines(order)
    .map((meta) => `<div class="row"><span>${escapeHtml(meta.label)}</span><span>${escapeHtml(meta.value)}</span></div>`)
    .join('');
  const itemsHtml = order.items
    .filter((item) => item.status === 'tersedia')
    .map((item) => {
      const qty = formatQuantity(item.finalQuantity || item.requestedQuantity, item.unit);
      const subtotal = formatRupiah(item.finalSubtotal ?? item.estimatedSubtotal);
      return `
        <div class="item">
          <div class="name">${escapeHtml(item.productName)}</div>
          <div class="row">
            <span>${escapeHtml(qty)} x ${escapeHtml(formatRupiah(item.unitPrice))}</span>
            <span>${escapeHtml(subtotal)}</span>
          </div>
        </div>
      `;
    })
    .join('');

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Struk #${escapeHtml(String(order.number))}</title>
  <style>
    @page { size: ${widthCss} auto; margin: 4mm; }
    body { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: #111; margin: 0; padding: 8px; width: ${widthCss}; box-sizing: border-box; }
    .center { text-align: center; }
    .bold { font-weight: 700; }
    .divider { border-top: 1px dashed #444; margin: 8px 0; }
    .item { margin-bottom: 6px; }
    .name { font-weight: 700; }
    .row { display: flex; justify-content: space-between; gap: 8px; }
    .total { font-size: 14px; font-weight: 800; }
    .note { margin-top: 6px; font-size: 11px; }
    .footer { white-space: pre-line; padding-bottom: 12mm; }
  </style>
</head>
<body>
  <div class="center bold">${escapeHtml(storeName)}</div>
  ${location ? `<div class="center">${escapeHtml(location)}</div>` : ''}
  ${storeMeta?.slug ? `<div class="center">/${escapeHtml(storeMeta.slug)}</div>` : ''}
  <div class="divider"></div>
  ${metaHtml}
  <div class="divider"></div>
  ${itemsHtml}
  <div class="divider"></div>
  <div class="row total">
    <span>TOTAL</span>
    <span>${escapeHtml(formatRupiah(order.finalTotal ?? order.estimatedTotal))}</span>
  </div>
  ${order.note ? `<div class="note">Catatan: ${escapeHtml(order.note)}</div>` : ''}
  ${settings.footerNote.trim() ? `<div class="divider"></div><div class="center footer">${escapeHtml(settings.footerNote.trim())}</div>` : ''}
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument ?? iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    iframe.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  iframe.contentWindow.focus();
  iframe.contentWindow.print();
  setTimeout(() => iframe.remove(), 1500);
}

/** Builds plain-text lines for a 58mm (32 cols) or 80mm (42 cols) laundry basket tag. */
export function buildLaundryTagLines(order: Order, storeName: string, width = 32): string[] {
  const divider = '-'.repeat(width);
  const lines: string[] = [];
  for (const part of wrapLines(storeName.toUpperCase(), width)) lines.push(part);
  lines.push(divider);
  lines.push('TAG KERANJANG');
  lines.push(`Kode: ${order.code || `#${order.number}`}`);
  for (const part of wrapLines(`Pelanggan: ${order.buyerName}`, width)) lines.push(part);
  if (order.itemPieceCount != null) {
    lines.push(`Jumlah: ${order.itemPieceCount} potong`);
  }
  lines.push(divider);
  const items = order.items.filter((item) => item.status === 'tersedia');
  const shown = items.length > 0 ? items : order.items;
  for (const item of shown) {
    const qty = formatQuantity(item.finalQuantity || item.requestedQuantity, item.unit);
    for (const part of wrapLines(`- ${item.productName} (${qty})`, width)) lines.push(part);
  }
  lines.push(divider);
  if (order.pickupAt) {
    for (const part of wrapLines(`Selesai: ${receiptDate.format(new Date(order.pickupAt))} WIB`, width)) lines.push(part);
  }
  if (order.note) {
    for (const part of wrapLines(`Catatan: ${order.note}`, width)) lines.push(part);
  }
  return lines;
}

/** Encodes a compact ESC/POS laundry basket tag with double-height bold order code. */
export function buildLaundryTagEscPos(order: Order, storeName: string, settings: PrinterSettings): Uint8Array {
  const width = settings.paperWidth === '80mm' ? 42 : 32;
  const divider = '-'.repeat(width);
  const esc = '\x1B';
  const gs = '\x1D';
  const init = `${esc}@`;
  const boldOn = `${esc}E\x01`;
  const boldOff = `${esc}E\x00`;
  const doubleOn = `${gs}!\x11`;
  const normalSize = `${gs}!\x00`;
  const codeText = order.code || `#${order.number}`;

  const parts: string[] = [
    init,
    boldOn,
    ...wrapLines(storeName.toUpperCase(), width),
    boldOff,
    divider,
    'TAG KERANJANG',
    doubleOn,
    codeText,
    normalSize,
    ...wrapLines(`Pelanggan: ${order.buyerName}`, width),
  ];
  if (order.itemPieceCount != null) {
    parts.push(`Jumlah: ${order.itemPieceCount} potong`);
  }
  parts.push(divider);
  const items = order.items.filter((item) => item.status === 'tersedia');
  const shown = items.length > 0 ? items : order.items;
  for (const item of shown) {
    const qty = formatQuantity(item.finalQuantity || item.requestedQuantity, item.unit);
    parts.push(...wrapLines(`- ${item.productName} (${qty})`, width));
  }
  parts.push(divider);
  if (order.pickupAt) {
    parts.push(...wrapLines(`Selesai: ${receiptDate.format(new Date(order.pickupAt))} WIB`, width));
  }
  if (order.note) {
    parts.push(...wrapLines(`Catatan: ${order.note}`, width));
  }
  parts.push('', '', '');
  return new TextEncoder().encode(`${parts.join('\n')}\n`);
}

/** Prints a compact 58mm/80mm laundry basket tag using an isolated hidden iframe. */
export function printLaundryTagBrowser(order: Order, storeName: string, settings: PrinterSettings): void {
  if (typeof document === 'undefined') return;
  const widthCss = settings.paperWidth === '80mm' ? '80mm' : '58mm';
  const items = order.items.filter((item) => item.status === 'tersedia');
  const shown = items.length > 0 ? items : order.items;
  const itemsHtml = shown
    .map((item) => {
      const qty = formatQuantity(item.finalQuantity || item.requestedQuantity, item.unit);
      return `<div class="item">• ${escapeHtml(item.productName)} <strong>(${escapeHtml(qty)})</strong></div>`;
    })
    .join('');

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Tag Keranjang ${escapeHtml(order.code || `#${order.number}`)}</title>
  <style>
    @page { size: ${widthCss} auto; margin: 4mm; }
    body { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: #111; margin: 0; padding: 8px; width: ${widthCss}; box-sizing: border-box; }
    .center { text-align: center; }
    .bold { font-weight: 700; }
    .code { font-size: 22px; font-weight: 800; letter-spacing: 0.04em; text-align: center; margin: 6px 0; }
    .divider { border-top: 1px dashed #444; margin: 6px 0; }
    .row { display: flex; justify-content: space-between; gap: 8px; margin: 2px 0; }
    .item { margin: 3px 0; }
    .note { margin-top: 6px; font-size: 11px; }
  </style>
</head>
<body>
  <div class="center bold">${escapeHtml(storeName)}</div>
  <div class="center">TAG KERANJANG</div>
  <div class="code">${escapeHtml(order.code || `#${order.number}`)}</div>
  <div class="divider"></div>
  <div class="row"><span>Pelanggan</span><span class="bold">${escapeHtml(order.buyerName)}</span></div>
  ${order.itemPieceCount != null ? `<div class="row"><span>Jumlah</span><span class="bold">${order.itemPieceCount} potong</span></div>` : ''}
  ${order.pickupAt ? `<div class="row"><span>Selesai</span><span>${escapeHtml(receiptDate.format(new Date(order.pickupAt)))} WIB</span></div>` : ''}
  <div class="divider"></div>
  ${itemsHtml}
  ${order.note ? `<div class="divider"></div><div class="note">Catatan: ${escapeHtml(order.note)}</div>` : ''}
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument ?? iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    iframe.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  iframe.contentWindow.focus();
  iframe.contentWindow.print();
  setTimeout(() => iframe.remove(), 1500);
}

/** Prints a laundry basket tag via paired Bluetooth thermal printer if supported, otherwise opens browser print. */
export async function printLaundryTag(order: Order, storeName: string, settings: PrinterSettings): Promise<void> {
  if (!settings.deviceId || !isBluetoothSupported()) {
    printLaundryTagBrowser(order, storeName, settings);
    return;
  }
  const nav = navigator as BluetoothNavigator;
  const devices = (await nav.bluetooth?.getDevices?.()) ?? [];
  const target = devices.find((d) => d.id === settings.deviceId);
  if (!target?.gatt) {
    printLaundryTagBrowser(order, storeName, settings);
    return;
  }
  const server = await target.gatt.connect();
  const services = await server.getPrimaryServices();
  let writable: BluetoothGattCharacteristicLike | null = null;
  for (const service of services) {
    const chars = await service.getCharacteristics();
    for (const ch of chars) {
      if (ch.properties.writeWithoutResponse || ch.properties.write) {
        writable = ch;
        break;
      }
    }
    if (writable) break;
  }
  if (!writable) {
    printLaundryTagBrowser(order, storeName, settings);
    return;
  }
  const encoded = buildLaundryTagEscPos(order, storeName, settings);
  const chunkSize = 100;
  for (let offset = 0; offset < encoded.length; offset += chunkSize) {
    await writable.writeValue(encoded.slice(offset, offset + chunkSize));
  }
}
