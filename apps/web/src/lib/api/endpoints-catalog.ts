/** Categories, products, stock and daily price routes. */
import { apiSchema as s } from '@bakulanku/shared';
import { MERCHANT_BASE as M, type Endpoint } from './endpoint-types';

export const catalogEndpoints = {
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
} as const satisfies Record<string, Endpoint>;
