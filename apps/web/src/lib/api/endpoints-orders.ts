/** Public catalogue, buyer orders and merchant order routes. */
import { apiSchema as s } from '@bakulanku/shared';
import { MERCHANT_BASE as M, type Endpoint } from './endpoint-types';

export const orderEndpoints = {
  /* public catalogue and buyer orders */
  searchStores: { method: 'GET', path: '/v1/search/stores', query: s.storeSearchQuery, response: s.storeSearchResult },
  getStore: { method: 'GET', path: '/v1/stores/:slug', params: s.params.slug, response: s.publicStore },
  listStoreProducts: {
    method: 'GET', path: '/v1/stores/:slug/products', params: s.params.slug, query: s.catalogQuery, response: s.publicProductList,
  },
  /** Same: the picture of a product in the public catalogue. */
  getPublicProductPhoto: { method: 'GET', path: '/v1/stores/:slug/products/:productId/photo/:photoId', params: s.params.publicProductPhoto },
  listStoreReviews: { method: 'GET', path: '/v1/stores/:slug/reviews', params: s.params.slug, query: s.storeReviewQuery, response: s.storeReviewList },
  createOrder: {
    method: 'POST', path: '/v1/stores/:slug/orders', params: s.params.slug, body: s.createOrderBody,
    response: s.orderCreated, idempotent: true,
  },
  lookupOrder: { method: 'POST', path: '/v1/orders/lookup', body: s.orderLookupBody, response: s.orderLookup },
  getOrder: { method: 'GET', path: '/v1/orders/:orderId', params: s.params.orderId, response: s.order, orderToken: true },
  cancelOrder: {
    method: 'POST', path: '/v1/orders/:orderId/cancel', params: s.params.orderId, body: s.reasonBody,
    response: s.order, orderToken: true,
  },
  uploadOrderProof: {
    method: 'POST', path: '/v1/orders/:orderId/proof', params: s.params.orderId, body: s.proofBody, response: s.orderProofSaved, orderToken: true,
  },
  getOrderProof: { method: 'GET', path: '/v1/orders/:orderId/proof/:proofId', params: s.params.orderProof, orderToken: true },
  answerSubstitutions: {
    method: 'POST', path: '/v1/orders/:orderId/substitutions', params: s.params.orderId, body: s.substitutionBody,
    response: s.order, orderToken: true,
  },
  submitOrderReview: {
    method: 'POST', path: '/v1/orders/:orderId/review', params: s.params.orderId, body: s.storeReviewBody,
    response: s.order, orderToken: true,
  },

  /* merchant orders */
  listMerchantOrders: {
    method: 'GET', path: `${M}/orders`, params: s.params.storeId, query: s.orderQuery, response: s.merchantOrderList,
  },
  getMerchantOrder: { method: 'GET', path: `${M}/orders/:orderId`, params: s.params.storeOrder, response: s.merchantOrder },
  getStockReport: { method: 'GET', path: `${M}/stock/report`, params: s.params.storeId, query: s.cashReportQuery, response: s.stockReport },
  resendOrderMessage: { method: 'POST', path: `${M}/orders/:orderId/resend-message`, params: s.params.storeOrder, response: s.merchantOrder },
  acceptOrder: { method: 'POST', path: `${M}/orders/:orderId/accept`, params: s.params.storeOrder, response: s.merchantOrder },
  getMerchantOrderProof: { method: 'GET', path: `${M}/orders/:orderId/proof/:proofId`, params: s.params.storeOrderProof },
  acceptPayment: {
    method: 'POST', path: `${M}/orders/:orderId/payment/accept`, params: s.params.storeOrder, body: s.paymentAcceptBody, response: s.merchantOrder,
  },
  refusePayment: {
    method: 'POST', path: `${M}/orders/:orderId/payment/refuse`, params: s.params.storeOrder, body: s.paymentRefuseBody, response: s.merchantOrder,
  },
  withdrawSubstitute: {
    method: 'POST', path: `${M}/orders/:orderId/items/:itemId/withdraw-substitute`, params: s.params.storeOrderItem,
    response: s.merchantOrder,
  },
  confirmPrice: {
    method: 'POST', path: `${M}/orders/:orderId/confirm-price`, params: s.params.storeOrder, body: s.confirmPriceBody,
    response: s.merchantOrder,
  },
  setOrderStatus: {
    method: 'POST', path: `${M}/orders/:orderId/status`, params: s.params.storeOrder, body: s.orderStatusBody,
    response: s.merchantOrder,
  },
  requestFindOrders: { method: 'POST', path: '/v1/orders/find/request', body: s.findOrdersBody, response: s.otpSent },
  verifyFindOrders: { method: 'POST', path: '/v1/orders/find/verify', body: s.findOrdersVerifyBody, response: s.foundOrders },
  myOrders: { method: 'GET', path: '/v1/me/orders', response: s.foundOrders },
  resendConfirmation: { method: 'POST', path: '/v1/orders/:orderId/resend-confirmation', params: s.params.orderId, response: s.confirmationResent, orderToken: true },
  addOnOrder: { method: 'POST', path: '/v1/orders/:orderId/add-on', params: s.params.orderId, body: s.addOnBody, response: s.orderCreated, orderToken: true },
  confirmPhone: { method: 'POST', path: '/v1/orders/:orderId/confirm-phone', params: s.params.orderId, body: s.confirmPhoneBody, response: s.order, orderToken: true },
  listBlockedNumbers: { method: 'GET', path: `${M}/blocked-numbers`, params: s.params.storeId, response: s.blockedNumberList },
  blockNumber: { method: 'POST', path: `${M}/blocked-numbers`, params: s.params.storeId, body: s.blockNumberBody, response: s.blockedNumber },
  unblockNumber: { method: 'DELETE', path: `${M}/blocked-numbers/:blockedId`, params: s.params.storeBlocked },
  cancelMerchantOrder: {
    method: 'POST', path: `${M}/orders/:orderId/cancel`, params: s.params.storeOrder, body: s.merchantCancelBody,
    response: s.merchantOrder,
  },
  createPosSale: {
    method: 'POST', path: `${M}/pos-sales`, params: s.params.storeId, body: s.posSaleBody, response: s.merchantOrder, idempotent: true,
  },
  listPosSales: { method: 'GET', path: `${M}/pos-sales`, params: s.params.storeId, query: s.posSalesQuery, response: s.posSaleList },
  voidPosSale: {
    method: 'POST', path: `${M}/pos-sales/:orderId/void`, params: s.params.storeOrder, body: s.reasonBody, response: s.merchantOrder,
  },
  openPosBill: {
    method: 'POST', path: `${M}/pos-bills`, params: s.params.storeId, body: s.posBillOpenBody, response: s.merchantOrder, idempotent: true,
  },
  listPosBills: { method: 'GET', path: `${M}/pos-bills`, params: s.params.storeId, response: s.posBillList },
  addPosBillItems: {
    method: 'POST', path: `${M}/pos-bills/:orderId/items`, params: s.params.storeOrder, body: s.posBillItemsBody,
    response: s.merchantOrder, idempotent: true,
  },
  cancelPosBillItem: {
    method: 'POST', path: `${M}/pos-bills/:orderId/items/:itemId/cancel`, params: s.params.storeOrderItem, response: s.merchantOrder,
  },
  payPosBill: {
    method: 'POST', path: `${M}/pos-bills/:orderId/pay`, params: s.params.storeOrder, body: s.posBillPayBody,
    response: s.merchantOrder, idempotent: true,
  },
  cancelPosBill: {
    method: 'POST', path: `${M}/pos-bills/:orderId/cancel`, params: s.params.storeOrder, body: s.reasonBody, response: s.merchantOrder,
  },
  completePickup: { method: 'POST', path: `${M}/pickups`, params: s.params.storeId, body: s.pickupBody, response: s.merchantOrder },
} as const satisfies Record<string, Endpoint>;
