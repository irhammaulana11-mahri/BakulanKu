/** Bluetooth thermal printing: pairing, the remembered device, and sending a receipt or a test page. */
import type { Order } from '@/lib/orders/board';
import { type PrinterSettings } from './printer-settings';
import { type ReceiptStoreMeta, buildPlainTextReceipt } from './printer-receipt';

export interface BluetoothNavigator extends Navigator {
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

export interface BluetoothGattCharacteristicLike {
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
