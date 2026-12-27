/** Laundry tags: the tag text, ESC/POS bytes, browser print and the print entry point. */
import { formatQuantity } from '@bakulanku/shared';
import type { Order } from '@/lib/orders/board';
import { type PrinterSettings } from './printer-settings';
import { receiptDate, wrapLines } from './printer-receipt';
import { type BluetoothNavigator, type BluetoothGattCharacteristicLike, isBluetoothSupported } from './printer-bluetooth';
import { escapeHtml } from './printer-browser';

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
