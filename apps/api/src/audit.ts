import { withContext, schema as s, type Database } from '@bakulanku/db';

export interface AuditEntry {
  userId: string;
  role: string;
  action: string;
  category: (typeof s.auditCategory.enumValues)[number];
  result?: 'berhasil' | 'ditolak';
  storeId?: string;
  objectType?: string;
  objectId?: string;
  reason?: string;
  /** Never put phone numbers, codes or tokens here. */
  detail?: Record<string, unknown>;
}

/** Written in its own transaction, so a refused or failed action is still recorded. */
export async function recordAudit(db: Database, entry: AuditEntry): Promise<void> {
  await withContext(db, { userId: entry.userId, storeId: entry.storeId }, (tx) => tx.insert(s.auditLogs).values({
    actorUserId: entry.userId, actorRole: entry.role, action: entry.action, category: entry.category,
    result: entry.result ?? 'berhasil', storeId: entry.storeId, objectType: entry.objectType,
    objectId: entry.objectId, reason: entry.reason, detail: entry.detail,
  }));
}
