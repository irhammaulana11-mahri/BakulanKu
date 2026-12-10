/**
 * Employee accounts. Only the owner (`karyawan.kelola`: sensitive, so a fresh WhatsApp code and an audit row for refusals come
 * from the guard). An employee is an ordinary user with an `anggota_toko` row of role `karyawan`; what they may do is the fixed
 * everyday set plus the grants stored here, and `hasPermission` ignores any grant outside `GRANTABLE_PERMISSIONS`. Every change and its
 * audit row are one transaction. Audit rows hold no phone number. Removing someone deletes only their membership of this store:
 * they lose access at once (the guard reads the membership on every request) and the orders, cash and audit history stay.
 */
import { constraintOf } from '../db-errors';
import { schema as s, type Transaction } from '@bakulanku/db';
import { GRANTABLE_PERMISSIONS, apiSchema, limitsFor, staffInvitedMessage } from '@bakulanku/shared';
import { and, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { maskPhone } from './admin-stores';
import type { Handler } from './auth';
import { fail } from './errors';
import { context, inStore, M, type StoreDeps } from './store-scope';

type Member = z.infer<typeof apiSchema.staffMember>;
type Grants = Partial<Record<(typeof GRANTABLE_PERMISSIONS)[number], boolean>>;

export interface StaffDeps extends StoreDeps {
  notify?: (message: { to: string; text: string; storeId: string }) => Promise<void>;
  webUrl?: string;
}

const NOT_ADDABLE = { code: 'nomor_tidak_bisa_ditambahkan', message: 'Nomor ini tidak bisa ditambahkan sebagai karyawan.' };
const LIMIT = { code: 'batas_karyawan', message: 'Jumlah karyawan sudah sampai batas paket Anda. Cabut seorang karyawan atau naikkan paket.' };
const MAX_ADDITIONS_PER_HOUR = 10;
const TOO_MANY = { code: 'terlalu_sering', message: 'Terlalu banyak penambahan karyawan dalam satu jam. Coba lagi nanti.' };
const NOT_FOUND = { code: 'karyawan_tidak_ditemukan', message: 'Karyawan tidak ditemukan di toko ini.' };

const allSwitches = (given: Grants) =>
  Object.fromEntries(GRANTABLE_PERMISSIONS.map((permission) => [permission, given[permission] === true])) as Member['grants'];

/** Only what is on: an unset switch and an off switch are the same thing, so the row never grows stale keys. */
const stored = (given: Grants): Grants =>
  Object.fromEntries(GRANTABLE_PERMISSIONS.filter((permission) => given[permission] === true).map((permission) => [permission, true]));

async function memberOf(tx: Transaction, storeId: string, userId: string): Promise<Member | undefined> {
  const [row] = await tx.select({
    userId: s.memberships.userId, name: s.users.name, displayName: s.memberships.displayName, phone: s.users.phone, grants: s.memberships.grants, createdAt: s.memberships.createdAt,
  }).from(s.memberships).innerJoin(s.users, eq(s.users.id, s.memberships.userId))
    .where(and(eq(s.memberships.storeId, storeId), eq(s.memberships.userId, userId), eq(s.memberships.role, 'karyawan')));
  // What the owner typed, never the account's own name: that belongs to the person and would tell which numbers have accounts.
  return row && { userId: row.userId, name: row.displayName ?? row.name, phone: maskPhone(row.phone), grants: allSwitches(row.grants), createdAt: row.createdAt.toISOString() };
}

export function staffHandlers(deps: StaffDeps): Record<string, Handler> {
  return {
    [`GET ${M}/staff`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { store } = context(request);
      const rows = await tx.select({ userId: s.memberships.userId }).from(s.memberships)
        .where(and(eq(s.memberships.storeId, store.storeId), eq(s.memberships.role, 'karyawan'))).orderBy(s.memberships.createdAt);
      const items: Member[] = [];
      for (const row of rows) items.push((await memberOf(tx, store.storeId, row.userId))!);
      return { items, limit: limitsFor(store, deps.now()).employees };
    }),

    [`POST ${M}/staff`]: async (request, reply) => {
      const { store, userId } = context(request);
      const body = request.body as z.infer<typeof apiSchema.staffCreateBody>;
      let storeName = '';
      const outcome = await inStore(deps, request, reply, async (tx): Promise<{ refused: { status: number; code: string; message: string } } | { member: Member }> => {
        const refuse = (status: number, why: { code: string; message: string }, reason: string) =>
          tx.insert(s.auditLogs).values({
            actorUserId: userId, actorRole: store.role, action: 'karyawan.ditambah', category: 'akun', result: 'ditolak', storeId: store.storeId,
            objectType: 'toko', objectId: store.storeId, detail: { reason },
          }).then(() => ({ refused: { status, ...why } }));
        // Two additions at once must not both pass the limit: the store row is the lock.
        const [row] = await tx.select({ name: s.stores.name }).from(s.stores).where(eq(s.stores.id, store.storeId)).for('update');
        storeName = row!.name;
        const [{ count }] = (await tx.select({ count: sql<number>`count(*)::int` }).from(s.memberships)
          .where(and(eq(s.memberships.storeId, store.storeId), eq(s.memberships.role, 'karyawan')))) as [{ count: number }];
        if (count >= limitsFor(store, deps.now()).employees) return refuse(409, LIMIT, 'batas_karyawan');

        // Each addition sends a WhatsApp message to a number the owner chose, so the cap is per store and per hour, refused ones included.
        const [{ recent }] = (await tx.select({ recent: sql<number>`count(*)::int` }).from(s.auditLogs).where(and(
          eq(s.auditLogs.storeId, store.storeId), eq(s.auditLogs.action, 'karyawan.ditambah'),
          sql`${s.auditLogs.at} > ${new Date(deps.now().getTime() - 3_600_000)}`))) as [{ recent: number }];
        if (recent >= MAX_ADDITIONS_PER_HOUR) return refuse(429, TOO_MANY, 'terlalu_sering');

        const found = await tx.execute(sql`select auth_cari_atau_buat_pengguna(${body.phone}, ${body.name}) as id`);
        const staffId = (found.rows[0] as { id: string }).id;
        const [existing] = await tx.select({ role: s.memberships.role }).from(s.memberships)
          .where(and(eq(s.memberships.storeId, store.storeId), eq(s.memberships.userId, staffId)));
        if (existing) return refuse(409, NOT_ADDABLE, 'sudah_anggota');
        // A savepoint: an employee account works in one stall only (a unique index), and that refusal must not undo the audit row.
        // The answer is the same as for any number that cannot be added, so it does not tell who works where.
        try {
          await tx.transaction((inner) => inner.insert(s.memberships).values({ userId: staffId, storeId: store.storeId, role: 'karyawan', displayName: body.name, grants: stored(body.grants ?? {}) }));
        } catch (error) {
          if (constraintOf(error) === 'anggota_karyawan_satu') return refuse(409, NOT_ADDABLE, 'karyawan_di_lapak_lain');
          throw error;
        }
        // Only now can the owner read that user (the policy follows the membership): an admin account is never an employee.
        const [account] = await tx.select({ admin: s.users.isPlatformAdmin }).from(s.users).where(eq(s.users.id, staffId));
        if (account?.admin) {
          await tx.delete(s.memberships).where(and(eq(s.memberships.storeId, store.storeId), eq(s.memberships.userId, staffId)));
          return refuse(409, NOT_ADDABLE, 'akun_admin');
        }
        await tx.insert(s.auditLogs).values({
          actorUserId: userId, actorRole: store.role, action: 'karyawan.ditambah', category: 'akun', storeId: store.storeId,
          objectType: 'pengguna', objectId: staffId, detail: { grants: stored(body.grants ?? {}) },
        });
        return { member: (await memberOf(tx, store.storeId, staffId))! };
      });
      if (reply.sent) return reply;
      const result = outcome as { refused: { status: number; code: string; message: string } } | { member: Member };
      if ('refused' in result) return fail(reply, result.refused.status, result.refused.code, result.refused.message);
      // A queue that is down must not undo the addition: the owner can tell the person, who signs in with that number anyway.
      if (deps.notify && deps.webUrl) {
        await deps.notify({ to: body.phone, text: staffInvitedMessage({ storeName, loginUrl: `${deps.webUrl}/masuk` }), storeId: store.storeId })
          .catch(() => request.log.warn({ storeId: store.storeId }, 'staff invitation was not queued'));
      }
      return reply.status(201).send(result.member);
    },

    [`PATCH ${M}/staff/:staffUserId`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { store, userId } = context(request);
      const { staffUserId } = request.params as { staffUserId: string };
      const body = request.body as z.infer<typeof apiSchema.staffUpdateBody>;
      const before = await memberOf(tx, store.storeId, staffUserId);
      if (!before) return fail(reply, 404, NOT_FOUND.code, NOT_FOUND.message);
      // What is sent is the whole picture: a switch left out is off.
      const next = stored(body.grants);
      const changed = await tx.update(s.memberships).set({ grants: next })
        .where(and(eq(s.memberships.storeId, store.storeId), eq(s.memberships.userId, staffUserId), eq(s.memberships.role, 'karyawan')))
        .returning({ userId: s.memberships.userId });
      // A removal that committed since the read leaves nothing to change, and nothing to audit as changed.
      if (changed.length === 0) return fail(reply, 404, NOT_FOUND.code, NOT_FOUND.message);
      await tx.insert(s.auditLogs).values({
        actorUserId: userId, actorRole: store.role, action: 'karyawan.izin_diubah', category: 'akun', storeId: store.storeId,
        objectType: 'pengguna', objectId: staffUserId, detail: { before: stored(before.grants), after: next },
      });
      return memberOf(tx, store.storeId, staffUserId);
    }),

    [`DELETE ${M}/staff/:staffUserId`]: async (request, reply) => {
      const { staffUserId } = request.params as { staffUserId: string };
      const { store, userId } = context(request);
      const answer = await inStore(deps, request, reply, async (tx) => {
        const removed = await tx.delete(s.memberships)
          .where(and(eq(s.memberships.storeId, store.storeId), eq(s.memberships.userId, staffUserId), eq(s.memberships.role, 'karyawan')))
          .returning({ userId: s.memberships.userId });
        if (removed.length === 0) return false;
        await tx.insert(s.auditLogs).values({
          actorUserId: userId, actorRole: store.role, action: 'karyawan.dicabut', category: 'akun', storeId: store.storeId,
          objectType: 'pengguna', objectId: staffUserId, detail: {},
        });
        return true;
      });
      if (reply.sent) return reply;
      return answer ? reply.status(204).send() : fail(reply, 404, NOT_FOUND.code, NOT_FOUND.message);
    },
  };
}
