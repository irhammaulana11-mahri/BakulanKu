/**
 * C13 + T20: the merchant's side of an order. Every status change goes through the shared state
 * machine, with the order row locked. WhatsApp messages are queued after the change is committed.
 * The handlers live in `merchant-order-*.ts`; this file puts them together.
 */
import type { Handler } from './auth';
import { createOrderFlow } from './merchant-order-flow';
import { listOrderHandlers } from './merchant-order-list';
import { paymentOrderHandlers } from './merchant-order-payment';
import { statusOrderHandlers } from './merchant-order-status';
import type { MerchantOrderDeps } from './merchant-order-support';

export { PICKUP_REPEAT_MS } from './merchant-order-pricing';
export { view, views } from './merchant-order-views';
export type { MerchantOrderDeps } from './merchant-order-support';

export function merchantOrderHandlers(deps: MerchantOrderDeps): Record<string, Handler> {
  const flow = createOrderFlow(deps);
  return {
    ...listOrderHandlers(deps, flow),
    ...paymentOrderHandlers(deps, flow),
    ...statusOrderHandlers(deps, flow),
  };
}
