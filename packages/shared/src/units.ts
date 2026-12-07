/** Multi-unit selling: stock is always kept in the product's base unit. */
import { z } from 'zod';
import { parseQuantity, type Quantity } from './quantity';

/** Matches DECIMAL(12,3), the type of stock and of a selling unit's content. */
export const stockQuantitySchema = z
  .string()
  .regex(/^\d{1,9}(\.\d{1,3})?$/, 'Jumlah stok tidak valid (paling banyak 3 angka di belakang koma)');
export type StockQuantity = z.infer<typeof stockQuantitySchema>;

const MAX_THOUSANDTHS = 999_999_999_999n;

function parseStockQuantity(value: StockQuantity): bigint {
  const [whole = '0', fraction = ''] = stockQuantitySchema.parse(value).split('.');
  return BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, '0'));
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
  const content = parseStockQuantity(unitContent);
  if (content === 0n) throw new RangeError('Unit content must be greater than zero');
  const millionths = parseQuantity(quantity) * content;
  if (millionths % 1000n !== 0n) throw new RangeError('Converted stock needs more than 3 decimals');
  const result = millionths / 1000n;
  if (result > MAX_THOUSANDTHS) throw new RangeError('Converted stock is too large');
  return formatThousandths(result);
}
