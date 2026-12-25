/**
 * Browser-side list of API routes. It mirrors apps/api/src/routes/contract.ts using the same
 * shared zod schemas, without pulling server code into the bundle. test/api-endpoints.test.ts
 * fails if the two drift apart.
 */
import { apiSchema as s } from '@bakulanku/shared';
import type { z } from 'zod';

export interface Endpoint {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Path as written in the contract, e.g. /v1/stores/:slug */
  path: string;
  params?: z.ZodType;
  query?: z.ZodType;
  body?: z.ZodType;
  /** Absent for 204 No Content. */
  response?: z.ZodType;
  /** The route requires an Idempotency-Key header. */
  idempotent?: true;
  /** The route accepts the secret order link token (X-Order-Token). */
  orderToken?: true;
}

const M = '/v1/merchant/stores/:storeId';

export const endpoints = {
  /* auth */
  requestOtp: { method: 'POST', path: '/v1/auth/otp/request', body: s.otpRequestBody, response: s.otpSent },
  adminLogin: { method: 'POST', path: '/v1/admin/auth/login', body: s.adminLoginBody, response: s.sessionResponse },
  verifyOtp: { method: 'POST', path: '/v1/auth/otp/verify', body: s.otpVerifyBody, response: s.sessionResponse },
  requestReauth: { method: 'POST', path: '/v1/auth/reauth/request', response: s.otpSent },
  verifyReauth: { method: 'POST', path: '/v1/auth/reauth/verify', body: s.reauthBody, response: s.reauthDone },
  logout: { method: 'POST', path: '/v1/auth/logout' },
  logoutAll: { method: 'POST', path: '/v1/auth/logout-all' },
  listSignedInDevices: { method: 'GET', path: '/v1/auth/sessions', response: s.signedInDeviceList },
  endSignedInDevice: { method: 'DELETE', path: '/v1/auth/sessions/:sessionId', params: s.params.sessionId },
  getMe: { method: 'GET', path: '/v1/me', response: s.meResponse },
  updateMe: { method: 'PATCH', path: '/v1/me', body: s.userProfileBody, response: s.userSchema },

  /* merchant registration */
  listMarkets: { method: 'GET', path: '/v1/markets', response: s.marketList },
  createRegistration: {
    method: 'POST', path: '/v1/merchant-registrations', body: s.registrationBody, response: s.registrationCreated,
  },
  merchantRegistrationPhoto: {
    method: 'POST', path: '/v1/merchant-registrations/:registrationId/photo', params: s.params.registrationId, body: s.stallPhotoBody,
  },
  resendRegistrationOtp: {
    method: 'POST', path: '/v1/merchant-registrations/:registrationId/otp', params: s.params.registrationId, response: s.otpSent,
  },
  verifyRegistration: {
    method: 'POST', path: '/v1/merchant-registrations/:registrationId/verify', params: s.params.registrationId,
    body: s.registrationVerifyBody, response: s.registrationStatus,
  },
  getRegistration: {
    method: 'GET', path: '/v1/merchant-registrations/:registrationId', params: s.params.registrationId, response: s.registrationStatus,
  },

  /* admin: plan requests */
  adminListPlanRequests: { method: 'GET', path: '/v1/admin/plan-requests', query: s.adminPlanRequestQuery, response: s.adminPlanRequestList },
  adminApprovePlanRequest: { method: 'POST', path: '/v1/admin/plan-requests/:requestId/approve', params: s.params.adminPlanRequest, response: s.adminPlanRequest },
  adminRefusePlanRequest: { method: 'POST', path: '/v1/admin/plan-requests/:requestId/refuse', params: s.params.adminPlanRequest, body: s.planRequestRefuseBody, response: s.adminPlanRequest },
  /** The answer is the file itself, opened by address. */
  adminGetPlanProof: { method: 'GET', path: '/v1/admin/plan-requests/:requestId/proof/:proofId', params: s.params.adminPlanProof },
  /* admin verification */
  listRegistrations: {
    method: 'GET', path: '/v1/admin/merchant-registrations', query: s.adminRegistrationQuery, response: s.adminRegistrationList,
  },
  /** The answer is the picture itself: it goes into an `<img src>`, not through the api client. */
  adminRegistrationPhoto: {
    method: 'GET', path: '/v1/admin/merchant-registrations/:registrationId/photo', params: s.params.registrationId,
  },
  adminSlugSuggestions: {
    method: 'GET', path: '/v1/admin/merchant-registrations/:registrationId/slug-suggestions', params: s.params.registrationId,
    response: s.slugSuggestions,
  },
  approveRegistration: {
    method: 'POST', path: '/v1/admin/merchant-registrations/:registrationId/approve', params: s.params.registrationId,
    body: s.approveBody, response: s.approveResponse,
  },
  rejectRegistration: {
    method: 'POST', path: '/v1/admin/merchant-registrations/:registrationId/reject', params: s.params.registrationId,
    body: s.reasonBody,
  },
  cancelRegistration: {
    method: 'POST', path: '/v1/admin/merchant-registrations/:registrationId/cancel', params: s.params.registrationId,
    body: s.reasonBody,
  },

  /* admin: stores and users (W-07a) */
  listAdminStores: { method: 'GET', path: '/v1/admin/stores', query: s.adminStoreQuery, response: s.adminStoreList },
  getAdminStore: { method: 'GET', path: '/v1/admin/stores/:targetStoreId', params: s.params.adminStoreId, response: s.adminStore },
  setAdminStoreStatus: { method: 'POST', path: '/v1/admin/stores/:targetStoreId/status', params: s.params.adminStoreId, body: s.storeStatusBody, response: s.adminStore },
  listAdminStoreReviews: {
    method: 'GET', path: '/v1/admin/stores/:targetStoreId/reviews', params: s.params.adminStoreId, query: s.storeReviewQuery, response: s.adminStoreReviewList,
  },
  deleteAdminStoreReview: { method: 'DELETE', path: '/v1/admin/stores/:targetStoreId/reviews/:reviewId', params: s.params.adminStoreReview, body: s.reasonBody },
  listAdminUsers: { method: 'GET', path: '/v1/admin/users', query: s.adminUserQuery, response: s.adminUserList },
  getAdminUser: { method: 'GET', path: '/v1/admin/users/:userId', params: s.params.adminUserId, response: s.adminUser },

  /* admin: audit log (W-07b) */
  listAdminAudit: { method: 'GET', path: '/v1/admin/audit', query: s.adminAuditQuery, response: s.adminAuditList },

  /* admin: support access and today's order counts of one store */
  openSupportAccess: { method: 'POST', path: '/v1/admin/stores/:targetStoreId/support-access', params: s.params.adminStoreId, body: s.supportAccessBody, response: s.supportAccess },
  getSupportAccess: { method: 'GET', path: '/v1/admin/stores/:targetStoreId/support-access', params: s.params.adminStoreId, response: s.supportAccessState },
  getAdminSubscription: { method: 'GET', path: '/v1/admin/stores/:targetStoreId/subscription', params: s.params.adminStoreId, response: s.adminSubscription },
  changeSubscription: { method: 'POST', path: '/v1/admin/stores/:targetStoreId/subscription/change', params: s.params.adminStoreId, body: s.subscriptionChangeBody, response: s.adminSubscription },
  getPlanPrices: { method: 'GET', path: '/v1/admin/platform/prices', response: s.planPriceList },
  changePlanPrices: { method: 'PUT', path: '/v1/admin/platform/prices', body: s.planPriceChangeBody, response: s.planPriceList },
  getPlatformBankAccount: { method: 'GET', path: '/v1/admin/platform/bank-account', response: s.platformBankAccount },
  changePlatformBankAccount: { method: 'PUT', path: '/v1/admin/platform/bank-account', body: s.platformBankAccountBody, response: s.platformBankAccount },
  createInvoice: { method: 'POST', path: '/v1/admin/stores/:targetStoreId/invoices', params: s.params.adminStoreId, body: s.invoiceCreateBody, response: s.adminSubscription },
  markInvoicePaid: { method: 'POST', path: '/v1/admin/stores/:targetStoreId/invoices/:invoiceId/mark-paid', params: s.params.adminInvoice, body: s.invoiceMarkPaidBody, response: s.adminSubscription },
  cancelInvoice: { method: 'POST', path: '/v1/admin/stores/:targetStoreId/invoices/:invoiceId/cancel', params: s.params.adminInvoice, body: s.invoiceCancelBody, response: s.adminSubscription },
  getAdminStoreOrdersToday: { method: 'GET', path: '/v1/admin/stores/:targetStoreId/orders-today', params: s.params.adminStoreId, response: s.adminStoreOrdersToday },

  /* admin: summary (W-07c) */
  getAdminWaFailures: { method: 'GET', path: '/v1/admin/whatsapp-failures', response: s.adminWaFailures },
  getAdminBackups: { method: 'GET', path: '/v1/admin/backups', response: s.databaseBackupList },
  requestAdminBackup: { method: 'POST', path: '/v1/admin/backups', response: s.databaseBackup },
  getAdminBackupSettings: { method: 'GET', path: '/v1/admin/backups/settings', response: s.backupSettings },
  saveAdminBackupSettings: { method: 'PUT', path: '/v1/admin/backups/settings', body: s.backupSettingsBody, response: s.backupSettings },
  verifyAdminBackup: { method: 'POST', path: '/v1/admin/backups/:backupId/verify', params: s.params.adminBackup, response: s.databaseBackup },
  getAdminSummary: { method: 'GET', path: '/v1/admin/summary', response: s.adminSummary },

  /* admin second factor */
  getAdminTotp: { method: 'GET', path: '/v1/admin/totp', response: s.totpState },
  verifyAdminTotp: { method: 'POST', path: '/v1/admin/totp/verify', body: s.totpVerifyBody },

  /* platform settings */
  getSupportContact: { method: 'GET', path: '/v1/support-contact', response: s.supportContact },
  getPublicPlanPrices: { method: 'GET', path: '/v1/plan-prices', response: s.publicPlanPrices },
  getPlatformSettings: { method: 'GET', path: '/v1/admin/settings', response: s.platformSettings },
  savePlatformSettings: {
    method: 'PUT', path: '/v1/admin/settings', body: s.platformSettingsBody, response: s.platformSettings,
  },

  /* platform WhatsApp gateways */
  getWaGateways: { method: 'GET', path: '/v1/admin/wa-gateways', response: s.waGatewayList },
  saveWaGateway: {
    method: 'PUT', path: '/v1/admin/wa-gateways/:gatewayId', params: s.params.waGateway, body: s.waGatewayBody, response: s.waGatewayList,
  },
  testWaGateway: { method: 'POST', path: '/v1/admin/wa-gateways/:gatewayId/test', params: s.params.waGateway, response: s.waTestQueued },
  activateWaGateway: { method: 'POST', path: '/v1/admin/wa-gateways/:gatewayId/activate', params: s.params.waGateway, response: s.waGatewayList },
  deactivateWaGateways: { method: 'POST', path: '/v1/admin/wa-gateways/deactivate', response: s.waGatewayList },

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

  /* categories, products, stock and daily prices */
  listCategories: { method: 'GET', path: `${M}/categories`, params: s.params.storeId, response: s.categoryList },
  createCategory: { method: 'POST', path: `${M}/categories`, params: s.params.storeId, body: s.categoryBody, response: s.category },
  updateCategory: {
    method: 'PATCH', path: `${M}/categories/:categoryId`, params: s.params.storeCategory, body: s.categoryPatchBody,
    response: s.category,
  },
  listProducts: { method: 'GET', path: `${M}/products`, params: s.params.storeId, query: s.productQuery, response: s.productList },
  createProduct: { method: 'POST', path: `${M}/products`, params: s.params.storeId, body: s.productBody, response: s.product },
  updateProduct: {
    method: 'PATCH', path: `${M}/products/:productId`, params: s.params.storeProduct, body: s.productPatchBody, response: s.product,
  },
  getRecipe: { method: 'GET', path: `${M}/products/:productId/recipe`, params: s.params.storeProduct, response: s.recipe },
  setRecipe: { method: 'PUT', path: `${M}/products/:productId/recipe`, params: s.params.storeProduct, body: s.recipeBody, response: s.recipe },
  putProductPhoto: {
    method: 'PUT', path: `${M}/products/:productId/photo`, params: s.params.storeProduct, body: s.productPhotoBody, response: s.productPhotoSaved,
  },
  deleteProductPhoto: { method: 'DELETE', path: `${M}/products/:productId/photo`, params: s.params.storeProduct },
  /** The answer is the picture itself: it goes into an `<img src>` (see `photoUrl`), not through the api client; listed so the contract and this list stay one-to-one. */
  getProductPhoto: { method: 'GET', path: `${M}/products/:productId/photo/:photoId`, params: s.params.storeProductPhoto },
  listStockMovements: {
    method: 'GET', path: `${M}/products/:productId/stock-movements`, params: s.params.storeProduct, query: s.stockMovementQuery,
    response: s.stockMovementList,
  },
  adjustStock: {
    method: 'POST', path: `${M}/stock-adjustments`, params: s.params.storeId, body: s.stockAdjustmentBody,
    response: s.stockAdjustmentResult, idempotent: true,
  },
  getWaSettings: { method: 'GET', path: `${M}/wa-settings`, params: s.params.storeId, response: s.waSettings },
  changeWaSettings: { method: 'PUT', path: `${M}/wa-settings`, params: s.params.storeId, body: s.waSettingsBody, response: s.waSettings },
  releaseWaSettings: { method: 'DELETE', path: `${M}/wa-settings`, params: s.params.storeId, response: s.waSettings },
  testWaSettings: { method: 'POST', path: `${M}/wa-settings/test`, params: s.params.storeId, response: s.waTestQueued },
  listStaff: { method: 'GET', path: `${M}/staff`, params: s.params.storeId, response: s.staffList },
  addStaff: { method: 'POST', path: `${M}/staff`, params: s.params.storeId, body: s.staffCreateBody, response: s.staffMember },
  changeStaff: { method: 'PATCH', path: `${M}/staff/:staffUserId`, params: s.params.storeStaff, body: s.staffUpdateBody, response: s.staffMember },
  removeStaff: { method: 'DELETE', path: `${M}/staff/:staffUserId`, params: s.params.storeStaff },
  getMerchantBilling: { method: 'GET', path: `${M}/billing`, params: s.params.storeId, response: s.merchantBilling },
  listPlanRequests: { method: 'GET', path: `${M}/billing/requests`, params: s.params.storeId, response: s.planRequestList },
  createPlanRequest: { method: 'POST', path: `${M}/billing/requests`, params: s.params.storeId, body: s.planRequestCreateBody, response: s.planRequest },
  uploadPlanProof: { method: 'POST', path: `${M}/billing/requests/:requestId/proof`, params: s.params.storePlanRequest, body: s.proofBody, response: s.proofSaved },
  submitPlanRequest: { method: 'POST', path: `${M}/billing/requests/:requestId/submit`, params: s.params.storePlanRequest, response: s.planRequest },
  cancelPlanRequest: { method: 'POST', path: `${M}/billing/requests/:requestId/cancel`, params: s.params.storePlanRequest, response: s.planRequest },
  /** The answer is the file itself (an image or a PDF), opened by address, not through the api client. */
  getPlanProof: { method: 'GET', path: `${M}/billing/requests/:requestId/proof/:proofId`, params: s.params.storePlanProof },
  getQris: { method: 'GET', path: `${M}/qris`, params: s.params.storeId, response: s.storeQris },
  saveQris: { method: 'PUT', path: `${M}/qris`, params: s.params.storeId, body: s.storeQrisBody, response: s.storeQris },
  removeQris: { method: 'DELETE', path: `${M}/qris`, params: s.params.storeId },
  getBankAccount: { method: 'GET', path: `${M}/bank-account`, params: s.params.storeId, response: s.bankAccount },
  changeBankAccount: { method: 'PUT', path: `${M}/bank-account`, params: s.params.storeId, body: s.bankAccountBody, response: s.bankAccount },
  getSettings: { method: 'GET', path: `${M}/settings`, params: s.params.storeId, response: s.storeSettings },
  updateSettings: {
    method: 'PATCH', path: `${M}/settings`, params: s.params.storeId, body: s.storeSettingsBody, response: s.storeSettings,
  },
  getStoreProfile: { method: 'GET', path: `${M}/profile`, params: s.params.storeId, response: s.storeProfile },
  updateStoreProfile: {
    method: 'PATCH', path: `${M}/profile`, params: s.params.storeId, body: s.storeProfileBody, response: s.storeProfile,
  },
  reactivateStore: { method: 'POST', path: `${M}/reactivate`, params: s.params.storeId, response: s.storeProfile },
  listDailyPrices: {
    method: 'GET', path: `${M}/daily-prices`, params: s.params.storeId, query: s.dateQuery, response: s.dailyPriceList,
  },
  saveDailyPrices: {
    method: 'PUT', path: `${M}/daily-prices`, params: s.params.storeId, body: s.dailyPriceBody, response: s.dailyPriceList,
  },

  /* expenses and cash book */
  listExpenses: {
    method: 'GET', path: `${M}/expenses`, params: s.params.storeId, query: s.dateRangeQuery, response: s.expenseList,
  },
  createExpense: {
    method: 'POST', path: `${M}/expenses`, params: s.params.storeId, body: s.expenseBody, response: s.expense, idempotent: true,
  },
  voidExpense: {
    method: 'POST', path: `${M}/expenses/:expenseId/void`, params: s.params.storeExpense, body: s.reasonBody, response: s.expense,
  },
  listCashEntries: {
    method: 'GET', path: `${M}/cash/entries`, params: s.params.storeId, query: s.dateRangeQuery, response: s.cashEntryList,
  },
  getCashSummary: {
    method: 'GET', path: `${M}/cash/summary`, params: s.params.storeId, query: s.dateQuery, response: s.cashSummary,
  },
  /** The answer is an Excel file, so it is fetched by `downloadCashExcel` and not by the api client; listed so the contract and this list stay one-to-one. */
  /** Same for the stock report: fetched by the download helper, listed so the contract and this list stay one-to-one. */
  exportStockReport: { method: 'GET', path: `${M}/stock/export`, params: s.params.storeId, query: s.cashReportQuery },
  exportCashReport: { method: 'GET', path: `${M}/cash/export`, params: s.params.storeId, query: s.cashReportQuery },
  listWorkers: { method: 'GET', path: `${M}/workers`, params: s.params.storeId, response: s.workerList },
  addWorker: { method: 'POST', path: `${M}/workers`, params: s.params.storeId, body: s.workerBody, response: s.worker },
  updateWorker: { method: 'PATCH', path: `${M}/workers/:workerId`, params: s.params.storeWorker, body: s.workerPatchBody, response: s.worker },
  getAttendanceMonth: { method: 'GET', path: `${M}/attendance`, params: s.params.storeId, query: s.attendanceQuery, response: s.attendanceMonth },
  getTeamRecap: { method: 'GET', path: `${M}/team/recap`, params: s.params.storeId, query: s.attendanceQuery, response: s.teamRecap },
  setAttendance: { method: 'PUT', path: `${M}/workers/:workerId/attendance/:date`, params: s.params.storeWorkerDate, body: s.attendanceBody, response: s.attendanceDay },
  getMyAttendance: { method: 'GET', path: `${M}/attendance/me`, params: s.params.storeId, response: s.myAttendance },
  clockIn: { method: 'POST', path: `${M}/attendance/me/clock-in`, params: s.params.storeId, response: s.attendanceDay },
  clockOut: { method: 'POST', path: `${M}/attendance/me/clock-out`, params: s.params.storeId, response: s.attendanceDay },
  getPayRule: { method: 'GET', path: `${M}/workers/:workerId/pay-rule`, params: s.params.storeWorker, response: s.payRuleState },
  setPayRule: { method: 'PUT', path: `${M}/workers/:workerId/pay-rule`, params: s.params.storeWorker, body: s.payRuleBody, response: s.payRuleState },
  previewPayslip: { method: 'POST', path: `${M}/payslips/preview`, params: s.params.storeId, body: s.payslipPreviewBody, response: s.payslip },
  payPayslip: { method: 'POST', path: `${M}/payslips`, params: s.params.storeId, body: s.payslipPayBody, response: s.payslip, idempotent: true },
  listPayslips: { method: 'GET', path: `${M}/payslips`, params: s.params.storeId, query: s.payslipQuery, response: s.payslipList },
  cancelPayslip: { method: 'POST', path: `${M}/payslips/:payslipId/cancel`, params: s.params.storePayslip, body: s.reasonBody, response: s.payslip },
  listAdvances: { method: 'GET', path: `${M}/workers/:workerId/advances`, params: s.params.storeWorker, response: s.advanceList },
  addAdvance: { method: 'POST', path: `${M}/workers/:workerId/advances`, params: s.params.storeWorker, body: s.advanceBody, response: s.advance, idempotent: true },
  getMyPayslips: { method: 'GET', path: `${M}/payslips/me`, params: s.params.storeId, response: s.payslipList },
  listStalls: { method: 'GET', path: `${M}/stalls`, params: s.params.storeId, response: s.stallList },
  getStallsCashReport: { method: 'GET', path: `${M}/stalls/cash-report`, params: s.params.storeId, query: s.cashReportQuery, response: s.stallsCashReport },
  addStall: { method: 'POST', path: `${M}/stalls`, params: s.params.storeId, body: s.stallBody, response: s.stallItem },
  getStallStock: { method: 'GET', path: `${M}/stalls/stock`, params: s.params.storeId, query: s.stallStockQuery, response: s.stallStock },
  listStockTransfers: { method: 'GET', path: `${M}/stalls/transfers`, params: s.params.storeId, response: s.stockTransferList },
  createStockTransfer: { method: 'POST', path: `${M}/stalls/transfers`, params: s.params.storeId, body: s.transferBody, idempotent: true, response: s.stockTransfer },
  voidStockTransfer: { method: 'POST', path: `${M}/stalls/transfers/:transferId/void`, params: s.params.storeTransfer, body: s.reasonBody, response: s.stockTransfer },
  copyProductToStall: { method: 'POST', path: `${M}/stalls/product-copy`, params: s.params.storeId, body: s.productCopyBody, response: s.productCopyResult },
  listCustomers: { method: 'GET', path: `${M}/customers`, params: s.params.storeId, query: s.customerQuery, response: s.customerList },
  addCustomer: { method: 'POST', path: `${M}/customers`, params: s.params.storeId, body: s.customerBody, response: s.customer },
  getCustomer: { method: 'GET', path: `${M}/customers/:customerId`, params: s.params.storeCustomer, response: s.customer },
  changeCustomer: { method: 'PATCH', path: `${M}/customers/:customerId`, params: s.params.storeCustomer, body: s.customerPatchBody, response: s.customer },
  listCreditEntries: { method: 'GET', path: `${M}/customers/:customerId/entries`, params: s.params.storeCustomer, query: s.creditEntryQuery, response: s.creditEntryList },
  addDebt: { method: 'POST', path: `${M}/customers/:customerId/debts`, params: s.params.storeCustomer, body: s.debtBody, response: s.customer, idempotent: true },
  addPayment: { method: 'POST', path: `${M}/customers/:customerId/payments`, params: s.params.storeCustomer, body: s.paymentBody, response: s.customer, idempotent: true },
  reverseCreditEntry: { method: 'POST', path: `${M}/customers/:customerId/entries/:entryId/reverse`, params: s.params.customerEntry, body: s.reasonBody, response: s.customer },
  listSuppliers: { method: 'GET', path: `${M}/suppliers`, params: s.params.storeId, query: s.supplierQuery, response: s.supplierList },
  addSupplier: { method: 'POST', path: `${M}/suppliers`, params: s.params.storeId, body: s.supplierBody, response: s.supplier },
  changeSupplier: { method: 'PATCH', path: `${M}/suppliers/:supplierId`, params: s.params.storeSupplier, body: s.supplierPatchBody, response: s.supplier },
  listPurchases: { method: 'GET', path: `${M}/purchases`, params: s.params.storeId, query: s.dateRangeQuery, response: s.purchaseList },
  addPurchase: { method: 'POST', path: `${M}/purchases`, params: s.params.storeId, body: s.purchaseBody, response: s.purchase, idempotent: true },
  getPurchase: { method: 'GET', path: `${M}/purchases/:purchaseId`, params: s.params.storePurchase, response: s.purchase },
  voidPurchase: { method: 'POST', path: `${M}/purchases/:purchaseId/void`, params: s.params.storePurchase, body: s.reasonBody, response: s.purchase },
  listStockTakes: { method: 'GET', path: `${M}/stock-takes`, params: s.params.storeId, query: s.dateRangeQuery, response: s.stockTakeList },
  startStockTake: { method: 'POST', path: `${M}/stock-takes`, params: s.params.storeId, body: s.stockTakeBody, response: s.stockTake },
  getStockTake: { method: 'GET', path: `${M}/stock-takes/:stockTakeId`, params: s.params.storeStockTake, response: s.stockTake },
  countStockTake: { method: 'PATCH', path: `${M}/stock-takes/:stockTakeId/counts`, params: s.params.storeStockTake, body: s.stockTakeCountBody, response: s.stockTake },
  finishStockTake: { method: 'POST', path: `${M}/stock-takes/:stockTakeId/finish`, params: s.params.storeStockTake, response: s.stockTake },
  getProfitReport: { method: 'GET', path: `${M}/profit/report`, params: s.params.storeId, query: s.cashReportQuery, response: s.profitReport },
  getCurrentShift: { method: 'GET', path: `${M}/shifts/current`, params: s.params.storeId, response: s.currentShift },
  listShifts: { method: 'GET', path: `${M}/shifts`, params: s.params.storeId, query: s.shiftListQuery, response: s.shiftList },
  openShift: { method: 'POST', path: `${M}/shifts`, params: s.params.storeId, body: s.shiftOpenBody, idempotent: true, response: s.shift },
  closeShift: { method: 'POST', path: `${M}/shifts/:shiftId/close`, params: s.params.storeShift, body: s.shiftCloseBody, response: s.shift },
  getLowStock: { method: 'GET', path: `${M}/stock/low`, params: s.params.storeId, query: s.lowStockQuery, response: s.lowStock },
  exportStallsBestSellers: { method: 'GET', path: `${M}/stalls/best-sellers/export`, params: s.params.storeId, query: s.bestSellersExportQuery },
  getStallsBestSellers: { method: 'GET', path: `${M}/stalls/best-sellers`, params: s.params.storeId, query: s.bestSellersQuery, response: s.stallsBestSellers },
  exportBestSellers: { method: 'GET', path: `${M}/reports/best-sellers/export`, params: s.params.storeId, query: s.bestSellersExportQuery },
  getBestSellers: { method: 'GET', path: `${M}/reports/best-sellers`, params: s.params.storeId, query: s.bestSellersQuery, response: s.bestSellers },
  getCashReport: {
    method: 'GET', path: `${M}/cash/report`, params: s.params.storeId, query: s.cashReportQuery, response: s.cashReport,
  },
  reverseCashEntry: {
    method: 'POST', path: `${M}/cash/entries/:entryId/reverse`, params: s.params.storeCashEntry, body: s.reasonBody,
    response: s.cashEntry,
  },
} as const satisfies Record<string, Endpoint>;

export type Endpoints = typeof endpoints;
export type EndpointName = keyof Endpoints;
