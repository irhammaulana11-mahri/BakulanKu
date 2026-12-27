/** Column helpers shared by every table definition. */
import { bigint, numeric, timestamp, uuid } from 'drizzle-orm/pg-core';

export const id = () => uuid('id').primaryKey().defaultRandom();

export const money = (name: string) => bigint(name, { mode: 'number' });

export const quantity = (name: string) => numeric(name, { precision: 10, scale: 3 });

export const at = (name: string) => timestamp(name, { withTimezone: true });

export const createdAt = () => at('dibuat_pada').notNull().defaultNow();

/** Stock amounts and unit sizes, always in a product's base unit. */
export const stockQuantity = (name: string) => numeric(name, { precision: 12, scale: 3 });
