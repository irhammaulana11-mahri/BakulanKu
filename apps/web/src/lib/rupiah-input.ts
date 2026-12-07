/** Typing rupiah on a phone: digits only, shown with thousand dots. */

const MAX_DIGITS = 12;

export function parseRupiahInput(text: string): number | null {
  const digits = text.replace(/\D/g, '').replace(/^0+/, '').slice(0, MAX_DIGITS);
  return digits ? Number(digits) : null;
}

export function formatRupiahInput(amount: number | null): string {
  if (amount === null) return '';
  return String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
