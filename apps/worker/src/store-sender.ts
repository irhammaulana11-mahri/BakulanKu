/**
 * W-07d 3c-3: the sender for a store's own WhatsApp session. The worker is the only part that can open the sealed key: it reads
 * it through a function granted to the worker's login, opens it with a private key from its own environment, and builds the
 * sender of the store's gateway for that one message. A Wazap session set before addresses could be chosen has none and uses the
 * platform's WAZAP address. An address that a store typed goes through `createGuardedFetch`, which refuses private addresses where
 * the connection is made, and is checked once more here. Nothing of the key is kept or logged.
 */
import { openSecret, SealError, type Database } from '@bakulanku/db';
import { canUse, isSafeGatewayUrl, WA_DEFAULT_TIMEOUT_MS, waProviderDefaultUrl, waProviderUsesSession, type WaProviderId } from '@bakulanku/shared';
import { createGuardedFetch, createKeyedSender, isGatewayError, type WhatsAppSender } from '@bakulanku/wa';
import { sql } from 'drizzle-orm';

/** The server cannot use the store's session (no private key for its version, or the sealed value does not open): a fault of ours, not of the store's key. */
export class StoreSenderConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StoreSenderConfigurationError';
  }
}

interface SessionRow {
  penyedia: WaProviderId; konfigurasi: { baseUrl?: string; timeoutMs?: number } | null; session_id: string | null;
  kunci_tersegel: Buffer; versi_kunci: number; status: string; diubah_pada: Date | string;
  /** The plan of the store (its main stall's subscription), as `canUse` takes it. */
  paket: 'pemula' | 'pedagang' | 'juragan'; uji_coba_sampai: Date | string | null; periode_berakhir: Date | string | null;
}

type WazapAddress = { baseUrl: string; timeoutMs: number };

export interface StoreSenderDeps {
  db: Database;
  /** Private keys by version. */
  privateKeys: Record<number, string>;
  /** The platform's WAZAP address. Absent when the platform sends through something else: stores' sessions are then unusable. */
  wazap?: WazapAddress | (() => Promise<WazapAddress | undefined>);
  /** Replaced in tests. */
  buildSender?: (options: StoreSenderOptions) => WhatsAppSender;
  /** The `fetch` for addresses that a store typed. Replaced in tests. */
  guardedFetch?: typeof fetch;
  /** Replaced in tests. */
  now?: () => Date;
}

export interface StoreSenderOptions {
  provider: WaProviderId;
  baseUrl: string;
  apiKey: string;
  sessionId?: string;
  timeoutMs: number;
  /** Present only for an address that a store typed. */
  fetch?: typeof fetch;
}

export interface StoreSession {
  sender: WhatsAppSender;
  /** Records that this session was refused for good. Applies only while the settings are as they were read. */
  markFailed: () => Promise<void>;
  markConnected: () => Promise<void>;
  status: string;
}

export function createStoreSenders(deps: StoreSenderDeps) {
  const build = deps.buildSender ?? ((options): WhatsAppSender => createKeyedSender(options));
  const guarded = deps.guardedFetch ?? createGuardedFetch();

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
      // The store's own session is a Juragan feature. Below that plan it stays stored but is not used: messages go through the
      // platform's session, and its key is not even opened. It works again the moment the store is back on Juragan.
      const now = (deps.now ?? (() => new Date()))();
      const plan = {
        plan: row.paket,
        trialEndsAt: row.uji_coba_sampai ? new Date(row.uji_coba_sampai) : null,
        periodEndsAt: row.periode_berakhir ? new Date(row.periode_berakhir) : null,
      };
      if (!canUse('multi_stall', plan, now)) return undefined;
      // A session that has not passed a test is not used for messages, so its key is not even opened.
      if (connectedOnly && row.status !== 'terhubung') return undefined;
      const config = row.konfigurasi ?? {};
      let baseUrl: string;
      let timeoutMs: number;
      let fetchFor: typeof fetch | undefined;
      if (row.penyedia === 'wazap' && config.baseUrl === undefined) {
        // A session from before addresses could be chosen: the platform's WAZAP server. The address may change while the worker
        // runs (the admin page), so a function is asked for each message. Guarded like any other address: an admin account is
        // trusted, but its WAZAP address still comes from a form, not from code (BE-03, found by the pentest's independent review).
        fetchFor = guarded;
        const wazap = typeof deps.wazap === 'function' ? await deps.wazap() : deps.wazap;
        if (!wazap) throw new StoreSenderConfigurationError('Stores own WhatsApp sessions need WA_PROVIDER=wazap');
        baseUrl = wazap.baseUrl;
        timeoutMs = config.timeoutMs ?? wazap.timeoutMs;
      } else {
        baseUrl = config.baseUrl ?? waProviderDefaultUrl(row.penyedia) ?? '';
        // The database and the API have checked this text already; it is checked again where it is used.
        if (!isSafeGatewayUrl(baseUrl)) throw new StoreSenderConfigurationError('The address of a store session is not allowed');
        timeoutMs = config.timeoutMs ?? WA_DEFAULT_TIMEOUT_MS;
        fetchFor = guarded;
      }
      if (waProviderUsesSession(row.penyedia) && !row.session_id) throw new StoreSenderConfigurationError('This gateway needs a session id or number key');
      const privateKey = deps.privateKeys[row.versi_kunci];
      if (!privateKey) throw new StoreSenderConfigurationError(`No private key for sealing version ${row.versi_kunci}`);
      let apiKey: string;
      try {
        apiKey = openSecret(row.kunci_tersegel, privateKey, { storeId, version: row.versi_kunci });
      } catch (error) {
        if (error instanceof SealError) throw new StoreSenderConfigurationError('A sealed WhatsApp key could not be opened');
        throw error;
      }
      const sender = build({ provider: row.penyedia, baseUrl, apiKey, sessionId: row.session_id ?? undefined, timeoutMs, fetch: fetchFor });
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
 * True when the gateway refused the store's credentials or session for good (401, 403). Other refusals, such as a 400 or 422 for one
 * buyer's number, say nothing about the key and must not switch a whole store's sender off.
 */
export const isFinalRefusal = (error: unknown): boolean =>
  // A refused address (the name now resolves to a private address) counts too: the owner has to look at the session.
  isGatewayError(error) && (error.status === 401 || error.status === 403 || error.code === 'BLOCKED');
