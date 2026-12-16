/** Kasir open bills. Placeholder handlers keep the contract whole until the real ones replace them. */
import type { Handler } from './auth';
import { fail } from './errors';
import { M, type StoreDeps } from './store-scope';

const notAvailable: Handler = async (_request, reply) => fail(reply, 501, 'belum_tersedia', 'Fitur ini belum tersedia.');

export function posBillHandlers(_deps: StoreDeps): Record<string, Handler> {
  return {
    [`POST ${M}/pos-bills`]: notAvailable,
    [`GET ${M}/pos-bills`]: notAvailable,
    [`POST ${M}/pos-bills/:orderId/items`]: notAvailable,
    [`POST ${M}/pos-bills/:orderId/items/:itemId/cancel`]: notAvailable,
    [`POST ${M}/pos-bills/:orderId/pay`]: notAvailable,
    [`POST ${M}/pos-bills/:orderId/cancel`]: notAvailable,
  };
}
