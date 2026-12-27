/** Printer settings kept per store in this browser. */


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
