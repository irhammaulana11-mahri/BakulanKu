/**
 * Where a signed-in person belongs, and a hint kept on this device that they signed in. The session itself is an httpOnly cookie
 * the page cannot read; the hint (a lone "1") only lets the landing page ask `/v1/me` when it is worth asking, so a first-time
 * visitor still makes no extra request. It is never trusted: the answer of `/v1/me` decides what is shown.
 */
const HINT_KEY = 'bk_masuk';

export function rememberSignedIn() {
  try { window.localStorage.setItem(HINT_KEY, '1'); } catch { /* a private window: the landing page just shows "Masuk" */ }
}
export function forgetSignedIn() {
  try { window.localStorage.removeItem(HINT_KEY); } catch { /* nothing to clear */ }
}
export function hasSignedInHint(): boolean {
  try { return window.localStorage.getItem(HINT_KEY) === '1'; } catch { return false; }
}

interface MeLike { user: { isPlatformAdmin: boolean }; stores: readonly { role: string }[] }

/** The home page of a signed-in person: the admin page, or the stall for an owner or employee. A buyer has none yet (null). */
export function homeFor(me: MeLike): '/admin' | '/pedagang/pesanan' | null {
  if (me.user.isPlatformAdmin) return '/admin';
  return me.stores.some((store) => store.role === 'pemilik' || store.role === 'karyawan') ? '/pedagang/pesanan' : null;
}
