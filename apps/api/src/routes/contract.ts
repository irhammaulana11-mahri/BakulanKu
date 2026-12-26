/**
 * The MVP API. Implementing a route means adding its handler; the shape here is the agreement.
 * The routes live in `contract-*.ts`, grouped by area; this file puts them together in the same order.
 */
import { adminRoutes } from './contract-admin';
import { authRoutes } from './contract-auth';
import { type RouteContract } from './contract-base';
import { catalogRoutes } from './contract-catalog';
import { moneyRoutes } from './contract-money';
import { moreRoutes } from './contract-more';
import { orderRoutes } from './contract-orders';

export { XLSX_TYPE, type RouteContract } from './contract-base';

export const contract: RouteContract[] = [
  ...authRoutes,
  ...adminRoutes,
  ...orderRoutes,
  ...catalogRoutes,
  ...moneyRoutes,
  ...moreRoutes,
];
