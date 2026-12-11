import { createServer, request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createGuardedFetch, isPublicAddress } from '../src';

describe('isPublicAddress', () => {
  it.each([
    '8.8.8.8', '1.1.1.1', '103.28.12.5', '172.15.0.1', '172.32.0.1', '100.63.255.255', '100.128.0.1', '192.167.0.1', '2606:4700:4700::1111', '2a00:1450:4009:81f::200e',
  ])('accepts %s', (address) => expect(isPublicAddress(address)).toBe(true));

  it.each([
    '0.0.0.0', '10.0.0.1', '10.255.255.255', '127.0.0.1', '127.1.2.3', '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.168.0.1',
    '100.64.0.1', '100.127.255.255', '192.0.0.1', '192.0.2.1', '198.18.0.1', '198.19.255.255', '198.51.100.7', '203.0.113.9', '224.0.0.1', '239.1.1.1',
    '240.0.0.1', '255.255.255.255',
    '::', '::1', 'fe80::1', 'fc00::1', 'fd12:3456::1', 'ff02::1', '2001:db8::1', '2002:7f00:1::', '64:ff9b::7f00:1', '2001::1', '100::1',
    '::ffff:127.0.0.1', '::ffff:10.0.0.1', '::ffff:7f00:1', '::127.0.0.1',
  ])('refuses %s', (address) => expect(isPublicAddress(address)).toBe(false));

  it.each(['', 'bukan-ip', '999.1.1.1', '1.2.3', 'gggg::1'])('refuses what is not an address: %j', (address) => expect(isPublicAddress(address)).toBe(false));

  it('accepts an IPv4 address inside IPv6 only when the IPv4 one is public', () => {
    expect(isPublicAddress('::ffff:8.8.8.8')).toBe(true);
  });
});

