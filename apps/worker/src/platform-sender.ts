/**
 * The platform's own WhatsApp sender, chosen by the admin page "Pengaturan WhatsApp" instead of only by `.env`. Each send asks
 * the database (at most once every few seconds) which gateway is active, so a change on the page takes effect without restarting
 * the worker. Without an active gateway, or when the active one cannot be used on our side, the sender built from `.env` takes
 * over, so the sign-in codes never stop because of a setting. The sealed key is opened here with the worker's private key,
 * used for one gateway, and never logged.
 */
import { openSecret, SealError, type Database } from '@bakulanku/db';
import { createGuardedFetch, createKeyedSender, createWhatsAppSender, type TextMessage, type WhatsAppSender } from '@bakulanku/wa';
import { waProviderUsesSession, WA_PROVIDER_IDS } from '@bakulanku/shared';
import { sql } from 'drizzle-orm';

export const gatewayKeyContext = (provider: string, version: number) => ({ storeId: `gateway:${provider}`, version });

interface GatewayRow {
  penyedia: 'wazap' | 'starsender' | 'fonnte' | 'watzap' | 'cloud_api' | 'outbox';
  alamat: string | null; session_id: string | null; batas_waktu_ms: number;
  kunci_tersegel: Buffer | null; versi_kunci: number | null; status: string; diubah_pada: Date | string;
}

export interface PlatformSenderDeps {
  db: Database;
  /** Private keys by version, as for stores' sessions. */
  privateKeys: Record<number, string>;
  /** Built from `.env`: used with no active gateway, and when the active one cannot be used. */
  fallback: WhatsAppSender;
  /** A development-only outbox sender (the file path is the worker's), or undefined where it is not allowed. */
  outbox?: () => WhatsAppSender;
  /** How long a read of the active gateway is reused. */
  cacheMs?: number;
  now?: () => number;
  log?: (line: string) => void;
  /** Replaced in tests. */
  buildWazap?: (options: { baseUrl: string; apiKey: string; sessionId: string; timeoutMs: number; fetch?: typeof fetch }) => WhatsAppSender;
  buildStarSender?: (options: { baseUrl: string; apiKey: string; timeoutMs: number; fetch: typeof fetch }) => WhatsAppSender;
  /** The `fetch` StarSender goes through: it refuses private addresses, so an address typed on the admin page cannot reach our own network. */
  guardedFetch?: typeof fetch;
}

export interface Opened {
  sender: WhatsAppSender;
  /** The settings as the database had them: passed back when recording a test, so a change in between wins. */
  stamp: Date | string;
  wazap?: { baseUrl: string; timeoutMs: number };
}

/** This server cannot use a stored gateway (no private key for its version, or the sealed value does not open). A fault of ours. */
export class GatewayConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GatewayConfigurationError';
  }
}

export function createPlatformSender(deps: PlatformSenderDeps) {
  const { cacheMs = 10_000, now = Date.now, log = console.error } = deps;
  const buildWazap = deps.buildWazap ?? ((options) => createWhatsAppSender({ provider: 'wazap', ...options }));
  const buildStarSender = deps.buildStarSender ?? ((options) => createWhatsAppSender({ provider: 'starsender', ...options }));
  const guarded = deps.guardedFetch ?? createGuardedFetch();
  let cached: { at: number; opened: Opened | undefined } | undefined;
  let lastFault = '';

  const read = async (provider?: string): Promise<GatewayRow | undefined> => {
    const result = provider
      ? await deps.db.execute(sql`select * from gateway_wa_untuk_kirim(${provider})`)
      : await deps.db.execute(sql`select * from gateway_wa_untuk_kirim()`);
    return (result.rows as unknown as GatewayRow[])[0];
  };

  function open(row: GatewayRow): Opened {
    if (row.penyedia === 'outbox') {
      if (!deps.outbox) throw new GatewayConfigurationError('The outbox gateway is development only');
      return { sender: deps.outbox(), stamp: row.diubah_pada };
    }
    const { alamat: baseUrl, kunci_tersegel: sealed, versi_kunci: version, session_id: sessionId } = row;
    // Wazap and WatZap need a session id or number key; the others have none.
    if (!(WA_PROVIDER_IDS as readonly string[]).includes(row.penyedia) || !baseUrl || !sealed || !version || (waProviderUsesSession(row.penyedia) && !sessionId)) {
      throw new GatewayConfigurationError(`The ${row.penyedia} gateway is not complete`);
    }
    const privateKey = deps.privateKeys[version];
    if (!privateKey) throw new GatewayConfigurationError(`No private key for sealing version ${version}`);
    let apiKey: string;
    try {
      apiKey = openSecret(sealed, privateKey, gatewayKeyContext(row.penyedia, version));
    } catch (error) {
      if (error instanceof SealError) throw new GatewayConfigurationError('A sealed gateway key could not be opened');
      throw error;
    }
    if (row.penyedia === 'fonnte' || row.penyedia === 'watzap') {
      return { sender: createKeyedSender({ provider: row.penyedia, baseUrl, apiKey, sessionId: sessionId ?? undefined, timeoutMs: row.batas_waktu_ms, fetch: guarded }), stamp: row.diubah_pada };
    }
    if (row.penyedia === 'starsender') {
      return { sender: buildStarSender({ baseUrl, apiKey, timeoutMs: row.batas_waktu_ms, fetch: guarded }), stamp: row.diubah_pada };
    }
    const wazap = { baseUrl, timeoutMs: row.batas_waktu_ms };
    return { sender: buildWazap({ ...wazap, apiKey, sessionId: sessionId!, timeoutMs: row.batas_waktu_ms, fetch: guarded }), stamp: row.diubah_pada, wazap };
  }

  /** The active gateway, or undefined for the server's own setting. */
  async function active(): Promise<Opened | undefined> {
    if (cached && now() - cached.at < cacheMs) return cached.opened;
    let opened: Opened | undefined;
    try {
      const row = await read();
      opened = row ? open(row) : undefined;
      lastFault = '';
    } catch (error) {
      // Fall back, and say so once: a repeated line for every message would flood the log. Class and message only, never a value.
      const line = `WhatsApp gateway from the database is not used: ${error instanceof Error ? `${error.name}: ${error.message}` : 'unknown error'}`;
      if (line !== lastFault) log(line);
      lastFault = line;
      opened = undefined;
    }
    cached = { at: now(), opened };
    return opened;
  }

  const sender: WhatsAppSender & { readonly active: () => Promise<Opened | undefined> } = {
    get provider() { return deps.fallback.provider; },
    active,
    async sendText(message: TextMessage) {
      return ((await active())?.sender ?? deps.fallback).sendText(message);
    },
  };

  return {
    sender,
    /** The WAZAP address stores' own sessions go to: the active gateway's when it is WAZAP, else `.env`'s (given by the caller). */
    async wazap(envWazap: { baseUrl: string; timeoutMs: number } | undefined) {
      return (await active())?.wazap ?? envWazap;
    },
    /** A named gateway for a test, whether active or not. Undefined when it is not saved. */
    async openForTest(provider: string): Promise<Opened | undefined> {
      const row = await read(provider);
      return row ? open(row) : undefined;
    },
    record: (provider: string, status: 'terhubung' | 'gagal', stamp: Date | string) =>
      deps.db.execute(sql`select gateway_wa_tandai(${provider}, ${status}, ${stamp instanceof Date ? stamp.toISOString() : stamp}::timestamptz)`)
        .then(() => { cached = undefined; }),
  };
}
export type PlatformSender = ReturnType<typeof createPlatformSender>;
