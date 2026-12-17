import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetBluetoothPrinter, printReceiptBluetooth, wrapLines, type PrinterSettings } from '@/lib/merchant/printer';
import type { Order } from '@/lib/orders/board';

const order = { number: 7, buyerName: 'Bu Sari', buyerPhone: '-', finalTotal: 5000, estimatedTotal: 5000, note: null, items: [] } as unknown as Order;
const settings: PrinterSettings = { deviceId: null, deviceName: null, paperWidth: '58mm', footerNote: 'Terima kasih!\nSemoga berkah.' };

function fakePrinter() {
  const sent: string[] = [];
  const characteristic = { properties: { write: true }, writeValue: async (value: Uint8Array) => { sent.push(new TextDecoder().decode(value)); } };
  const server = { getPrimaryServices: async () => [{ getCharacteristics: async () => [characteristic] }] };
  const connect = vi.fn(async () => server);
  const device = { id: 'p1', name: 'RPP02N', gatt: { connected: false, connect, disconnect: () => {} } };
  const requestDevice = vi.fn(async () => device);
  return { sent, connect, requestDevice };
}

describe('printing over Bluetooth', () => {
  let printer: ReturnType<typeof fakePrinter>;
  beforeEach(() => {
    printer = fakePrinter();
    vi.stubGlobal('navigator', { bluetooth: { requestDevice: printer.requestDevice } });
  });
  afterEach(() => { forgetBluetoothPrinter(); vi.unstubAllGlobals(); });

  it('asks for the printer once, then reuses it for the next receipts', async () => {
    await printReceiptBluetooth(order, 'Lapak A', settings);
    await printReceiptBluetooth(order, 'Lapak A', settings);
    expect(printer.requestDevice).toHaveBeenCalledTimes(1);
    expect(printer.connect).toHaveBeenCalledTimes(2);
  });

  it('asks again after the printer is forgotten', async () => {
    await printReceiptBluetooth(order, 'Lapak A', settings);
    forgetBluetoothPrinter();
    await printReceiptBluetooth(order, 'Lapak A', settings);
    expect(printer.requestDevice).toHaveBeenCalledTimes(2);
  });

  it('asks again after the remembered printer cannot be reached', async () => {
    await printReceiptBluetooth(order, 'Lapak A', settings);
    printer.connect.mockRejectedValueOnce(new Error('mati'));
    await expect(printReceiptBluetooth(order, 'Lapak A', settings)).rejects.toThrow();
    await printReceiptBluetooth(order, 'Lapak A', settings);
    expect(printer.requestDevice).toHaveBeenCalledTimes(2);
  });

  it('prints every footer line, centred, and feeds the paper past the cutter', async () => {
    await printReceiptBluetooth(order, 'Lapak A', settings);
    const text = printer.sent.join('');
    expect(text).toContain('\x1Ba\x01Terima kasih!\nSemoga berkah.\n\x1Ba\x00');
    expect(text.endsWith('\n\n\n\n')).toBe(true);
  });
});

describe('wrapLines', () => {
  it('keeps the breaks the owner typed and never cuts a word that fits', () => {
    expect(wrapLines('satu dua tiga\n\nempat', 8)).toEqual(['satu dua', 'tiga', '', 'empat']);
  });
  it('splits a word longer than the paper', () => {
    expect(wrapLines('abcdefghij', 4)).toEqual(['abcd', 'efgh', 'ij']);
  });
});
