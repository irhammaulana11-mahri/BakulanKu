/** Multi-unit selling: stock is always kept in the product's base unit. */
import { z } from 'zod';
import { parseQuantity, type Quantity } from './quantity';

/** Matches DECIMAL(12,3), the type of stock and of a selling unit's content. */
export const stockQuantitySchema = z
  .string()
  .regex(/^\d{1,9}(\.\d{1,3})?$/, 'Jumlah stok tidak valid (paling banyak 3 angka di belakang koma)');
export type StockQuantity = z.infer<typeof stockQuantitySchema>;

/** Unit names are free text, kept lowercase and trimmed as the database requires. */
export const unitNameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Nama satuan wajib diisi')
  .max(20, 'Nama satuan paling banyak 20 huruf');

/** A stock balance may be negative: goods handed over are recorded even if the books were short. */
export const stockBalanceSchema = z.string().regex(/^-?\d{1,9}(\.\d{1,3})?$/);

const MAX_THOUSANDTHS = 999_999_999_999n;

/** Parses a stock quantity or balance into integer thousandths of the base unit. */
export function parseStock(value: string): bigint {
  const parsed = stockBalanceSchema.parse(value);
  const [whole = '0', fraction = ''] = parsed.replace('-', '').split('.');
  const thousandths = BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, '0'));
  return parsed.startsWith('-') ? -thousandths : thousandths;
}

/** Writes integer thousandths back as a balance string, e.g. -1500n -> "-1.5". */
export function formatStock(value: bigint): string {
  return value < 0n ? `-${formatThousandths(-value)}` : formatThousandths(value);
}

function formatThousandths(value: bigint): StockQuantity {
  const fraction = (value % 1000n).toString().padStart(3, '0').replace(/0+$/, '');
  return `${value / 1000n}${fraction && `.${fraction}`}`;
}

/**
 * Converts a quantity of a selling unit into base units, e.g. 3 renceng of 10 -> 30 sachet.
 * Never rounds: stock that cannot be represented exactly is an error.
 */
export function toBaseQuantity(quantity: Quantity, unitContent: StockQuantity): StockQuantity {
  const content = parseStock(stockQuantitySchema.parse(unitContent));
  if (content === 0n) throw new RangeError('Unit content must be greater than zero');
  const millionths = parseQuantity(quantity) * content;
  if (millionths % 1000n !== 0n) throw new RangeError('Converted stock needs more than 3 decimals');
  const result = millionths / 1000n;
  if (result > MAX_THOUSANDTHS) throw new RangeError('Converted stock is too large');
  return formatThousandths(result);
}
