/** Browser print window for receipts (the fallback when no thermal printer is paired). */
import { formatQuantity, formatRupiah } from '@bakulanku/shared';
import type { Order } from '@/lib/orders/board';
import { type PrinterSettings } from './printer-settings';
import { type ReceiptStoreMeta, storeLocationLine, receiptMetaLines } from './printer-receipt';

export function escapeHtml(value: string): string {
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
