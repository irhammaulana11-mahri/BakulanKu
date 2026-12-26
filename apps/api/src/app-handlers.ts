/** Every route handler, built from the services; the contract says which ones are real. */
import { adminHandlers } from './routes/admin';
import { adminAuditHandlers } from './routes/admin-audit';
import { adminStoresHandlers } from './routes/admin-stores';
import { staffHandlers } from './routes/staff';
import { purchaseHandlers } from './routes/purchases';
import { bestSellerHandlers } from './routes/best-sellers';
import { cashierShiftHandlers } from './routes/cashier-shifts';
import { lowStockHandlers } from './routes/low-stock';
import { profitHandlers } from './routes/profit';
import { customerHandlers } from './routes/customers';
import { stallHandlers } from './routes/stalls';
import { stockTransferHandlers } from './routes/stock-transfers';
import { stockTakeHandlers } from './routes/stock-takes';
import { adminBillingHandlers } from './routes/admin-billing';
import { adminSubscriptionHandlers } from './routes/admin-subscription';
import { adminBackupHandlers } from './routes/admin-backups';
import { adminSummaryHandlers } from './routes/admin-summary';
import { adminSupportHandlers } from './routes/admin-support';
import { adminLoginHandlers } from './routes/admin-login';
import { adminTotpHandlers } from './routes/admin-totp';
import { platformSettingsHandlers } from './routes/platform-settings';
import { authHandlers, type Handler, type Services } from './routes/auth';
import { cashBookHandlers } from './routes/cash-book';
import { catalogHandlers } from './routes/catalog';
import { expenseHandlers } from './routes/expenses';
import { bankAccountHandlers } from './routes/bank-account';
import { qrisHandlers } from './routes/qris';
import { waGatewayHandlers } from './routes/wa-gateway';
import { waSettingsHandlers } from './routes/wa-settings';
import { billingHandlers } from './routes/billing';
import { planRequestHandlers } from './routes/plan-requests';
import { storeSettingsHandlers } from './routes/store-settings';
import { stockHandlers } from './routes/stock';
import { publicStoreHandlers } from './routes/public-store';
import { productPhotoHandlers } from './routes/product-photos';
import { buyerOrderHandlers } from './routes/buyer-orders';
import { attendanceHandlers } from './routes/attendance';
import { blockedNumberHandlers } from './routes/blocked-numbers';
import { payrollHandlers } from './routes/payroll';
import { workerHandlers } from './routes/workers';
import { merchantOrderHandlers } from './routes/merchant-orders';
import { orderPaymentHandlers } from './routes/order-payments';
import { pickupHandlers } from './routes/pickups';
import { posBillHandlers } from './routes/pos-bills';
import { posSaleHandlers } from './routes/pos-sales';
import { registrationHandlers } from './routes/registration';

export function buildHandlers(services: Services): Record<string, Handler> {
  return {
    ...authHandlers(services),
    ...registrationHandlers({ db: services.db, otp: services.otp, now: services.now ?? (() => new Date()), proofs: services.proofs, deviceSecret: services.deviceSecret }),
    ...adminHandlers({
      db: services.db, now: services.now ?? (() => new Date()), webUrl: services.webUrl ?? 'http://localhost:3000', proofs: services.proofs,
      notify: services.notify ?? (async () => { throw new Error('No notification queue configured'); }),
    }),
    ...adminStoresHandlers({
      db: services.db, now: services.now ?? (() => new Date()),
      notify: services.notify ?? (async () => { throw new Error('No notification queue configured'); }),
    }),
    ...adminAuditHandlers({ db: services.db }),
    ...adminSupportHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...adminSubscriptionHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...adminBillingHandlers({ db: services.db, now: services.now ?? (() => new Date()), totp: services.totp }),
    ...adminBackupHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...adminSummaryHandlers({ db: services.db, now: services.now ?? (() => new Date()), waHealth: services.waHealth, waFailures: services.waFailures }),
    ...(services.totp && adminLoginHandlers({ db: services.db, totp: services.totp, now: services.now ?? (() => new Date()), deviceSecret: services.deviceSecret })),
    ...(services.totp && adminTotpHandlers({ db: services.db, totp: services.totp, now: services.now ?? (() => new Date()) })),
    ...platformSettingsHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...storeSettingsHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...bankAccountHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...qrisHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...waSettingsHandlers({ db: services.db, now: services.now ?? (() => new Date()), seal: services.waSeal, test: services.waTest }),
    ...waGatewayHandlers({ db: services.db, now: services.now ?? (() => new Date()), seal: services.waSeal, test: services.waTest, production: services.production ?? false }),
    ...billingHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...planRequestHandlers({ db: services.db, now: services.now ?? (() => new Date()), proofs: services.proofs, notify: services.notify, webUrl: services.webUrl }),
    ...catalogHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...stockHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...publicStoreHandlers({ db: services.db, now: services.now ?? (() => new Date()), photos: services.photos }),
    ...posSaleHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...posBillHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...productPhotoHandlers({ db: services.db, now: services.now ?? (() => new Date()), photos: services.photos }),
    ...(services.orders && buyerOrderHandlers({
      db: services.db, gate: services.orders, otp: services.otp, now: services.now ?? (() => new Date()), notify: services.notify,
      webUrl: services.webUrl ?? 'http://localhost:3000',
    })),
    ...(services.orders && pickupHandlers({ db: services.db, gate: services.orders, now: services.now ?? (() => new Date()), notify: services.notify })),
    ...expenseHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...cashBookHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...stockTakeHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...stallHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...stockTransferHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...customerHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...profitHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...bestSellerHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...lowStockHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...cashierShiftHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...purchaseHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...staffHandlers({ db: services.db, now: services.now ?? (() => new Date()), notify: services.notify, webUrl: services.webUrl }),
    ...blockedNumberHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...workerHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...attendanceHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...payrollHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...orderPaymentHandlers({
      db: services.db, now: services.now ?? (() => new Date()), proofs: services.proofs, notify: services.notify, webUrl: services.webUrl, gate: services.orders,
    }),
    ...merchantOrderHandlers({
      db: services.db, now: services.now ?? (() => new Date()), notify: services.notify, webUrl: services.webUrl, gate: services.orders,
    }),
  };
}
