import { describe, expect, it } from 'vitest';
import {
  WA_PROVIDER_IDS, isSafeGatewayUrl, waProviderConfig, waProviderDefaultUrl, waProviderDefinition, waProviderUsesSession,
} from '../src/wa-gateway-config';

describe('gateway address safety', () => {
  it.each([
    'https://api-wazap.bolinggo.org/api/v1',
    'https://api.starsender.online/api',
    'https://gateway.contoh.co.id/v2/',
    'https://api.contoh.id/Api/V1',
    'https://api.contoh.id',
  ])('accepts %s', (url) => expect(isSafeGatewayUrl(url)).toBe(true));

  it.each([
    ['plain http', 'http://api.contoh.id/api'],
    ['loopback name', 'https://localhost/api'],
    ['loopback ip', 'https://127.0.0.1/api'],
    ['private ip', 'https://10.0.0.5/api'],
    ['private ip 192', 'https://192.168.1.10/api'],
    ['link-local metadata', 'https://169.254.169.254/latest'],
    ['any ip literal', 'https://8.8.8.8/api'],
    ['ipv6 literal', 'https://[::1]/api'],
    ['decimal ip', 'https://2130706433/api'],
    ['hex ip', 'https://0x7f000001/api'],
    ['internal name', 'https://redis.internal/api'],
    ['local name', 'https://printer.local/api'],
    ['single label', 'https://intranet/api'],
    ['credentials in the address', 'https://user:pass@api.contoh.id/api'],
    ['another port', 'https://api.contoh.id:8443/api'],
    ['query string', 'https://api.contoh.id/api?x=1'],
    ['fragment', 'https://api.contoh.id/api#x'],
    ['other scheme', 'ftp://api.contoh.id/api'],
    ['file scheme', 'file:///etc/passwd'],
    ['spaces', 'https://api.contoh.id/a b'],
    ['too long', `https://api.contoh.id/${'a'.repeat(200)}`],
    ['a host in capitals, which the database would refuse', 'https://API.StarSender.online/api'],
    ['the standard port written out', 'https://api.starsender.online:443/api'],
    ['an IDN host', 'https://tökö.example/api'],
    ['a host that is too long for the database', `https://${'a'.repeat(140)}.${'b'.repeat(20)}.id/api`],
    ['a path that is too long for the database', `https://api.contoh.id/${'a'.repeat(151)}`],
    ['not a url', 'bukan alamat'],
    ['empty', ''],
  ])('refuses %s', (_name, url) => expect(isSafeGatewayUrl(url)).toBe(false));
});

describe('the gateways a store or the platform can set up', () => {
  it('lists Wazap, StarSender, Fonnte and WatZap', () => {
    expect([...WA_PROVIDER_IDS]).toEqual(['wazap', 'starsender', 'fonnte', 'watzap']);
    for (const id of WA_PROVIDER_IDS) {
      const definition = waProviderDefinition(id);
      expect(definition.label).not.toBe('');
      expect(definition.secretLabel).not.toBe('');
    }
  });

  it('asks Wazap for an address and a session id', () => {
    const schema = waProviderConfig('wazap');
    expect(schema.safeParse({ baseUrl: 'https://api-wazap.bolinggo.org/api/v1', sessionId: 'lapak_1' }).success).toBe(true);
    expect(schema.safeParse({ baseUrl: 'https://api-wazap.bolinggo.org/api/v1' }).success).toBe(false);
    expect(schema.safeParse({ sessionId: 'lapak_1' }).success).toBe(false);
    expect(schema.safeParse({ baseUrl: 'https://api-wazap.bolinggo.org/api/v1', sessionId: 'a/b' }).success).toBe(false);
  });

  it('lets StarSender run on its hosted address without any field', () => {
    const parsed = waProviderConfig('starsender').parse({});
    expect(parsed).toEqual({ baseUrl: 'https://api.starsender.online/api', timeoutMs: 15_000 });
  });

  it('lets Fonnte run on its hosted address, and WatZap on its own once it has a number key', () => {
    expect(waProviderConfig('fonnte').parse({})).toEqual({ baseUrl: 'https://api.fonnte.com', timeoutMs: 15_000 });
    expect(waProviderConfig('watzap').safeParse({}).success).toBe(false);
    expect(waProviderConfig('watzap').parse({ sessionId: 'NUMBERKEY1' })).toEqual({ baseUrl: 'https://api.watzap.id/v1', sessionId: 'NUMBERKEY1', timeoutMs: 15_000 });
    expect(waProviderConfig('fonnte').safeParse({ sessionId: 'x' }).success).toBe(false);
  });

  it('says which gateways keep a session id or number key, and what its default address is', () => {
    expect(WA_PROVIDER_IDS.filter(waProviderUsesSession)).toEqual(['wazap', 'watzap']);
    expect(waProviderUsesSession('outbox')).toBe(false);
    expect(WA_PROVIDER_IDS.map((id) => waProviderDefaultUrl(id))).toEqual([undefined, 'https://api.starsender.online/api', 'https://api.fonnte.com', 'https://api.watzap.id/v1']);
    expect(waProviderDefinition('watzap').fields.map((f) => f.key)).toEqual(['baseUrl', 'sessionId']);
  });

  it.each(['wazap', 'starsender', 'fonnte', 'watzap'] as const)('refuses an unsafe address and a bad time limit for %s', (id) => {
    const base = id === 'wazap' || id === 'watzap' ? { sessionId: 'lapak_1' } : {};
    const schema = waProviderConfig(id);
    expect(schema.safeParse({ ...base, baseUrl: 'https://127.0.0.1/api' }).success).toBe(false);
    expect(schema.safeParse({ ...base, baseUrl: 'https://api.contoh.id/api', timeoutMs: 999 }).success).toBe(false);
    expect(schema.safeParse({ ...base, baseUrl: 'https://api.contoh.id/api', timeoutMs: 60_001 }).success).toBe(false);
    expect(schema.safeParse({ ...base, baseUrl: 'https://api.contoh.id/api', timeoutMs: 15_000 }).success).toBe(true);
  });

  it.each(['wazap', 'starsender'] as const)('refuses any field it does not know, so a key cannot ride along in the config of %s', (id) => {
    const base = id === 'wazap' ? { baseUrl: 'https://api.contoh.id/api', sessionId: 'lapak_1' } : { baseUrl: 'https://api.contoh.id/api' };
    expect(waProviderConfig(id).safeParse({ ...base, apiKey: 'rahasia-rahasia' }).success).toBe(false);
  });
});
