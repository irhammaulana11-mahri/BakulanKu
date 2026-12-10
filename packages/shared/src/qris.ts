/**
 * Merchant-owned static QRIS (EMV QR). We only read what we need to refuse the wrong thing: a payload that is not a
 * static QRIS (it must not carry an amount), has a broken checksum, or is too long. Nothing here talks to a provider.
 */
export const QRIS_MAX_LENGTH = 600;

export const crc16 = (text: string): string => {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i += 1) {
    crc ^= text.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
};

function fields(payload: string): Map<string, string> | null {
  const found = new Map<string, string>();
  let at = 0;
  while (at < payload.length) {
    const tag = payload.slice(at, at + 2);
    const size = payload.slice(at + 2, at + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(size)) return null;
    const end = at + 4 + Number(size);
    if (end > payload.length || found.has(tag)) return null;
    found.set(tag, payload.slice(at + 4, end));
    at = end;
  }
  return found;
}

export type QrisCheck = { ok: true; merchantName: string } | { ok: false; reason: 'bentuk' | 'checksum' | 'dinamis' | 'bukan_qris' };

/** Checks a pasted or scanned payload. A dynamic one (point of initiation 12) or one with an amount (tag 54) is refused. */
export function checkStaticQris(raw: string): QrisCheck {
  const payload = raw.trim();
  if (payload.length < 40 || payload.length > QRIS_MAX_LENGTH || !/^[\x20-\x7E]+$/.test(payload) || !payload.startsWith('000201')) return { ok: false, reason: 'bentuk' };
  const all = fields(payload);
  if (!all) return { ok: false, reason: 'bentuk' };
  const crc = all.get('63');
  if (!crc || crc.length !== 4 || !payload.endsWith(`6304${crc}`)) return { ok: false, reason: 'bentuk' };
  if (crc16(payload.slice(0, -4)) !== crc.toUpperCase()) return { ok: false, reason: 'checksum' };
  if (all.get('01') !== '11' || all.has('54')) return { ok: false, reason: 'dinamis' };
  // Indonesian QRIS: country ID, currency rupiah, and a merchant account template (tags 26 to 51) of the national scheme.
  const templates = [...all].filter(([tag]) => Number(tag) >= 26 && Number(tag) <= 51).map(([, value]) => value);
  if (all.get('58') !== 'ID' || all.get('53') !== '360' || !templates.some((value) => /QRIS|CO\.ID/i.test(value))) {
    return { ok: false, reason: 'bukan_qris' };
  }
  const merchantName = (all.get('59') ?? '').trim();
  if (!merchantName) return { ok: false, reason: 'bentuk' };
  return { ok: true, merchantName: merchantName.slice(0, 25) };
}

export const QRIS_REFUSALS: Record<Exclude<QrisCheck, { ok: true }>['reason'], string> = {
  bentuk: 'Kode QRIS ini tidak terbaca. Pindai QRIS toko Anda dari aplikasi bank atau e-wallet, lalu coba lagi.',
  checksum: 'Kode QRIS ini rusak atau terpotong. Pindai ulang QRIS toko Anda.',
  dinamis: 'Ini QRIS dengan nominal tertentu. Pakai QRIS toko Anda yang tanpa nominal (QRIS statis).',
  bukan_qris: 'Ini bukan kode QRIS Indonesia. Pakai QRIS toko Anda dari bank atau e-wallet.',
};
