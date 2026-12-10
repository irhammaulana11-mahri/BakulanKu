/**
 * W-07d 3c-3: the sender for a store's own WhatsApp session. The worker is the only part that can open the sealed key: it reads
 * it through a function granted to the worker's login, opens it with a private key from its own environment, and builds a
 * WAZAP sender for that one message. The WAZAP address is the platform's (never the store's), and nothing of the key is kept
 * or logged.
 */
import { openSecret, SealError, type Database } from '@bakulanku/db';
import { createWhatsAppSender, WazapError, type WhatsAppSender } from '@bakulanku/wa';
import { sql } from 'drizzle-orm';

/** The server cannot use the store's session (no private key for its version, or the sealed value does not open): a fault of ours, not of the store's key. */
export class StoreSenderConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StoreSenderConfigurationError';
  }
}

interface SessionRow { session_id: string; kunci_tersegel: Buffer; versi_kunci: number; status: string; diubah_pada: Date | string }

type WazapAddress = { baseUrl: string; timeoutMs: number };

export interface StoreSenderDeps {
  db: Database;
  /** Private keys by version. */
  privateKeys: Record<number, string>;
  /** The platform's WAZAP address. Absent when the platform sends through something else: stores' sessions are then unusable. */
  wazap?: WazapAddress | (() => Promise<WazapAddress | undefined>);
  /** Replaced in tests. */
  buildSender?: (options: { baseUrl: string; apiKey: string; sessionId: string; timeoutMs: number }) => WhatsAppSender;
}

export interface StoreSession {
  sender: WhatsAppSender;
  /** Records that this session was refused for good. Applies only while the settings are as they were read. */
  markFailed: () => Promise<void>;
  markConnected: () => Promise<void>;
  status: string;
}

export function createStoreSenders(deps: StoreSenderDeps) {
  const build = deps.buildSender ?? ((options) => createWhatsAppSender({ provider: 'wazap', ...options }));

  async function read(storeId: string): Promise<SessionRow | undefined> {
    const rows = (await deps.db.execute(sql`select * from wa_toko_untuk_kirim(${storeId}::uuid)`)).rows as unknown as SessionRow[];
    return rows[0];
  }
  // The stamp goes back exactly as the database gave it (a string from raw queries, with microseconds).
  const record = (storeId: string, status: 'terhubung' | 'gagal', stamp: Date | string) =>
    deps.db.execute(sql`select wa_toko_tandai(${storeId}::uuid, ${status}, ${stamp instanceof Date ? stamp.toISOString() : stamp}::timestamptz)`).then(() => undefined);

  return {
    /** The store's session, or undefined when it has none (or, with `connectedOnly`, none that has passed a test). */
    async open(storeId: string, { connectedOnly = false }: { connectedOnly?: boolean } = {}): Promise<StoreSession | undefined> {
      const row = await read(storeId);
      if (!row) return undefined;
      // A session that has not passed a test is not used for messages, so its key is not even opened.
      if (connectedOnly && row.status !== 'terhubung') return undefined;
      // The address may change while the worker runs (the admin page), so a function is asked for each message.
      const wazap = typeof deps.wazap === 'function' ? await deps.wazap() : deps.wazap;
      if (!wazap) throw new StoreSenderConfigurationError('Stores own WhatsApp sessions need WA_PROVIDER=wazap');
      const privateKey = deps.privateKeys[row.versi_kunci];
      if (!privateKey) throw new StoreSenderConfigurationError(`No private key for sealing version ${row.versi_kunci}`);
      let apiKey: string;
      try {
        apiKey = openSecret(row.kunci_tersegel, privateKey, { storeId, version: row.versi_kunci });
      } catch (error) {
        if (error instanceof SealError) throw new StoreSenderConfigurationError('A sealed WhatsApp key could not be opened');
        throw error;
      }
      const sender = build({ baseUrl: wazap.baseUrl, apiKey, sessionId: row.session_id, timeoutMs: wazap.timeoutMs });
      return {
        sender, status: row.status,
        markFailed: () => record(storeId, 'gagal', row.diubah_pada),
        markConnected: () => record(storeId, 'terhubung', row.diubah_pada),
      };
    },
  };
}
export type StoreSenders = ReturnType<typeof createStoreSenders>;

/**
 * True when WAZAP refused the store's credentials or session for good (401, 403). Other refusals, such as a 400 or 422 for one
 * buyer's number, say nothing about the key and must not switch a whole store's sender off.
 */
export const isFinalRefusal = (error: unknown): boolean => error instanceof WazapError && (error.status === 401 || error.status === 403);
