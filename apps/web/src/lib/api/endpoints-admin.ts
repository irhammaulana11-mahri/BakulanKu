/** Platform admin routes: plan requests, verification, stores, users, audit, support, summary, settings, gateways. */
import { apiSchema as s } from '@bakulanku/shared';
import type { Endpoint } from './endpoint-types';

export const adminEndpoints = {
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
} as const satisfies Record<string, Endpoint>;
