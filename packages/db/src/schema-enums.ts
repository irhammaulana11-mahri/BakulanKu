/** PostgreSQL enums of the domain. */
import { CASH_DIRECTIONS, CASH_SOURCES, EXPENSE_CATEGORIES, GOODS_CATEGORIES, INVOICE_STATUSES, ORDER_PROOF_STATUSES, PLAN_REQUEST_STATUSES, ORDER_ACTORS, ORDER_ITEM_STATUSES, ORDER_SOURCES, ORDER_STATUSES, PAYMENT_CHANNELS, PAYMENT_METHODS, PAYMENT_STATUSES, PLANS, PRODUCT_KINDS, RECEIVABLE_KINDS, REGISTRATION_STATUSES, STOCK_MOVEMENT_KINDS, STORE_ROLES, SESSION_POLICIES, STORE_STATUSES, SUBSTITUTE_ANSWERS } from '@bakulanku/shared';
import { pgEnum } from 'drizzle-orm/pg-core';

export const storeRole = pgEnum('peran_toko', STORE_ROLES);

export const storeStatus = pgEnum('status_toko', STORE_STATUSES);

export const goodsCategory = pgEnum('jenis_dagangan', GOODS_CATEGORIES);

export const productKind = pgEnum('jenis_produk', PRODUCT_KINDS);

export const orderStatus = pgEnum('status_pesanan', ORDER_STATUSES);

export const orderActor = pgEnum('pelaku_pesanan', ORDER_ACTORS);

export const orderSource = pgEnum('sumber_pesanan', ORDER_SOURCES);

export const orderItemStatus = pgEnum('status_item', ORDER_ITEM_STATUSES);

export const substituteAnswer = pgEnum('persetujuan_pengganti', SUBSTITUTE_ANSWERS);

export const paymentMethod = pgEnum('metode_bayar', PAYMENT_METHODS);

export const paymentChannel = pgEnum('kanal_bayar', PAYMENT_CHANNELS);

export const paymentStatus = pgEnum('status_bayar', PAYMENT_STATUSES);

export const expenseCategory = pgEnum('kategori_pengeluaran', EXPENSE_CATEGORIES);

export const cashDirection = pgEnum('arah_kas', CASH_DIRECTIONS);

export const cashSource = pgEnum('sumber_kas', CASH_SOURCES);

export const receivableKind = pgEnum('jenis_piutang', RECEIVABLE_KINDS);

export const stockMovementKind = pgEnum('jenis_mutasi_stok', STOCK_MOVEMENT_KINDS);

export const plan = pgEnum('paket', PLANS);

export const billingCycle = pgEnum('siklus_tagihan', ['bulanan', 'tahunan']);

export const invoiceStatus = pgEnum('status_tagihan', INVOICE_STATUSES);

export const planRequestStatus = pgEnum('status_permohonan', PLAN_REQUEST_STATUSES);

export const orderProofStatus = pgEnum('status_bukti_pesanan', ORDER_PROOF_STATUSES);

export const registrationStatus = pgEnum('status_pendaftaran', REGISTRATION_STATUSES);

export const auditCategory = pgEnum('kategori_audit', ['akun', 'keuangan', 'akses_support', 'tagihan', 'pengaturan']);

export const auditResult = pgEnum('hasil_audit', ['berhasil', 'ditolak']);

export const sessionPolicy = pgEnum('kebijakan_sesi', SESSION_POLICIES);
