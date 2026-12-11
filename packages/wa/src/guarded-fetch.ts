/**
 * A `fetch` for gateway addresses that someone other than us typed (a store's own gateway). It exists so that such an address
 * cannot be used to make the server call its own network: the name is resolved by the same lookup that opens the connection, every
 * address it gives must be public, and an address written as an IP number is refused outright, because Node does not look those up.
 * The check and the connection use one answer, so a name that changes its mind between the two (DNS rebinding) gains nothing.
 * Only https, no redirects, no pooled sockets (each call is checked), a limit on the size of the answer. It speaks just enough of `fetch` for the adapters: a method, plain
 * headers, a text body, a signal, and an answer with a status, headers and a body.
 */
import { lookup as dnsLookup } from 'node:dns';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';

function ipv4Public([a, b, c]: [number, number, number, number]): boolean {
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
  if (a === 192 && b === 88 && c === 99) return false;
  if (a === 192 && b === 168) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  if (a === 198 && b === 51 && c === 100) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  return true;
}

const parseV4 = (text: string): [number, number, number, number] | undefined => {
  const parts = text.split('.');
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) return undefined;
  return parts.map(Number) as [number, number, number, number];
};

/** The eight 16-bit groups of an IPv6 address, or undefined when it is not one. */
function parseV6(text: string): number[] | undefined {
  let value = text.toLowerCase();
  const zone = value.indexOf('%');
  if (zone >= 0) value = value.slice(0, zone);
  const lastColon = value.lastIndexOf(':');
  if (lastColon < 0) return undefined;
  const tail = value.slice(lastColon + 1);
  if (tail.includes('.')) {
    const v4 = parseV4(tail);
    if (!v4) return undefined;
    value = `${value.slice(0, lastColon + 1)}${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`;
  }
  const halves = value.split('::');
  if (halves.length > 2) return undefined;
  const head = halves[0] ? halves[0].split(':') : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return undefined;
  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill('0'), ...rest];
  if (groups.length !== 8 || groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return undefined;
  return groups.map((group) => parseInt(group, 16));
}

