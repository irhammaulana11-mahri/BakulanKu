/** What the plan request routes share: the dependencies, refusals, how a request is shown, and sending a proof file. */
import { schema as s, type Transaction } from '@bakulanku/db';
import { type apiSchema } from '@bakulanku/shared';
import { count, eq } from 'drizzle-orm';
import type { FastifyReply } from 'fastify';
import type { z } from 'zod';
import type { Services } from './auth';
import { fail } from './errors';
import type { ProofKey, ProofStorage } from '../proof-storage';
import { type StoreDeps } from './store-scope';

export interface PlanRequestDeps extends StoreDeps {
  proofs?: ProofStorage;
  notify?: Services['notify'];
  webUrl?: string;
}

export type Row = typeof s.planRequests.$inferSelect;

export type View = z.infer<typeof apiSchema.planRequest>;

export type Refusal = { status: number; code: string; message: string };

export type Outcome<T> = { ok: T } | { refused: Refusal };

export const OFF = ['bukti_belum_aktif', 'Bukti transfer belum bisa disimpan di server ini. Hubungi pengelola server.'] as const;

export const NOT_FOUND: Refusal = { status: 404, code: 'permohonan_tidak_ada', message: 'Permohonan tidak ditemukan.' };

export const FINISHED: Refusal = { status: 409, code: 'permohonan_sudah_selesai', message: 'Permohonan ini sudah selesai, jadi tidak bisa diubah lagi.' };

export const NO_PROOF_FILE: Refusal = { status: 404, code: 'bukti_tidak_ada', message: 'Bukti tidak ditemukan.' };

export const keyOf = (row: { storeId: string; id: string; contentType: string }): ProofKey => ({ storeId: row.storeId, id: row.id, type: row.contentType as ProofKey['type'] });

export const iso = (date: Date | null) => date?.toISOString() ?? null;

export const view = (row: Row, proofCount: number): View => ({
  id: row.id, plan: row.plan as View['plan'], cycle: row.cycle, amount: row.amount, status: row.status,
  createdAt: row.createdAt.toISOString(), reviewedAt: iso(row.reviewedAt), refusalReason: row.refusalReason, proofCount,
});

export const proofCountOf = async (tx: Transaction, requestId: string) =>
  (await tx.select({ n: count() }).from(s.paymentProofs).where(eq(s.paymentProofs.requestId, requestId)))[0]!.n;

export async function sendProof(reply: FastifyReply, proofs: ProofStorage, row: { storeId: string; id: string; contentType: string } | undefined) {
  const bytes = row ? await proofs.load(keyOf(row)) : null;
  if (!row || !bytes) return fail(reply, NO_PROOF_FILE.status, NO_PROOF_FILE.code, NO_PROOF_FILE.message);
  // Private and never kept: it is somebody's bank transfer.
  return reply
    .header('content-type', row.contentType)
    .header('content-disposition', 'inline')
    .header('content-security-policy', "default-src 'none'; sandbox")
    .header('x-content-type-options', 'nosniff')
    .header('cache-control', 'private, no-store')
    .send(bytes);
}
