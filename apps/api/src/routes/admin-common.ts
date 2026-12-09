/** What the read-only admin views (W-07a, W-07b) share: the admin of the request, and one place that answers refusals. */
import { withContext, type Database, type Transaction } from '@bakulanku/db';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { refusalFor } from '../db-errors';
import { Refused, fail } from './errors';

export interface AdminDeps {
  db: Database;
}

export const adminOf = (request: FastifyRequest) => request.session!.user.id;
export const escapeLike = (text: string) => text.replace(/[\\%_]/g, '\\$&');
export const badInput = () => new Refused(400, 'input_tidak_valid', 'Data yang dikirim tidak lengkap atau salah');

export async function asAdmin<T>(deps: AdminDeps, request: FastifyRequest, reply: FastifyReply,
  work: (tx: Transaction, adminId: string) => Promise<T>) {
  try {
    return await withContext(deps.db, { userId: adminOf(request) }, (tx) => work(tx, adminOf(request)));
  } catch (error) {
    if (error instanceof Refused) return fail(reply, error.status, error.code, error.answer);
    const refusal = refusalFor(error);
    if (refusal) return fail(reply, refusal.status, refusal.code, refusal.message);
    throw error;
  }
}