/** True only for an address that belongs to the public internet. Anything it cannot read counts as not public. */
export function isPublicAddress(address: string): boolean {
  // A zone id ("fe80::1%eth0") only has a meaning on this machine's own links: never public.
  if (address.includes('%')) return false;
  const v4 = parseV4(address);
  if (v4) return ipv4Public(v4);
  const g = parseV6(address);
  if (!g) return false;
  const embedded = (hi: number, lo: number) => ipv4Public([hi >> 8, hi & 255, lo >> 8, lo & 255]);
  // ::, ::1 and the IPv4-compatible ::a.b.c.d (the last two groups hold the address)
  if (g.slice(0, 6).every((group) => group === 0)) return false;
  // ::ffff:a.b.c.d is an IPv4 address in IPv6 clothes
  if (g.slice(0, 5).every((group) => group === 0) && g[5] === 0xffff) return embedded(g[6]!, g[7]!);
  const first = g[0]!;
  if ((first & 0xfe00) === 0xfc00) return false; // fc00::/7 unique local
  if ((first & 0xffc0) === 0xfe80) return false; // fe80::/10 link local
  if ((first & 0xff00) === 0xff00) return false; // multicast
  if (first === 0x64 && g[1] === 0xff9b) return false; // NAT64
  if (first === 0x2001 && (g[1] === 0 || g[1] === 0x0db8)) return false; // Teredo, documentation
  if (first === 0x2002) return false; // 6to4 carries an IPv4 address
  if (first === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return false; // discard-only
  // Only global unicast (2000::/3) is public.
  return (first & 0xe000) === 0x2000;
}

type LookupCallback = (error: Error | null, address?: string | { address: string; family: number }[], family?: number) => void;
type Lookup = (hostname: string, options: { all?: boolean; family?: number }, callback: LookupCallback) => void;

export interface GuardedFetchOptions {
  /** Answer size limit, in bytes. */
  maxBytes?: number;
  /** Replaced in tests. */
  lookup?: Lookup;
  isPublic?: (address: string) => boolean;
  request?: typeof httpsRequest;
}

export class GuardedFetchError extends Error {
  /** True when the address itself was refused (not public, not https, an IP number, an answer too large): sending again cannot help. */
  readonly blocked: boolean;

  constructor(message: string, { blocked = true }: { blocked?: boolean } = {}) {
    super(message);
    this.name = 'GuardedFetchError';
    this.blocked = blocked;
  }
}

export function createGuardedFetch(options: GuardedFetchOptions = {}): typeof fetch {
  const { maxBytes = 64 * 1024, isPublic = isPublicAddress, request = httpsRequest } = options;
  const resolve = (options.lookup ?? (dnsLookup as unknown as Lookup));

  const safeLookup: Lookup = (hostname, lookupOptions, callback) => {
    resolve(hostname, { ...lookupOptions, all: true }, (error, found) => {
      if (error) return callback(error);
      const list = Array.isArray(found) ? found : [];
      // One address that is not public is enough to refuse the name: the connection could pick that one.
      if (list.length === 0 || list.some((entry) => !isPublic(entry.address))) return callback(new GuardedFetchError('The address is not public'));
      if (lookupOptions.all) return callback(null, list);
      callback(null, list[0]!.address, list[0]!.family);
    });
  };

  return ((input: string | URL | Request, init: RequestInit = {}) => new Promise<Response>((resolveResponse, reject) => {
    let url: URL;
    try {
      url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    } catch {
      return reject(new GuardedFetchError('The address is not valid'));
    }
    if (url.protocol !== 'https:') return reject(new GuardedFetchError('Only https is allowed'));
    const host = url.hostname.replace(/^\[|\]$/g, '');
    // Node does not look up an IP number, so the lookup below would never see it.
    if (isIP(host) !== 0 || parseV4(host) || parseV6(host)) return reject(new GuardedFetchError('An IP address is not allowed'));
    if (init.signal?.aborted) return reject(new GuardedFetchError('Aborted', { blocked: false }));

    const headers: Record<string, string> = {};
    new Headers(init.headers).forEach((value, key) => { headers[key] = value; });
    const body = typeof init.body === 'string' ? init.body : undefined;
    if (body !== undefined) headers['content-length'] = String(Buffer.byteLength(body));

    const outgoing = request({
      host, port: url.port || undefined, path: `${url.pathname}${url.search}`,
      method: init.method ?? 'GET', headers, lookup: safeLookup as never, servername: host, agent: false, signal: init.signal ?? undefined,
    }, (incoming) => {
      const chunks: Buffer[] = [];
      let size = 0;
      incoming.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxBytes) {
          incoming.destroy();
          return reject(new GuardedFetchError('The answer is too large'));
        }
        chunks.push(chunk);
      });
      incoming.on('error', () => reject(new GuardedFetchError('The answer was cut off', { blocked: false })));
      incoming.on('end', () => {
        const answer = new Headers();
        for (const [key, value] of Object.entries(incoming.headers)) {
          if (value !== undefined) answer.set(key, Array.isArray(value) ? value.join(', ') : value);
        }
        const status = incoming.statusCode ?? 502;
        // A Response may not carry a body for these statuses.
        const noBody = status === 204 || status === 205 || status === 304;
        resolveResponse(new Response(noBody ? null : Buffer.concat(chunks), { status, headers: answer }));
      });
    });
    // No `cause`: the error of a request can carry the address and the headers.
    outgoing.on('error', (error) => reject(error instanceof GuardedFetchError ? error : new GuardedFetchError('The gateway could not be reached', { blocked: false })));
    if (body !== undefined) outgoing.write(body);
    outgoing.end();
  })) as typeof fetch;
}
