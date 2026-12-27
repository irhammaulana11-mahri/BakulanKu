/** Daily prices, expenses, cash book, reports, best sellers, low stock and shift schemas. */
import { z } from 'zod';
import { CASH_DIRECTIONS, CASH_SOURCES, EXPENSE_CATEGORIES, EXPENSE_CHANNELS, SHIFT_STATUSES, PAYMENT_CHANNELS, MANUAL_EXPENSE_CATEGORIES } from './constants';
import { rupiahSchema } from './money';
import { stockBalanceSchema, stockQuantitySchema } from './units';
import { id, date, dateTime, price, note, list, page } from './api-base';

/** Weighed and counted goods only; packaged goods keep their price on the product. */
export const dailyPriceList = z.object({
  date,
  items: z.array(z.object({
    productId: id, name: z.string(), unit: z.string(),
    price: price.nullable(), previousPrice: price.nullable(), checkedToday: z.boolean(),
  })),
});

export const dailyPriceBody = z.strictObject({
  // Sending an unchanged price marks it as checked today.
  items: z.array(z.strictObject({ productId: id, price })).min(1).max(200),
});

/* ---------- expenses and cash book ---------- */
export const dateRangeQuery = z.object({ from: date.optional(), to: date.optional(), ...page });

export const dateQuery = z.object({ date: date.optional() });

export const expenseBody = z.strictObject({
  /** `gaji` is left out: only payslips and advances write it. */
  category: z.enum(MANUAL_EXPENSE_CATEGORIES), amount: price, note: note.optional(), date: date.optional(),
  /** Left out means `tunai`: the money came out of the drawer. */
  channel: z.enum(EXPENSE_CHANNELS).optional(),
});

export const expense = z.object({
  id, category: z.enum(EXPENSE_CATEGORIES), amount: price, note: z.string().nullable(), date, channel: z.enum(EXPENSE_CHANNELS),
  voidedAt: dateTime.nullable(), createdAt: dateTime,
});

export const expenseList = list(expense);

export const cashEntry = z.object({
  id, direction: z.enum(CASH_DIRECTIONS), amount: price, source: z.enum(CASH_SOURCES),
  channel: z.enum(PAYMENT_CHANNELS).nullable(), orderId: id.nullable(), expenseId: id.nullable(),
  reversesId: id.nullable(), description: z.string().nullable(), date, createdAt: dateTime,
});

export const cashEntryList = list(cashEntry);

/**
 * Money in and out over a period, in the store's own days. `from` and `to` default to the first of this month and today; a period is at
 * most `CASH_REPORT_MAX_DAYS` days. A correction takes money off the side it corrected, so a voided expense is less money out.
 * This is a cash report: it is not a profit report (that needs what the goods cost, which comes with purchasing).
 */
export const CASH_REPORT_MAX_DAYS = 366;

export const cashReportQuery = z.object({ from: date.optional(), to: date.optional() });

export const cashReport = z.object({
  from: date, to: date, moneyIn: rupiahSchema, moneyOut: rupiahSchema, net: z.int(),
  /** Every day of the period that had any money, oldest first. */
  days: z.array(z.object({ date, moneyIn: rupiahSchema, moneyOut: rupiahSchema })),
  /** Money in by how it was paid; `channel` is null for entries that have none. */
  inByChannel: z.array(z.object({ channel: z.enum(PAYMENT_CHANNELS).nullable(), amount: rupiahSchema })),
  outByCategory: z.array(z.object({ category: z.enum(EXPENSE_CATEGORIES), amount: rupiahSchema })),
});

/**
 * Profit over a period, in the store's own days: what was sold (orders finished in the period), minus what those goods cost the
 * store (weighted average at the moment of handing over), minus running costs. Purchases ("kulakan") are NOT a running cost: they are
 * stock, and reach the report as cost of goods when sold. Lines whose cost is not known (stock was empty, or stock is not kept) are
 * counted apart and never guessed: `profit` covers only lines with a known cost, and `complete` says whether any line was left out.
 */
export const profitReport = z.object({
  from: date, to: date,
  sales: rupiahSchema,
  /** Sales of lines with a known cost; the profit is worked out over these. */
  salesWithCost: rupiahSchema,
  /** Sales of lines whose cost is not known. */
  salesWithoutCost: rupiahSchema,
  linesWithoutCost: z.int(),
  costOfGoods: rupiahSchema,
  grossProfit: z.int(),
  /** Expenses of the period that are not purchases, and not cancelled. */
  operatingExpenses: rupiahSchema,
  profit: z.int(),
  complete: z.boolean(),
  expensesByCategory: z.array(z.object({ category: z.enum(EXPENSE_CATEGORIES), amount: rupiahSchema })),
  /** Best first; only lines with a known cost. At most 20. */
  products: z.array(z.object({ productName: z.string(), sales: rupiahSchema, costOfGoods: rupiahSchema, profit: z.int() })),
});

