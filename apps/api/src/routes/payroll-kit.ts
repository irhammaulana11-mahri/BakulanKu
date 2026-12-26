/** Writing the audit row of a payroll action, reading pay rules, and cancelling a slip. */
import { schema as s, type Transaction } from '@bakulanku/db';
import { type apiSchema } from '@bakulanku/shared';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { context, Refused } from './store-scope';
import { type Slip, NO_SLIP, ruleView, storedView, type Req } from './payroll-support';

export const audit = (tx: Transaction, request: Req, action: string, objectType: string, objectId: string, detail: Record<string, unknown>, extra: { reason?: string; result?: 'berhasil' | 'ditolak' } = {}) => {
  const { store, userId } = context(request);
  return tx.insert(s.auditLogs).values({
    actorUserId: userId, actorRole: store.role, action, result: extra.result ?? 'berhasil', category: 'keuangan', storeId: store.storeId,
    objectType, objectId, reason: extra.reason, detail,
  });
};
export const refusalOf = (action: string, objectType: string, objectId?: string) => ({ action, category: 'keuangan' as const, objectType, objectId });

export const rulesOf = async (tx: Transaction, workerId: string, today: string) => {
  const rows = await tx.select().from(s.payRules).where(eq(s.payRules.workerId, workerId)).orderBy(desc(s.payRules.effectiveFrom));
  const current = rows.find((row) => row.effectiveFrom <= today);
  return { current: current ? ruleView(current) : null, history: rows.map(ruleView) };
};

/** A refusal is returned, not thrown, so the transaction commits and keeps the audit row of the refused attempt (rule 4). */
export async function cancelSlip(tx: Transaction, request: Req, now: Date): Promise<Slip | Refused> {
  const { payslipId } = request.params as { payslipId: string };
  const { reason } = request.body as z.infer<typeof apiSchema.reasonBody>;
  const { store, userId } = context(request);
  const refuse = async (status: number, code: string, answer: string) => {
    await audit(tx, request, 'slip.batal', 'slip_gaji', payslipId, { code }, { reason, result: 'ditolak' });
    return new Refused(status, code, answer);
  };
  const [slip] = await tx.select().from(s.payslips).where(and(eq(s.payslips.id, payslipId), eq(s.payslips.storeId, store.storeId))).for('update');
  if (!slip) return refuse(404, NO_SLIP.code, NO_SLIP.message);
  if (slip.status === 'dibatalkan') return refuse(409, 'sudah_dibatalkan', 'Slip gaji ini sudah dibatalkan.');

  if (slip.expenseId) {
    const [original] = await tx.select().from(s.cashEntries).where(and(
      eq(s.cashEntries.storeId, store.storeId), eq(s.cashEntries.expenseId, slip.expenseId), sql`${s.cashEntries.reversesId} is null`));
    if (!original) throw new Error(`payslip ${slip.id} has no cash entry`);
    const [corrected] = await tx.select({ id: s.cashEntries.id }).from(s.cashEntries).where(eq(s.cashEntries.reversesId, original.id));
    if (corrected) return refuse(409, 'kas_sudah_dikoreksi', 'Uang keluar untuk slip ini sudah dikoreksi di buku kas.');
    await tx.insert(s.cashEntries).values({
      storeId: store.storeId, direction: 'masuk', amount: original.amount, source: 'koreksi', expenseId: slip.expenseId,
      reversesId: original.id, description: reason, date: original.date, recordedBy: userId,
    });
    await tx.update(s.expenses).set({ voidedAt: now, voidedBy: userId }).where(eq(s.expenses.id, slip.expenseId));
  }
  // The instalments go back to the advances they came from.
  const instalments = await tx.select().from(s.payslipLines).where(and(eq(s.payslipLines.payslipId, slip.id), eq(s.payslipLines.kind, 'kasbon')));
  for (const line of instalments) {
    if (line.advanceId) await tx.update(s.advances).set({ balance: sql`${s.advances.balance} + ${line.amount}` }).where(eq(s.advances.id, line.advanceId));
  }
  const [done] = await tx.update(s.payslips).set({ status: 'dibatalkan', cancelledBy: userId, cancelledAt: now }).where(eq(s.payslips.id, slip.id)).returning();
  await audit(tx, request, 'slip.batal', 'slip_gaji', slip.id, { total: slip.total, workerId: slip.workerId, from: slip.periodStart, to: slip.periodEnd }, { reason });
  return (await storedView(tx, [done!]))[0]!;
}
