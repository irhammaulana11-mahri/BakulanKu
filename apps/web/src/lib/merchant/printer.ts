/** Receipt and laundry-tag printing: settings, Bluetooth thermal printers, and the browser print fallback. The code lives in the printer-*.ts files. */
export { type PaperWidth, type PrinterSettings, FOOTER_NOTE_MAX, loadPrinterSettings, savePrinterSettings } from './printer-settings';
export { type ReceiptStoreMeta, wrapLines, buildReceiptWhatsAppText, buildWhatsAppReceiptUrl } from './printer-receipt';
export { isBluetoothSupported, forgetBluetoothPrinter, pairBluetoothPrinter, printReceiptBluetooth, printTestBluetooth } from './printer-bluetooth';
export { printReceiptBrowser } from './printer-browser';
export { buildLaundryTagLines, buildLaundryTagEscPos, printLaundryTagBrowser, printLaundryTag } from './printer-laundry';