/**
 * Best sellers of a period: per product what sold, what it brought in and what it earned. `source` narrows to the Kasir or to online
 * orders. A product whose cost is not known on every line has no cost and no profit, never a guess.
 */
export const BEST_SELLER_SORTS = ['quantity', 'sales', 'profit'] as const;

export const BEST_SELLER_SOURCES = ['all', 'kasir', 'online'] as const;

export const BEST_SELLER_MAX = 25;

export const bestSellersQuery = z.object({
  from: date.optional(), to: date.optional(),
  source: z.enum(BEST_SELLER_SOURCES).default('all'),
  sort: z.enum(BEST_SELLER_SORTS).default('quantity'),
  limit: z.coerce.number().int().min(1).max(BEST_SELLER_MAX).default(10),
});

/** The Excel file lists more than the screen: up to `BEST_SELLER_EXPORT_MAX` goods, same period, source and order. */
export const BEST_SELLER_EXPORT_MAX = 200;

export const bestSellersExportQuery = bestSellersQuery.omit({ limit: true });

export const bestSellers = z.object({
  from: date, to: date,
  source: z.enum(BEST_SELLER_SOURCES), sort: z.enum(BEST_SELLER_SORTS),
  /** Sales of every product of the period (with this source), so a share can be worked out for the listed ones. */
  totalSales: rupiahSchema,
  items: z.array(z.object({
    productId: id.nullable(), name: z.string(), unit: z.string(),
    /** In the base unit of the product: a dus of 12 counts as 12 pcs. */
    quantity: stockQuantitySchema,
    sales: rupiahSchema,
    cost: rupiahSchema.nullable(),
    profit: z.int().nullable(),
  })),
});

/** The same over every awake stall of one owner (Juragan): goods are merged by name and base unit; `byStall` says where they sold. */
export const stallsBestSellers = z.object({
  from: date, to: date,
  source: z.enum(BEST_SELLER_SOURCES), sort: z.enum(BEST_SELLER_SORTS),
  totalSales: rupiahSchema, stallCount: z.int(),
  items: z.array(z.object({
    name: z.string(), unit: z.string(), quantity: stockQuantitySchema, sales: rupiahSchema,
    cost: rupiahSchema.nullable(), profit: z.int().nullable(),
    byStall: z.array(z.object({ storeId: id, name: z.string(), quantity: stockQuantitySchema })),
  })),
});

export const LOW_STOCK_MAX = 10;

export const lowStockQuery = z.object({ limit: z.coerce.number().int().min(1).max(LOW_STOCK_MAX).default(5) });

/** Tracked, active goods that are empty (`habis`) or at or under their own minimum (`menipis`). The counts cover all of them; `items` the first few. */
export const lowStock = z.object({
  emptyCount: z.int().min(0), lowCount: z.int().min(0),
  items: z.array(z.object({
    productId: id, name: z.string(), unit: z.string(),
    onHand: stockBalanceSchema, minimum: stockQuantitySchema.nullable(),
    level: z.enum(['habis', 'menipis']),
  })),
});

/* ---------- cashier shifts (RSP-3C) ---------- */
export const SHIFT_NOTE_MAX = 300;

export const SHIFT_AMOUNT_MAX = 1_000_000_000;

export const shiftAmount = rupiahSchema.max(SHIFT_AMOUNT_MAX);

export const shiftOpenBody = z.strictObject({ openingFloat: shiftAmount });

/** `note` is required when the count differs from what the system expects; the server checks that, as it alone knows the expected cash. */
export const shiftCloseBody = z.strictObject({ countedCash: shiftAmount, note: z.string().trim().max(SHIFT_NOTE_MAX).optional() });

export const shift = z.object({
  id, cashierId: id, cashierName: z.string(), status: z.enum(SHIFT_STATUSES),
  openedAt: dateTime, closedAt: dateTime.nullable(), closedByName: z.string().nullable(),
  openingFloat: rupiahSchema,
  /** Known only once the shift is closed: the till is counted blind, so the cashier never sees it before. */
  expectedCash: z.int().nullable(), countedCash: rupiahSchema.nullable(), difference: z.int().nullable(),
  /** Money that came in during the shift without going into the drawer. */
  nonCash: z.object({ qris: rupiahSchema, transfer: rupiahSchema, bon: rupiahSchema }).nullable(),
  note: z.string().nullable(),
});

export const currentShift = z.object({
  shift: shift.nullable(),
  /** What the last closed shift counted: offered to the next cashier, who must confirm the figure when opening. Null before any shift. */
  suggestedOpeningFloat: rupiahSchema.nullable(),
});

export const shiftList = list(shift);

export const shiftListQuery = z.object({ ...page });

export const cashSummary = z.object({
  date, moneyIn: rupiahSchema, moneyOut: rupiahSchema, net: z.int(), unpaidOrders: rupiahSchema,
});
