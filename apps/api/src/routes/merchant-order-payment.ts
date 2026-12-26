import { type apiSchema } from '@bakulanku/shared';
import type { z } from 'zod';
import type { Handler } from './auth';
import { M } from './store-scope';
import { type MerchantOrderDeps } from './merchant-order-support';
import type { OrderFlow } from './merchant-order-flow';

/** Accepting or refusing the proof of an order paid up front. */
export function paymentOrderHandlers(deps: MerchantOrderDeps, flow: OrderFlow): Record<string, Handler> {
  const { judgePayment } = flow;
  return {
    [`POST ${M}/orders/:orderId/payment/accept`]: (request, reply) =>
      judgePayment(request, reply, { accept: true, channel: (request.body as z.infer<typeof apiSchema.paymentAcceptBody>).channel }),

    [`POST ${M}/orders/:orderId/payment/refuse`]: (request, reply) =>
      judgePayment(request, reply, { accept: false, reason: (request.body as z.infer<typeof apiSchema.paymentRefuseBody>).reason }),
  };
}