describe('createGuardedFetch', () => {
  let server: Server;
  let port: number;
  let connections = 0;
  let reply: (body: string) => { status: number; body: string };

  beforeAll(async () => {
    server = createServer((req, res) => {
      connections += 1;
      let raw = '';
      req.on('data', (chunk: Buffer) => { raw += chunk.toString(); });
      req.on('end', () => {
        const { status, body } = reply(raw);
        res.writeHead(status, { 'content-type': 'application/json', 'x-seen-host': String(req.headers.host), 'x-seen-method': String(req.method), 'x-seen-auth': String(req.headers.authorization) });
        res.end(body);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(() => new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }));
  beforeEach(() => { connections = 0; reply = () => ({ status: 200, body: '{"ok":true}' }); });

  // The https transport is replaced by plain http so the test needs no certificate; the guard around it is the real one.
  const lookupTo = (...addresses: string[]) => ((_host: string, options: { all?: boolean }, callback: (...args: unknown[]) => void) => {
    const list = addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
    if (options.all) callback(null, list); else callback(null, list[0]!.address, list[0]!.family);
  }) as never;
  const guarded = (extra: Parameters<typeof createGuardedFetch>[0] = {}) => createGuardedFetch({ request: httpRequest as never, ...extra });
  const url = (host = 'gateway.contoh.id') => `https://${host}:${port}/api/send`;

  it('connects to the address its own lookup gave, and sends method, headers and body', async () => {
    reply = (raw) => ({ status: 200, body: JSON.stringify({ echoed: raw }) });
    // The lookup answers 127.0.0.1 for a public name and the check is lifted for the test: the connection must follow the lookup.
    const fetchIt = guarded({ lookup: lookupTo('127.0.0.1'), isPublic: () => true });
    const response = await fetchIt(url(), { method: 'POST', headers: { authorization: 'kunci-1', 'content-type': 'application/json' }, body: '{"a":1}' });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ echoed: '{"a":1}' });
    expect(response.headers.get('x-seen-method')).toBe('POST');
    expect(response.headers.get('x-seen-auth')).toBe('kunci-1');
    expect(response.headers.get('x-seen-host')).toBe(`gateway.contoh.id:${port}`);
    expect(connections).toBe(1);
  });

  it('never connects when the name resolves to a private address', async () => {
    for (const address of ['127.0.0.1', '10.0.0.8', '169.254.169.254', '::1', '::ffff:192.168.1.1']) {
      await expect(guarded({ lookup: lookupTo(address) })(url(), { method: 'POST', body: 'x' })).rejects.toThrow();
    }
    expect(connections).toBe(0);
  });

  it('refuses a name when only some of its addresses are public, so a mixed answer cannot be used to slip through', async () => {
    await expect(guarded({ lookup: lookupTo('8.8.8.8', '127.0.0.1') })(url(), { method: 'POST', body: 'x' })).rejects.toThrow();
    expect(connections).toBe(0);
  });

  it('refuses an address written as an IP number, which would skip the lookup', async () => {
    for (const host of ['127.0.0.1', '10.0.0.1', '[::1]', '[::ffff:7f00:1]']) {
      await expect(guarded()(`https://${host}:${port}/x`, { method: 'POST', body: 'x' })).rejects.toThrow();
    }
    expect(connections).toBe(0);
  });

  it('refuses any scheme but https', async () => {
    await expect(guarded({ lookup: lookupTo('8.8.8.8') })(`http://gateway.contoh.id:${port}/x`, { method: 'POST' })).rejects.toThrow();
    expect(connections).toBe(0);
  });

  it('does not follow a redirect: it hands the answer back', async () => {
    reply = () => ({ status: 302, body: '' });
    const response = await guarded({ lookup: lookupTo('127.0.0.1'), isPublic: () => true })(url(), { method: 'POST', body: 'x' });
    expect(response.status).toBe(302);
    expect(connections).toBe(1);
  });

  it('stops reading an answer that is too large', async () => {
    reply = () => ({ status: 200, body: 'x'.repeat(5_000) });
    await expect(guarded({ lookup: lookupTo('127.0.0.1'), isPublic: () => true, maxBytes: 1_000 })(url(), { method: 'POST', body: 'x' })).rejects.toThrow();
  });

  it('gives up when the signal fires', async () => {
    const slow = createServer(() => { /* never answers */ });
    await new Promise<void>((resolve) => slow.listen(0, '127.0.0.1', resolve));
    const slowPort = (slow.address() as AddressInfo).port;
    try {
      await expect(guarded({ lookup: lookupTo('127.0.0.1'), isPublic: () => true })(`https://gateway.contoh.id:${slowPort}/x`, { method: 'POST', body: 'x', signal: AbortSignal.timeout(150) })).rejects.toThrow();
    } finally {
      slow.closeAllConnections();
      await new Promise<void>((resolve) => slow.close(() => resolve()));
    }
  });
});

describe('what a refusal looks like to the adapter', () => {
  const lookupTo = (address: string) => ((_host: string, options: { all?: boolean }, callback: (...args: unknown[]) => void) => {
    const list = [{ address, family: address.includes(':') ? 6 : 4 }];
    if (options.all) callback(null, list); else callback(null, list[0]!.address, list[0]!.family);
  }) as never;

  it('says "blocked" for a private address and for an IP number, and "not blocked" for a server that does not answer', async () => {
    const blocked = await createGuardedFetch({ lookup: lookupTo('10.0.0.8') })('https://gateway.contoh.id/x', { method: 'POST', body: 'x' }).catch((e: unknown) => e);
    expect(blocked).toMatchObject({ name: 'GuardedFetchError', blocked: true });
    const literal = await createGuardedFetch()('https://127.0.0.1/x', { method: 'POST', body: 'x' }).catch((e: unknown) => e);
    expect(literal).toMatchObject({ blocked: true });
    // A public address that nobody listens on: a plain failure, worth another try.
    const down = await createGuardedFetch({ lookup: lookupTo('127.0.0.1'), isPublic: () => true })('https://gateway.contoh.id:9/x', { method: 'POST', body: 'x' }).catch((e: unknown) => e);
    expect(down).toMatchObject({ name: 'GuardedFetchError', blocked: false });
  });

  it('refuses an address with a zone id, even a global one', () => {
    expect(isPublicAddress('2606:4700::1%eth0')).toBe(false);
    expect(isPublicAddress('fe80::1%eth0')).toBe(false);
  });
});

describe('an adapter given a refused address', () => {
  it('fails once with BLOCKED, not retryable, and says nothing of the address', async () => {
    const { StarSenderAdapter, WazapAdapter } = await import('../src');
    const guarded = createGuardedFetch({ lookup: ((_h: string, o: { all?: boolean }, cb: (...a: unknown[]) => void) => (o.all ? cb(null, [{ address: '10.0.0.8', family: 4 }]) : cb(null, '10.0.0.8', 4))) as never });
    for (const adapter of [
      new StarSenderAdapter({ baseUrl: 'https://geheim-host.contoh.id/api', apiKey: 'kunci-12345678', fetch: guarded }),
      new WazapAdapter({ baseUrl: 'https://geheim-host.contoh.id/api', apiKey: 'kunci-12345678', sessionId: 's', fetch: guarded }),
    ]) {
      const error = await adapter.sendText({ to: '+6281234562210', text: 'halo' }).catch((e: unknown) => e) as Error & { code: string; retryable: boolean };
      expect(error).toMatchObject({ code: 'BLOCKED', retryable: false });
      expect(`${error.message} ${JSON.stringify(error)}`).not.toMatch(/geheim-host|10\.0\.0\.8|6281234562210/);
    }
  });
});
