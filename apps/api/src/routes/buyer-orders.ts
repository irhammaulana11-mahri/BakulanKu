/**
 * C12 + T18: ordering without an account, following the order by its secret link, cancelling it.
 * Everything runs in the buyer's database context; prices are always read here, never accepted.
 * The handlers live in `buyer-order-*.ts`; this file puts them together.
 */
import type { Handler } from './auth';
import { changeOrderHandlers } from './buyer-order-changes';
import { confirmOrderHandlers } from './buyer-order-confirmation';
import { createOrderHandlers } from './buyer-order-create';
import { lookupOrderHandlers } from './buyer-order-lookup';
import type { BuyerOrderDeps } from './buyer-order-support';

export { canAddTo, type BuyerOrderDeps } from './buyer-order-support';

export function buyerOrderHandlers(deps: BuyerOrderDeps): Record<string, Handler> {
  return {
    ...createOrderHandlers(deps),
    ...lookupOrderHandlers(deps),
    ...changeOrderHandlers(deps),
    ...confirmOrderHandlers(deps),
  };
}
